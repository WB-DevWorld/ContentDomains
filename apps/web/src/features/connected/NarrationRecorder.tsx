"use client";
import { useEffect, useRef, useState } from "react";
import { errorText } from "./api";
import type { MediaItem } from "./contracts";
import { measureNarration, timeLabel } from "../studio/narration";
import { useSession } from "./session";
import { sessionWorkEpoch } from "./session-recovery";
import { uploadFile, type UploadReservation } from "./upload";
import { PlanHint } from "./plan-hint";
import type { UploadActivity } from "./Library";
import { isSilent, listenTo } from "./hearing";

/** "recording" also covers asking for the microphone. */
export type VoiceActivity = UploadActivity | "recording";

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

const CANNOT_HEAR = "We can’t hear you. Check your microphone and record again.";

/** Why a voice note matters and what to say in it (owner, 31 December, M-221). */
export function VoiceGuide() {
  return <div className="ct-voice-guide">
    <h3>Say it in your own voice</h3>
    <p>Talk as if you are sending a voice note to a friend, or speaking with a client on a call. Your voice helps people connect with you, and your words help more people find your post.</p>
    <p>Talk about what is in your photos, video or text. You can also share how you did it, who it suits, what you think or what you prefer.</p>
    <p>Please don’t upload music, silence or an empty recording.</p>
  </div>;
}

type Take = { blob: Blob; url: string; seconds: number | null; recorded: number; type: string; at: Date };

/**
 * v10 Studio: record the spoken explanation in the app. The take is checked against the
 * plan's minimum on the device. A take that is long enough is added to the post at once,
 * unless the member records again (M-174); the server measures it again before the post
 * can publish.
 */
