"use client";
import { useEffect, useRef, useState } from "react";
import { errorText } from "./api";
import type { MediaItem } from "./contracts";
import { measureNarration, timeLabel } from "../studio/narration";
import { useSession } from "./session";
import { sessionWorkEpoch } from "./session-recovery";
import { uploadFile, type UploadReservation } from "./upload";
import { PlanHint } from "./plan-hint";

/** Audio uploads stop at five minutes (Library's stated limit), so recording does too. */
export const RECORDING_LIMIT_SECONDS = 300;
const PREFERRED_TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus", "audio/ogg"];

/** The first container this browser records that the media service accepts. */
export function recordingType(supported: (type: string) => boolean) {
  return PREFERRED_TYPES.find(type => { try { return supported(type); } catch { return false; } }) ?? "";
}

/** A plain file type and a readable name for the library, e.g. "Spoken explanation 12 Dec 23.40.webm". */
export function recordingFile(type: string, at: Date) {
  const base = (type.split(";")[0] || "audio/webm").trim().toLowerCase();
  const extension = base === "audio/mp4" ? "m4a" : base === "audio/ogg" ? "ogg" : "webm";
  const stamp = at.toLocaleDateString("en-GB", { day: "numeric", month: "short" }) + " " + String(at.getHours()).padStart(2, "0") + "." + String(at.getMinutes()).padStart(2, "0");
  return { type: base, name: "Spoken explanation " + stamp + "." + extension };
}

/** Smaller than this, a take holds no usable sound: only the file header (a 4-second take is about 50 KB). */
export const MIN_RECORDING_BYTES = 2048;

type Take = { blob: Blob; url: string; seconds: number | null; recorded: number; type: string; at: Date };

/**
 * v10 Studio: record the spoken explanation in the app. The take is checked against the
 * plan's minimum on the device, then uploaded to the library like any other recording;
 * the server measures it again before the post can publish.
 */
