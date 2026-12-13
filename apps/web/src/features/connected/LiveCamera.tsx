"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Live camera preview from the v10 Studio (references/prototypes/v10/src/features/studio/CameraCapture.tsx).
 * Takes a photo from the preview or records a silent clip of up to 60 seconds, then hands the
 * file to the upload panel. Where the browser has no camera access, `fallback` is shown instead.
 */
type Mode = "photo" | "video";
type Phase = "idle" | "opening" | "preview" | "recording" | "saving";
const MAX_VIDEO_BYTES = 64 * 1024 * 1024;
const MAX_VIDEO_MS = 60_000;

export function LiveCamera({ disabled, onCapture, fallback }: { disabled: boolean; onCapture(file: File): void; fallback: ReactNode }) {
  const [supported, setSupported] = useState<boolean | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [mode, setMode] = useState<Mode>("photo");
  const [status, setStatus] = useState("");
  const [ready, setReady] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const timeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const generation = useRef(0);

  useEffect(() => { setSupported(typeof navigator !== "undefined" && typeof navigator.mediaDevices?.getUserMedia === "function"); }, []);

  function release() {
    generation.current++;
    clearTimeout(timeout.current);
    if (recorder.current) {
      recorder.current.onstop = recorder.current.ondataavailable = recorder.current.onerror = null;
      if (recorder.current.state !== "inactive") recorder.current.stop();
      recorder.current = null;
    }
    stream.current?.getTracks().forEach(track => { track.onended = null; track.stop(); });
    stream.current = null;
    if (video.current) video.current.srcObject = null;
  }
  function close(message = "") { release(); setReady(false); setPhase("idle"); setStatus(message); }
  // Turn the camera off when the page is hidden or left.
  useEffect(() => {
    if (phase === "idle") return;
    const suspend = () => { if (document.hidden) close("Camera closed. You can open it again."); };
    document.addEventListener("visibilitychange", suspend);
    return () => document.removeEventListener("visibilitychange", suspend);
  }, [phase]);
  useEffect(() => () => release(), []);

  async function open(next: Mode) {
    if (next === "video" && typeof MediaRecorder === "undefined") { setStatus("Video recording isn’t available in this browser. Take a photo, or use your camera app."); return; }
    const request = ++generation.current;
    setMode(next); setStatus(""); setReady(false); setPhase("opening");
    try {
      const live = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false });
      if (request !== generation.current || !video.current) { live.getTracks().forEach(track => track.stop()); return; }
      stream.current = live;
      for (const track of live.getVideoTracks()) track.onended = () => close("The camera disconnected. Try again or choose a file.");
      video.current.srcObject = live;
      await video.current.play();
      if (generation.current === request) setPhase("preview");
    } catch (error) {
      if (generation.current === request) close(error instanceof DOMException && error.name === "NotAllowedError"
        ? "Camera permission was declined. Allow the camera in your browser, or choose a file."
        : "The camera couldn’t be opened. Try again, or choose a file.");
    }
  }
  function finish(blob: Blob, extension: string) {
    const date = new Date().toISOString().replace(/[:.]/g, "-");
    const file = new File([blob], `Matlao-${mode}-${date}.${extension}`, { type: blob.type });
    close();
    onCapture(file);
  }
  function takePhoto() {
    const frame = video.current;
    if (!frame || !frame.videoWidth || !frame.videoHeight) return;
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 2048 / Math.max(frame.videoWidth, frame.videoHeight));
    canvas.width = Math.max(1, Math.round(frame.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(frame.videoHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) { close("Photo capture isn’t available. Choose a photo instead."); return; }
    const request = generation.current;
    setPhase("saving");
    context.drawImage(frame, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(blob => {
      if (request !== generation.current) return;
      if (blob?.size) finish(blob, "jpg"); else close("The photo couldn’t be saved. Try again.");
    }, "image/jpeg", 0.9);
  }
  function recordVideo() {
    if (!stream.current) return;
    try {
      const recording = new MediaRecorder(stream.current);
      const chunks: Blob[] = [];
      let bytes = 0;
      recorder.current = recording;
      recording.ondataavailable = event => {
        bytes += event.data.size;
        if (bytes > MAX_VIDEO_BYTES) { close("The clip reached the file limit. Record a shorter one."); return; }
        if (event.data.size) chunks.push(event.data);
      };
      recording.onerror = () => close("Recording stopped unexpectedly. Try again or choose a video.");
      recording.onstop = () => {
        const type = recording.mimeType || chunks[0]?.type || "video/webm";
        if (!bytes) { close("The clip was empty. Try again."); return; }
        finish(new Blob(chunks, { type }), type.includes("mp4") ? "mp4" : type.includes("ogg") ? "ogv" : "webm");
      };
      recording.start(1000);
      timeout.current = setTimeout(() => { if (recording.state === "recording") recording.stop(); }, MAX_VIDEO_MS);
      setPhase("recording");
    } catch { close("Video recording couldn’t start. Try choosing a video."); }
  }

  if (supported === false) return <>{fallback}</>;
  return <section className="ct-camera" aria-label="Camera">
    <video ref={video} hidden={phase === "idle"} className="ct-camera-preview" autoPlay playsInline muted aria-label="Live camera preview" onLoadedData={() => setReady(true)} />
    {phase === "idle" ? <div className="ct-camera-buttons">
      <button className="ct-button ct-button-soft" type="button" disabled={disabled || !supported} onClick={() => void open("photo")}>Take a photo</button>
      <button className="ct-button ct-button-soft" type="button" disabled={disabled || !supported} onClick={() => void open("video")}>Record a video</button>
    </div> : <>
      <p role="status" className="ct-field-note">{phase === "opening" ? "Opening camera…" : phase === "recording" ? "Recording · stops after 60 seconds" : phase === "saving" ? "Saving photo…" : mode === "video" ? "Silent video · up to 60 seconds. Add your voice in the narration step." : "Frame your photo."}</p>
      <div className="ct-camera-buttons">
        {phase === "preview" && <button className="ct-button" type="button" disabled={!ready} onClick={mode === "photo" ? takePhoto : recordVideo}>{mode === "photo" ? "Capture photo" : "Start recording"}</button>}
        {phase === "recording" && <button className="ct-button" type="button" onClick={() => { if (recorder.current?.state === "recording") recorder.current.stop(); }}>Finish video</button>}
        <button className="ct-button ct-button-soft" type="button" onClick={() => close()}>Cancel camera</button>
      </div>
    </>}
    {status && <p role="status" className="ct-field-note">{status}</p>}
  </section>;
}