export function NarrationRecorder({ minimum, chosenId, deletedIds, onUploaded, onActivity }: { minimum: number; chosenId: string; /** Files deleted on this page. */ deletedIds?: string[]; onUploaded(item: MediaItem): void; onActivity?(activity: VoiceActivity): void }) {
  const { session, status } = useSession();
  const enabled = status === "authenticated" && Boolean(session?.capabilities.media);
  const [supported, setSupported] = useState(false);
  const [stage, setStage] = useState<"idle" | "asking" | "recording" | "review" | "uploading" | "added">("idle");
  const [elapsed, setElapsed] = useState(0);
  const [take, setTake] = useState<Take | null>(null);
  const [percent, setPercent] = useState(0);
  const [issue, setIssue] = useState("");
  const [added, setAdded] = useState<MediaItem | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const started = useRef(0);
  const hearing = useRef<ReturnType<typeof listenTo>>(null);
  const [unheard, setUnheard] = useState(false);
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
      hearing.current?.stop(); hearing.current = null;
    };
  }, []);
  useEffect(() => () => { if (take) URL.revokeObjectURL(take.url); }, [take]);
  useEffect(() => {
    if (stage !== "recording") return;
    const timer = setInterval(() => {
      const seconds = (Date.now() - started.current) / 1000;
      setElapsed(seconds);
      const heard = hearing.current?.check();
      setUnheard(Boolean(heard && isSilent(heard)));
      if (seconds >= RECORDING_LIMIT_SECONDS && recorder.current?.state === "recording") recorder.current.stop();
    }, 250);
    return () => clearInterval(timer);
  }, [stage]);

  async function start() {
    if (!enabled || stage === "asking" || stage === "recording") return;
    setIssue(""); setStage("asking");
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      if (!mounted.current) { stream.getTracks().forEach(track => track.stop()); setStage("idle"); return; }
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
        const heard = hearing.current?.stop(); hearing.current = null;
        setUnheard(false);
        // A page hidden by an ended session keeps what was said, ready when it shows again.
        const hidden = !mounted.current;
        const blob = new Blob(chunks, { type: next.mimeType || type || chunks[0]?.type || "audio/webm" });
        const recorded = (Date.now() - started.current) / 1000;
        if (blob.size < MIN_RECORDING_BYTES || recorded < 1) { setStage("idle"); setIssue("Nothing was recorded. Check your microphone and try again."); return; }
        void review(blob, interrupted || hidden, recorded, Boolean(heard && isSilent(heard)));
      };
      recorder.current = next;
      started.current = Date.now();
      setElapsed(0); setUnheard(false);
      next.start(1000);
      hearing.current = listenTo(stream);
      setStage("recording");
    } catch (error) {
      stream?.getTracks().forEach(track => track.stop());
      recorder.current = null;
      setStage("idle");
      if (!mounted.current) return;
      setIssue(error instanceof DOMException && error.name === "NotAllowedError"
        ? "Microphone access was declined. Allow it in your browser settings, or upload a recording instead."
        : "The microphone is unavailable. Try another microphone, or upload a recording instead.");
    }
  }

  async function review(blob: Blob, interrupted: boolean, recorded: number, silent: boolean) {
    let seconds: number | null = null;
    try { seconds = await measureNarration(blob); } catch { seconds = null; }
    reservation.current = null;
    const next: Take = { blob, url: URL.createObjectURL(blob), seconds, recorded, type: blob.type, at: new Date() };
    setTake(next);
    setStage("review");
    // Not put on the post by itself. The member can listen back and still use it: the server checks it too.
    if (silent) setIssue(CANNOT_HEAR);
    else if (interrupted) setIssue("Recording stopped before you ended it. Listen back before you use it.");
    else if (mounted.current && (seconds ?? recorded) >= minimum) void send(next);
  }

  async function send(take: Take) {
    if (!session || !enabled) return;
    const epoch = sessionWorkEpoch();
    const attempt = new AbortController(); controller.current = attempt;
    const { type, name } = recordingFile(take.type, take.at);
    setStage("uploading"); setPercent(0); setIssue("");
    try {
      const item = await uploadFile(new File([take.blob], name, { type }), session.csrfToken, setPercent, attempt.signal, reservation, { accountId: session.account.id, userId: session.user.id });
      if (controller.current !== attempt) return;
      if (attempt.signal.aborted || sessionWorkEpoch() !== epoch) { setStage("review"); return; }
      reservation.current = null;
      setAdded(item); setStage("added");
      onUploaded(item);
    } catch (error) {
      // Recording again puts this take aside, so its stopped upload says nothing.
      // Any other stop, an ended session included, keeps the take so the member can send it again.
      if (controller.current !== attempt) return;
      setStage("review");
      setIssue(attempt.signal.aborted ? "Upload paused. Use this recording again to resume." : errorText(error));
    } finally { if (controller.current === attempt) controller.current = null; }
  }

  function discard() {
    const uploading = controller.current;
    controller.current = null; uploading?.abort();
    reservation.current = null;
    setTake(null); setAdded(null); setStage("idle"); setIssue("");
  }
  // A deleted recording can't be offered again.
  const deleted = Boolean(added && deletedIds?.includes(added.id));
  useEffect(() => { if (deleted) discard(); }, [deleted]);
  const activity: VoiceActivity = stage === "asking" || stage === "recording" ? "recording" : stage === "uploading" ? "uploading" : stage === "review" ? "stopped" : "idle";
  useEffect(() => { onActivity?.(activity); }, [activity]);

  if (!supported) return <p className="ct-field-note">Recording in the app isn’t available in this browser. Upload a recording below instead.</p>;
  // If this browser can't read the take's length, the time spent recording is an upper bound:
  // a take recorded for less than the minimum is always too short. The server measures it again.
  const length = take ? take.seconds ?? take.recorded : null;
  const short = length != null && length < minimum;
  const listening = stage === "review" || stage === "uploading" || stage === "added";
  const chosen = Boolean(added && added.id === chosenId);
  const again = <button className="ct-button ct-button-soft" type="button" disabled={!enabled} onClick={() => { discard(); void start(); }}>Record again</button>;
  return <section className="ct-recorder" aria-label="Record your explanation">
    <div className="ct-recorder-row">
      <span className={"ct-recorder-dot" + (stage === "recording" ? " live" : "")} aria-hidden="true" />
      <div className="ct-recorder-copy">
        <strong>{stage === "recording" ? "Recording" : stage === "added" ? (chosen ? "Your recording is on this post" : "Your recording is in your library") : listening ? "Listen back" : "Record your explanation"}</strong>
        <span>{stage === "recording" ? <><span className="ct-recorder-time" aria-live="off">{timeLabel(elapsed)}</span> · {elapsed < minimum ? `keep going, ${timeLabel(Math.ceil(minimum - elapsed))} to go` : `long enough, stop when you’re finished (${timeLabel(RECORDING_LIMIT_SECONDS - elapsed)} left)`}</> : listening ? (length != null ? timeLabel(length) + (short ? ` · shorter than ${timeLabel(minimum)}` : stage === "added" ? "" : " · long enough") : "Length is checked after upload") : `Speak for at least ${timeLabel(minimum)}, up to ${timeLabel(RECORDING_LIMIT_SECONDS)}.`}</span>
      </div>
      {stage === "recording"
        ? <button className="ct-button" type="button" onClick={() => recorder.current?.stop()}>Stop</button>
        : stage === "idle" || stage === "asking"
          ? <button className="ct-button" type="button" disabled={!enabled || stage === "asking"} onClick={() => void start()}>{stage === "asking" ? "Allow the microphone…" : "Record"}</button>
          : null}
    </div>
    {stage === "recording" && <progress className="ct-recorder-meter" max={minimum} value={Math.min(elapsed, minimum)} aria-label="Progress towards the minimum length" />}
    {stage === "recording" && <span className="sf-sr" role="status">{elapsed >= minimum ? "Long enough. Stop when you’re finished." : ""}</span>}
    {stage === "recording" && unheard && <p className="ct-error-text" role="alert">We can’t hear you. Check your microphone, or move closer to it.</p>}
    {!enabled && status === "authenticated" && <p className="ct-field-note">Recording is off for now, because files can’t be uploaded at the moment.</p>}
    {take && listening && <>
      <audio className="ct-recorder-audio" controls src={take.url} preload="metadata" />
      {short && <p className="ct-error-text" role="alert">This take is shorter than {timeLabel(minimum)}. Record again and say a little more about the look, the steps or the products.</p>}
      {stage === "uploading" ? <div className="ct-upload-progress"><progress max={100} value={percent} aria-label="Upload progress" /><span role="status">{percent === 100 ? "Confirming your recording…" : `Uploading ${percent}%`}</span><button className="ct-button ct-button-soft" type="button" onClick={() => controller.current?.abort()}>Pause</button>{again}</div>
        : stage === "added" ? <>
          <p className={chosen ? "ct-success-text" : "ct-field-note"} role="status">{chosen ? "Added. We check it before the post goes live. If you record again, this one stays in your library." : "This recording is not on the post now."}</p>
          <div className="ct-actions">{!chosen && added && <button className="ct-button" type="button" onClick={() => onUploaded(added)}>Use this recording</button>}{again}</div>
        </>
        : <div className="ct-actions"><button className="ct-button" type="button" disabled={short || !enabled} onClick={() => void send(take)}>Use this recording</button>{again}<button className="ct-text-button" type="button" onClick={discard}>Discard</button></div>}
    </>}
    {issue && <p className="ct-error-text" role="alert">{issue}<PlanHint message={issue} /></p>}
  </section>;
}
