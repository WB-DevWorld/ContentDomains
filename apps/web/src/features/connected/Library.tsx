"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import Icon from "@/components/Icon";
import { errorText } from "./api";
import type { MediaItem, Page } from "./contracts";
import { safeMediaUrl } from "./mode";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { Empty, Loading, Problem } from "./Shell";
import { fileKind, uploadFile, type UploadReservation } from "./upload";

export default function ConnectedLibrary() { return <AccountRequired><LibraryContent /></AccountRequired>; }
function LibraryContent() {
  const { session } = useSession();
  const library = useResource<Page<MediaItem>>("/api/media", session!.account.id);
  const pending = library.data?.items.some(item => ["pending", "uploaded", "processing"].includes(item.status));
  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(() => { if (!document.hidden) library.reload(); }, 10000);
    return () => clearInterval(timer);
  }, [pending, library.reload]);
  return <div className="ct-page"><header className="ct-heading"><div><span className="ct-eyebrow">Your creative collection</span><h1>A home for your media.</h1><p>Keep photos, videos and narration together, ready for your next post.</p></div><Link className="ct-button ct-button-soft" href="/studio/">Create a post</Link></header>
    {session!.capabilities.media ? <UploadPanel onUploaded={library.reload} /> : <p className="ct-info">New uploads are temporarily unavailable. Your existing media remains below.</p>}
    <div className="ct-section-heading"><h2>Your files</h2><button className="ct-text-button" disabled={library.loading} onClick={library.reload}>Refresh</button></div>
    {library.loading && !library.data ? <Loading text="Opening your library…" /> : library.error ? <Problem message={library.error} retry={library.reload} /> : !library.data?.items.length ? <Empty title="Keep the details you love."><p>Add your first photo, clip or spoken explanation above.</p></Empty> : <div className="ct-library-grid">{library.data.items.map(item => <MediaTile key={item.id} item={item} />)}</div>}
  </div>;
}

export function UploadPanel({ onUploaded, accept = "image/*,video/*,audio/*", label = "Add to your library" }: { onUploaded(item: MediaItem): void; accept?: string; label?: string }) {
  const { session } = useSession();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [percent, setPercent] = useState(0);
  const [issue, setIssue] = useState("");
  const [note, setNote] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const controller = useRef<AbortController | null>(null);
  const reservation = useRef<UploadReservation | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  async function upload() {
    if (!file || !session || busy) return;
    const attempt = new AbortController(); controller.current = attempt;
    setBusy(true); setPercent(0); setIssue(""); setNote("");
    try {
      const item = await uploadFile(file, session.csrfToken, setPercent, attempt.signal, reservation);
      if (attempt.signal.aborted) return;
      onUploaded(item); setFile(null);
      if (input.current) input.current.value = "";
      setNote(item.status === "ready" ? "Your file is ready to use." : "Your file was received. We’re checking it before it can be published.");
    } catch (error) {
      setIssue(attempt.signal.aborted ? "Upload stopped. You can try again." : errorText(error));
    } finally { if (controller.current === attempt) { setBusy(false); controller.current = null; } }
  }
  return <section className="ct-upload-panel" aria-label={label}><div className="ct-upload-icon"><Icon name="plus" size={25} /></div><div className="ct-upload-body"><h2>{label}</h2><p>Choose a file up to 64 MB. Photos: JPEG, PNG or WebP. Video: up to 60 seconds. Audio: up to 5 minutes.</p><input ref={input} type="file" accept={accept} aria-label={label} disabled={busy} onChange={event => { const selected = event.target.files?.[0] ?? null; reservation.current = null; setFile(selected); setNote(""); setIssue(selected && (!fileKind(selected) || !selected.size) ? "Choose a non-empty photo, video or audio file." : ""); }} />
    {busy && <div className="ct-upload-progress"><progress max={100} value={percent} aria-label="Upload progress" /><span role="status">{percent === 100 ? "Confirming your file…" : `Uploading ${percent}%`}</span></div>}
    {issue && <p className="ct-error-text" role="alert">{issue}</p>}{note && <p className="ct-success-text" role="status">{note}</p>}</div><div className="ct-upload-actions">{busy ? <button className="ct-button ct-button-soft" type="button" onClick={() => controller.current?.abort()}>Stop upload</button> : <button className="ct-button" type="button" disabled={!file || !fileKind(file) || !file.size} onClick={() => void upload()}>Upload file</button>}</div></section>;
}

export function MediaTile({ item }: { item: MediaItem }) {
  const source = safeMediaUrl(item.url);
  return <article className="ct-media-tile"><div className={"ct-media-preview ct-media-" + item.kind}>{source && item.kind === "image" ? <img src={source} alt={item.fileName || "Your uploaded photo"} loading="lazy" /> : source && item.kind === "video" ? <video src={source} controls preload="metadata" playsInline /> : source && item.kind === "audio" ? <audio src={source} controls preload="none" /> : <Icon name={item.kind === "audio" ? "activity" : "studio"} size={32} />}</div><div className="ct-media-description"><strong>{item.fileName || (item.kind === "audio" ? "Spoken explanation" : "Uploaded " + item.kind)}</strong><span className={"ct-status ct-status-" + item.status}>{mediaStatus(item.status)}</span>{typeof item.byteLength === "number" && <small>{(item.byteLength / 1024 / 1024).toFixed(1)} MB{typeof item.durationSeconds === "number" ? " · " + Math.round(item.durationSeconds) + " seconds" : ""}</small>}</div></article>;
}
export function mediaStatus(status: string) { return ({ pending: "Upload not confirmed", uploaded: "Received", processing: "Processing", ready: "Ready", failed: "Needs attention" })[status] ?? "Checking"; }
