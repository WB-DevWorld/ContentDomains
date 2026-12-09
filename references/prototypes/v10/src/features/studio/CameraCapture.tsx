"use client";
import { useEffect, useRef, useState } from "react";

type Mode = "photo" | "video";
type Phase = "idle" | "opening" | "preview" | "recording" | "saving";
const maxVideoBytes = 64 * 1024 * 1024;

export default function CameraCapture({
  disabled,
  onActive,
  onCapture,
}: {
  disabled: boolean;
  onActive: (active: boolean) => void;
  onCapture: (file: File) => void;
}) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [mode, setMode] = useState<Mode>("photo");
  const [status, setStatus] = useState("");
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const timeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const generation = useRef(0);
  const [ready, setReady] = useState(false);

  function release() {
    generation.current++;
    clearTimeout(timeout.current);
    if (recorder.current) {
      recorder.current.onstop =
        recorder.current.ondataavailable =
        recorder.current.onerror =
          null;
      if (recorder.current.state !== "inactive") recorder.current.stop();
      recorder.current = null;
    }
    stream.current?.getTracks().forEach((track) => {
      track.onended = null;
      track.stop();
    });
    stream.current = null;
    if (video.current) video.current.srcObject = null;
  }
  function close(message = "") {
    release();
    setReady(false);
    setPhase("idle");
    setStatus(message);
    onActive(false);
  }
  useEffect(() => {
    const suspend = () => {
      if (document.hidden) close("Camera closed. You can open it again.");
    };
    if (phase === "idle") return;
    document.addEventListener("visibilitychange", suspend);
    return () => document.removeEventListener("visibilitychange", suspend);
  }, [phase]);
  useEffect(
    () => () => {
      release();
      onActive(false);
    },
    [onActive],
  );

  async function open(next: Mode) {
    if (
      !navigator.mediaDevices?.getUserMedia ||
      (next === "video" && typeof MediaRecorder === "undefined")
    ) {
      setStatus(
        "Camera capture is unavailable here. Use your device’s camera app and upload the file.",
      );
      return;
    }
    const request = ++generation.current;
    setMode(next);
    setStatus("");
    setReady(false);
    setPhase("opening");
    onActive(true);
    try {
      const live = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 1280 },
        },
        audio: false,
      });
      if (request !== generation.current || !video.current) {
        live.getTracks().forEach((track) => track.stop());
        return;
      }
      stream.current = live;
      for (const track of live.getVideoTracks())
        track.onended = () =>
          close(
            "The camera disconnected. Your earlier selection is still saved.",
          );
      video.current.srcObject = live;
      await video.current.play();
      if (generation.current === request) setPhase("preview");
    } catch (e) {
      if (generation.current === request)
        close(
          e instanceof DOMException && e.name === "NotAllowedError"
            ? "Camera permission was declined. Allow the camera in your browser or upload a file."
            : "The camera could not be opened. Try again or upload a file.",
        );
    }
  }
  function finish(blob: Blob, extension: string) {
    const date = new Date().toISOString().replace(/[:.]/g, "-");
    const file = new File(
      [blob],
      "Matlao-" + mode + "-" + date + "." + extension,
      { type: blob.type },
    );
    close();
    onCapture(file);
  }
  function takePhoto() {
    const frame = video.current;
    if (!frame || !frame.videoWidth || !frame.videoHeight) return;
    const image = document.createElement("canvas");
    const scale = Math.min(
      1,
      2048 / Math.max(frame.videoWidth, frame.videoHeight),
    );
    image.width = Math.max(1, Math.round(frame.videoWidth * scale));
    image.height = Math.max(1, Math.round(frame.videoHeight * scale));
    const context = image.getContext("2d");
    if (!context) {
      close("Photo capture is unavailable. Try uploading a photo.");
      return;
    }
    const request = generation.current;
    setPhase("saving");
    context.drawImage(frame, 0, 0, image.width, image.height);
    image.toBlob(
      (blob) => {
        if (request !== generation.current) return;
        if (blob?.size) finish(blob, "jpg");
        else close("The image could not be saved. Try again.");
      },
      "image/jpeg",
      0.9,
    );
  }
  function recordVideo() {
    if (!stream.current) return;
    try {
      const recording = new MediaRecorder(stream.current);
      const chunks: Blob[] = [];
      let bytes = 0;
      recorder.current = recording;
      recording.ondataavailable = (e) => {
        bytes += e.data.size;
        if (bytes > maxVideoBytes) {
          close("The recording reached the file limit. Record a shorter clip.");
          return;
        }
        if (e.data.size) chunks.push(e.data);
      };
      recording.onerror = () =>
        close("Recording stopped unexpectedly. Try again or upload a video.");
      recording.onstop = () => {
        const mime = recording.mimeType || chunks[0]?.type || "video/webm";
        if (!bytes) {
          close("The clip was empty. Try again.");
          return;
        }
        finish(
          new Blob(chunks, { type: mime }),
          mime.includes("mp4") ? "mp4" : mime.includes("ogg") ? "ogv" : "webm",
        );
      };
      recording.start(1000);
      timeout.current = setTimeout(() => {
        if (recording.state === "recording") recording.stop();
      }, 60000);
      setPhase("recording");
    } catch {
      close("Video recording could not start. Try uploading a video.");
    }
  }
  return (
    <section className="st-camera" aria-label="Camera">
      <video
        ref={video}
        hidden={phase === "idle"}
        className="st-camera-preview"
        autoPlay
        playsInline
        muted
        aria-label="Live camera preview"
        onLoadedData={() => setReady(true)}
      />
      {phase === "idle" ? (
        <div className="st-camera-buttons">
          <button
            className="st-secondary"
            type="button"
            disabled={disabled}
            onClick={() => void open("photo")}
          >
            <svg
              width="20"
              height="20"
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinejoin="round"
            >
              <path d="M4 7h3l2-3h6l2 3h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z" />
              <circle cx="12" cy="13" r="4" />
            </svg>
            Take a photo
          </button>
          <button
            className="st-secondary"
            type="button"
            disabled={disabled}
            onClick={() => void open("video")}
          >
            <svg
              width="20"
              height="20"
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinejoin="round"
            >
              <rect x="2" y="6" width="13" height="12" rx="3" />
              <path d="m15 10 7-4v12l-7-4" />
            </svg>
            Record a video
          </button>
        </div>
      ) : (
        <>
          <p role="status">
            {phase === "opening"
              ? "Opening camera…"
              : phase === "recording"
                ? "Recording · stops after 60 seconds"
                : phase === "saving"
                  ? "Saving photo…"
                  : mode === "video"
                    ? "Silent video · up to 60 seconds. Add your voice in the next step."
                    : "Frame your photo."}
          </p>
          <div className="st-camera-buttons">
            {phase === "preview" && (
              <button
                className="st-primary"
                type="button"
                disabled={!ready}
                onClick={mode === "photo" ? takePhoto : recordVideo}
              >
                {mode === "photo" ? "Capture photo" : "Start video recording"}
              </button>
            )}
            {phase === "recording" && (
              <button
                className="st-primary"
                type="button"
                onClick={() => {
                  if (recorder.current?.state === "recording")
                    recorder.current.stop();
                }}
              >
                Finish video
              </button>
            )}
            <button
              className="st-secondary"
              type="button"
              onClick={() => close()}
            >
              Cancel camera
            </button>
          </div>
        </>
      )}
      {status && <p role="status">{status}</p>}
    </section>
  );
}