export function NarrationRecorder({ minimum, onUploaded }: { minimum: number; onUploaded(item: MediaItem): void }) {
  const { session, status } = useSession();
  const enabled = status === "authenticated" && Boolean(session?.capabilities.media);
  const [supported, setSupported] = useState(false);
  const [stage, setStage] = useState<"idle" | "asking" | "recording" | "review" | "uploading">("idle");
  const [elapsed, setElapsed] = useState(0);
  const [take, setTake] = useState<Take | null>(null);
  const [percent, setPercent] = useState(0);
  const [issue, setIssue] = useState("");
  const [note, setNote] = useState("");
  const recorder = useRef<MediaRecorder | null>(null);
  const started = useRef(0);
  const reservation = useRef<UploadReservation | null>(null);
  const controller = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    setSupported(typeof navigator !== "undefined" && typeof navigator.mediaDevices?.getUserMedia === "function" && typeof MediaRecorder !== "undefined");
    return () => {
      mounted.current = false;
      controller.current?.abort();
      const current = recorder.current;
      if (current && current.state !== "inactive") current.stop();
      current?.stream.getTracks().forEach(track => track.stop());
    };
  }, []);
  useEffect(() => () => { if (take) URL.revokeObjectURL(take.url); }, [take]);
  useEffect(() => {
    if (stage !== "recording") return;
    const timer = setInterval(() => {
      const seconds = (Date.now() - started.current) / 1000;
      setElapsed(seconds);
      if (seconds >= RECORDING_LIMIT_SECONDS && recorder.current?.state === "recording") recorder.current.stop();
    }, 250);
    return () => clearInterval(timer);
  }, [stage]);

  async function start() {
    if (!enabled || stage === "asking" || stage === "recording" || stage === "uploading") return;
    setIssue(""); setNote(""); setStage("asking");
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      if (!mounted.current) { stream.getTracks().forEach(track => track.stop()); return; }
      const type = recordingType(value => MediaRecorder.isTypeSupported(value));
      const next = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      const chunks: Blob[] = [];
      let interrupted = false;
      next.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      const stopIfInterrupted = () => { interrupted = true; if (next.state !== "inactive") next.stop(); };
      next.onerror = stopIfInterrupted;
      next.stream.getAudioTracks().forEach(track => { track.onended = stopIfInterrupted; });
      next.onstop = () => {
        next.stream.getTracks().forEach(track => { track.onended = null; track.stop(); });
        recorder.current = null;
        if (!mounted.current) return;
        const blob = new Blob(chunks, { type: next.mimeType || type || chunks[0]?.type || "audio/webm" });
        const recorded = (Date.now() - started.current) / 1000;
        if (blob.size < MIN_RECORDING_BYTES || recorded < 1) { setStage("idle"); setIssue("Nothing was recorded. Check your microphone and try again."); return; }
        void review(blob, interrupted, recorded);
      };
      recorder.current = next;
      started.current = Date.now();
      setElapsed(0);
      next.start(1000);
      setStage("recording");
    } catch (error) {
      stream?.getTracks().forEach(track => track.stop());
      recorder.current = null;
      if (!mounted.current) return;
      setStage("idle");
      setIssue(error instanceof DOMException && error.name === "NotAllowedError"
        ? "Microphone access was declined. Allow it in your browser settings, or upload a recording instead."
        : "The microphone is unavailable. Try another microphone, or upload a recording instead.");
    }
  }

  async function review(blob: Blob, interrupted: boolean, recorded: number) {
    let seconds: number | null = null;
    try { seconds = await measureNarration(blob); } catch { seconds = null; }
    if (!mounted.current) return;
    reservation.current = null;
    setTake(previous => { if (previous) URL.revokeObjectURL(previous.url); return { blob, url: URL.createObjectURL(blob), seconds, recorded, type: blob.type, at: new Date() }; });
    setStage("review");
    if (interrupted) setIssue("Recording stopped early because the microphone was disconnected. Listen back before you use it.");
  }

  async function use() {
    if (!take || !session || stage === "uploading") return;
    const epoch = sessionWorkEpoch();
    const attempt = new AbortController(); controller.current = attempt;
    const { type, name } = recordingFile(take.type, take.at);
    setStage("uploading"); setPercent(0); setIssue("");
    try {
      const item = await uploadFile(new File([take.blob], name, { type }), session.csrfToken, setPercent, attempt.signal, reservation, { accountId: session.account.id, userId: session.user.id });
      if (attempt.signal.aborted || sessionWorkEpoch() !== epoch || !mounted.current) return;
      reservation.current = null;
      setTake(null); setStage("idle");
      setNote("Your recording is in your library and chosen for this post. We check it before the post goes live.");
      onUploaded(item);
    } catch (error) {
      if (!mounted.current || sessionWorkEpoch() !== epoch) return;
      setStage("review");
      setIssue(attempt.signal.aborted ? "Upload paused. Use this recording again to resume." : errorText(error));
    } finally { if (controller.current === attempt) controller.current = null; }
  }

  function discard() {
    reservation.current = null;
    setTake(null); setStage("idle"); setIssue(""); setNote("");
  }

  if (!supported) return <p className="ct-field-note">Recording in the app isn’t available in this browser. Upload a recording below instead.</p>;
  // If this browser can't read the take's length, the time spent recording is an upper bound:
  // a take recorded for less than the minimum is always too short. The server measures it again.
  const length = take ? take.seconds ?? take.recorded : null;
  const short = length != null && length < minimum;
  return <section className="ct-recorder" aria-label="Record your explanation">
    <div className="ct-recorder-row">
      <span className={"ct-recorder-dot" + (stage === "recording" ? " live" : "")} aria-hidden="true" />
      <div className="ct-recorder-copy">
        <strong>{stage === "recording" ? "Recording" : stage === "review" || stage === "uploading" ? "Listen back" : "Record your explanation"}</strong>
        <span>{stage === "recording" ? <><span className="ct-recorder-time" aria-live="off">{timeLabel(elapsed)}</span> · {elapsed < minimum ? `keep going, at least ${timeLabel(minimum)}` : "long enough, stop when you’re finished"}</> : stage === "review" || stage === "uploading" ? (length != null ? timeLabel(length) + (short ? ` · shorter than ${timeLabel(minimum)}` : " · ready to use") : "Length is checked after upload") : `Speak for at least ${timeLabel(minimum)}, up to ${timeLabel(RECORDING_LIMIT_SECONDS)}.`}</span>
      </div>
      {stage === "recording"
        ? <button className="ct-button" type="button" onClick={() => recorder.current?.stop()}>Stop</button>
        : stage === "idle" || stage === "asking"
          ? <button className="ct-button" type="button" disabled={!enabled || stage === "asking"} onClick={() => void start()}>{stage === "asking" ? "Allow the microphone…" : "Record"}</button>
          : null}
    </div>
    {stage === "recording" && <progress className="ct-recorder-meter" max={minimum} value={Math.min(elapsed, minimum)} aria-label="Progress towards the minimum length" />}
    {take && (stage === "review" || stage === "uploading") && <>
      <audio className="ct-recorder-audio" controls src={take.url} preload="metadata" />
      {short && <p className="ct-error-text" role="alert">This take is shorter than {timeLabel(minimum)}. Record again and say a little more about the look, the steps or the products.</p>}
      {stage === "uploading" ? <div className="ct-upload-progress"><progress max={100} value={percent} aria-label="Upload progress" /><span role="status">{percent === 100 ? "Confirming your recording…" : `Uploading ${percent}%`}</span><button className="ct-button ct-button-soft" type="button" onClick={() => controller.current?.abort()}>Pause</button></div>
        : <div className="ct-actions"><button className="ct-button" type="button" disabled={short || !enabled} onClick={() => void use()}>Use this recording</button><button className="ct-button ct-button-soft" type="button" onClick={() => { discard(); void start(); }}>Record again</button><button className="ct-text-button" type="button" onClick={discard}>Discard</button></div>}
    </>}
    {issue && <p className="ct-error-text" role="alert">{issue}<PlanHint message={issue} /></p>}
    {note && <p className="ct-success-text" role="status">{note}</p>}
  </section>;
}
