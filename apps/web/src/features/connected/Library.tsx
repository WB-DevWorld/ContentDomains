"use client";
import { LiveCamera } from "./LiveCamera";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Icon from "@/components/Icon";
import { api, errorText } from "./api";
import { narrationPlaybackProps } from "./audio-guard";
import type { MediaItem } from "./contracts";
import { MediaPrivacy } from "./CollectionPrivacy";
import { safeMediaUrl } from "./mode";
import { MorePosts, usePages } from "./post-pages";
import { AccountRequired, useSession } from "./session";
import { Empty, Loading, Problem } from "./Shell";
import { fileKind, matchesUploadFile, resumeUpload, uploadFile, type UploadReservation } from "./upload";
import { shrinkPhoto } from "./photo-shrink";
import { useDataSaver } from "./data-saver";
import { sessionWorkEpoch } from "./session-recovery";
import "./studio-polish.css";
import { PlanHint } from "./plan-hint";
import { pickForPost } from "./studio-start";
import { useResource } from "./resource";

export default function ConnectedLibrary() { return <AccountRequired preserveOnExpiry><LibraryContent /></AccountRequired>; }
const KINDS = [["all", "All files"], ["image", "Photos"], ["video", "Clips"], ["audio", "Voice notes"]] as const;

function LibraryContent() {
  const { session, status } = useSession();
  // Library organisation, after v10: type, in use or not, file-name search and order, all on the server.
  const [kind, setKind] = useState("all");
  const [use, setUse] = useState("all");
  const [sort, setSort] = useState("newest");
  const [draft, setDraft] = useState("");
  const [q, setQ] = useState("");
  const params = new URLSearchParams();
  if (kind !== "all") params.set("kind", kind);
  if (use !== "all") params.set("use", use);
  if (sort !== "newest") params.set("sort", sort);
  if (q) params.set("q", q);
  const query = params.toString();
  const filtered = Boolean(query);
  const library = usePages<MediaItem>("/api/media" + (query ? "?" + query : ""), session!.account.id);
  const pending = library.items.some(item => ["pending", "uploaded", "processing"].includes(item.status));
  useEffect(() => {
    if (!pending || status !== "authenticated") return;
    const timer = setInterval(() => { if (!document.hidden) library.reload(); }, 10000);
    return () => clearInterval(timer);
  }, [pending, library.reload, status]);
  function clear() { setKind("all"); setUse("all"); setSort("newest"); setDraft(""); setQ(""); }
  return <div className="ct-page"><header className="ct-heading"><div><span className="ct-eyebrow">Media library</span><h1>A home for your media.</h1><p>Keep photos, videos and narration together, ready for your next post.</p></div><Link className="ct-button ct-button-soft" href="/studio/">Create a post</Link></header>
    <StorageMeter revision={library.items.length} />
    <UploadPanel onUploaded={library.reload} onPending={library.reload} />
    <div className="ct-section-heading"><h2>Your files</h2><button type="button" className="ct-text-button" disabled={library.loading} onClick={library.reload}>Refresh</button></div>
    <div className="ct-library-tools">
      <div className="ct-library-kinds" role="group" aria-label="Show file type">{KINDS.map(([value, label]) => <button key={value} type="button" aria-pressed={kind === value} onClick={() => setKind(value)}>{label}</button>)}</div>
      <form role="search" aria-label="Search your files" onSubmit={event => { event.preventDefault(); setQ(draft.trim()); }}>
        <input type="search" aria-label="Search by file name" placeholder="Search by file name" value={draft} onChange={event => { setDraft(event.target.value); if (!event.target.value) setQ(""); }} />
        <button className="ct-button ct-button-soft" type="submit">Search</button>
      </form>
      <label className="ct-field ct-library-select">Use<select value={use} onChange={event => setUse(event.target.value)}><option value="all">All files</option><option value="used">In a post</option><option value="unused">Not used yet</option></select></label>
      <label className="ct-field ct-library-select">Order<select value={sort} onChange={event => setSort(event.target.value)}><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></label>
    </div>
    {filtered && <p className="ct-field-note" role="status">Showing {library.items.length}{library.nextCursor ? "+" : ""} {library.items.length === 1 ? "file" : "files"} that match. <button className="ct-text-button" type="button" onClick={clear}>Show all files</button></p>}
    {library.loading && !library.data ? <Loading text="Opening your library…" /> : library.error ? <Problem message={library.error} retry={library.reload} /> : !library.items.length ? (filtered ? <Empty title="No files match."><p>Try another type, use or name.</p><button className="ct-button" type="button" onClick={clear}>Show all files</button></Empty> : <Empty title="Keep the details you love."><p>Add your first photo, clip or spoken explanation above.</p></Empty>) : <><div className="ct-library-grid">{library.items.map(item => <MediaTile key={item.id} item={item} onRecovered={library.reload} onDeleted={library.reload} onPrivacyChanged={library.reload} />)}</div>
      <MorePosts nextCursor={library.nextCursor} more={library.more} busy={library.loading || library.moreBusy} error={library.moreError} count={library.items.length} label="Show more files" noun={["file", "files"]} /></>}
  </div>;
}

/** What a panel is doing, for a page that lets the member carry on meanwhile (M-174). */
export type UploadActivity = "idle" | "uploading" | "stopped";

export function UploadPanel({ onUploaded, onPending, accept = "image/*,video/*,audio/*", label = "Add to your library", camera = false, incoming, room, onActivity }: { onUploaded(item: MediaItem, file: File): void; onPending?(): void; accept?: string; label?: string; camera?: boolean; incoming?: File[]; /** Photos and clips the post being made can still take (M-174). */ room?: number; onActivity?(activity: UploadActivity): void }) {
  const { session, status } = useSession();
  const enabled = status === "authenticated" && Boolean(session?.capabilities.media);
  const dataSaver = useDataSaver();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [percent, setPercent] = useState(0);
  const [issue, setIssue] = useState("");
  const [note, setNote] = useState("");
  const [stage, setStage] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const controller = useRef<AbortController | null>(null);
  const reservation = useRef<UploadReservation | null>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  useEffect(() => () => controller.current?.abort(), []);
  // Files shared from another app arrive here one at a time (M-078).
  const [queue, setQueue] = useState<File[]>([]);
  const [left, setLeft] = useState("");
  // Once each: this effect runs again when an ended session comes back.
  const taken = useRef<File[] | undefined>(undefined);
  useEffect(() => { if (incoming?.length && taken.current !== incoming) { taken.current = incoming; pick(incoming); } }, [incoming]);
  const startNext = useRef(false);
  function choose(selected: File | null) {
    startNext.current = Boolean(selected && fileKind(selected) && selected.size);
    if (selected && reservation.current && !matchesUploadFile(selected, reservation.current.info)) reservation.current = null;
    setFile(selected); setNote("");
    setIssue(selected && (!fileKind(selected) || !selected.size) ? "Choose a non-empty photo, video or audio file." : "");
  }
  /** Several files at once: the first starts now and the others follow, one after another. */
  function pick(files: File[]) {
    const chosen = room === undefined ? files : pickForPost(files, Math.max(room, 1), item => fileKind(item));
    setLeft(chosen.length < files.length ? `A post holds a set number of photos and clips, so only the first ${chosen.length === 1 ? "file was" : chosen.length + " files were"} taken.` : "");
    choose(chosen[0] ?? null);
    setQueue(waitingFiles => [...chosen.slice(1), ...waitingFiles]);
  }
  /** Puts the current file aside. The files after it still upload. */
  function skip() {
    if (input.current) input.current.value = "";
    choose(queue[0] ?? null);
    setQueue(queue.slice(1));
  }
  async function upload() {
    if (!file || !session || !enabled || busy) return;
    const epoch = sessionWorkEpoch();
    const attempt = new AbortController(); controller.current = attempt;
    setBusy(true); setPercent(0); setIssue(""); setNote("");
    setStage(reservation.current?.id ? "Checking your saved file…" : "Preparing your upload…");
    try {
      // Reduce only a fresh upload, then keep the reduced copy so a retry sends the same bytes.
      let sending = file;
      if (!reservation.current?.id && dataSaver) {
        setStage("Making your photo smaller…");
        sending = await shrinkPhoto(file, true);
        if (sending !== file) setFile(sending);
      }
      const item = await uploadFile(sending, session.csrfToken, value => { setPercent(value); setStage(value === 100 ? "Confirming your file…" : `Uploading ${value}%`); }, attempt.signal, reservation, { accountId: session.account.id, userId: session.user.id });
      if (attempt.signal.aborted || sessionWorkEpoch() !== epoch) return;
      onUploaded(item, sending); setFile(null);
      if (input.current) input.current.value = "";
      if (queue.length) { choose(queue[0]!); setQueue(queue.slice(1)); }
      else setNote(item.status === "ready" ? "Your file is ready to use." : "Your file was received. We’re checking it before it can be published.");
    } catch (error) {
      if (sessionWorkEpoch() !== epoch) return;
      setIssue(attempt.signal.aborted ? "Upload paused. Resume this file when you’re ready." : errorText(error));
      if (reservation.current?.id) onPending?.();
    } finally { if (controller.current === attempt) { setBusy(false); controller.current = null; } }
  }
  // Choosing or dropping a file starts its upload at once (M-094). A paused or failed upload
  // waits for the member to resume it.
  const [dragging, setDragging] = useState(false);
  const starting = Boolean(file && enabled && startNext.current);
  const activity: UploadActivity = busy || starting ? "uploading" : file && !note ? "stopped" : "idle";
  useEffect(() => { onActivity?.(activity); }, [activity]);
  useEffect(() => {
    if (!startNext.current || !file || busy || !enabled) return;
    startNext.current = false;
    void upload();
  });
  const kinds = accept.includes("audio") ? (accept.includes("image") ? "photo, clip or voice note" : "voice note") : "photo or video";
  const waiting = Boolean(file && !busy && !note);
  return <section className={"ct-upload-panel up-panel" + (busy ? " is-busy" : "")} aria-label={label}>
    <label className={"up-drop" + (dragging ? " is-drag" : "") + (busy || !enabled ? " is-off" : "")}
      onDragOver={event => { if (busy || !enabled) return; event.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={event => { event.preventDefault(); setDragging(false); if (!busy && enabled && event.dataTransfer.files.length) pick(Array.from(event.dataTransfer.files)); }}>
      <input ref={input} className="up-input" type="file" multiple accept={accept} aria-label={label} disabled={busy || !enabled} onChange={event => { if (event.target.files?.length) pick(Array.from(event.target.files)); }} />
      <span className="up-drop-icon" aria-hidden="true"><Icon name="plus" size={24} /></span>
      <span className="up-drop-text"><strong>{busy ? "Uploading your file…" : `Choose a ${kinds}`}</strong><small>{busy ? stage : "or several at once, or drop them here · up to 64 MB each"}</small></span>
    </label>
    {camera && <LiveCamera disabled={busy || !enabled} onCapture={choose} fallback={<div className="ct-capture"><button className="ct-button ct-button-soft" type="button" disabled={busy || !enabled} onClick={() => cameraInput.current?.click()}>Take a photo or clip</button><input ref={cameraInput} className="ct-sr" type="file" accept="image/*,video/*" capture="environment" tabIndex={-1} aria-hidden="true" aria-label="Take a photo or clip" onChange={event => { choose(event.target.files?.[0] ?? null); event.target.value = ""; }} /><small>Opens your camera on a phone or tablet.</small></div>} />}
    <p className="up-rules">Photos: JPEG, PNG or WebP. Video: up to 60 seconds. Audio: up to 5 minutes.</p>
    {waiting && <div className="up-file"><span className="up-file-name">{file!.name || "Your file"}{queue.length ? <small>{queue.length} more {queue.length === 1 ? "file" : "files"} next</small> : null}</span><button className="ct-button" type="button" disabled={!enabled || !fileKind(file!) || !file!.size} onClick={() => void upload()}>{reservation.current ? "Resume upload" : "Upload file"}</button><button className="ct-text-button" type="button" onClick={skip}>{queue.length ? "Skip this file" : "Clear"}</button></div>}
    {!enabled && <p className="ct-info">{status === "authenticated" ? "Uploads are temporarily unavailable. You can keep this file selected and try again later." : "Sign in to resume your selected file."}</p>}
    {busy && <div className="ct-upload-progress up-progress"><progress max={100} value={percent} aria-label="Upload progress" /><span role="status">{stage}{queue.length ? ` · ${queue.length} more after this` : ""}</span><button className="ct-text-button" type="button" onClick={() => controller.current?.abort()}>Pause upload</button></div>}
    {left && <p className="ct-field-note" role="status">{left}</p>}
    {issue && <p className="ct-error-text" role="alert">{issue}<PlanHint message={issue} /></p>}{note && <p className="ct-success-text up-note" role="status">{note}</p>}
  </section>;
}

function UploadRecovery({ item, onRecovered }: { item: MediaItem; onRecovered(item: MediaItem): void }) {
  const { session, status } = useSession();
  const enabled = status === "authenticated" && Boolean(session?.capabilities.media);
  const [file, setFile] = useState<File | null>(null);
  const [needsFile, setNeedsFile] = useState(false);
  const [busy, setBusy] = useState(false);
  const [percent, setPercent] = useState(0);
  const [issue, setIssue] = useState("");
  const reservation = useRef<UploadReservation | null>(null);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  async function chooseOriginal(selected: File | null) {
    // A photo reduced by Data Saver was reserved at its reduced size, so reduce the original again.
    let chosen = selected;
    if (chosen && reservation.current && !matchesUploadFile(chosen, reservation.current.info)) {
      const reduced = await shrinkPhoto(chosen, true);
      if (matchesUploadFile(reduced, reservation.current.info)) chosen = reduced;
    }
    setFile(chosen);
    setIssue(chosen && reservation.current && !matchesUploadFile(chosen, reservation.current.info) ? "Choose the original file with the same name, format and size." : "");
  }
  async function recover() {
    if (!session || !enabled || busy) return;
    const epoch = sessionWorkEpoch(), attempt = new AbortController();
    controller.current = attempt; setBusy(true); setPercent(0); setIssue("");
    const owner = { accountId: session.account.id, userId: session.user.id };
    try {
      if (needsFile && file) {
        const saved = await uploadFile(file, session.csrfToken, setPercent, attempt.signal, reservation, owner);
        if (!attempt.signal.aborted && sessionWorkEpoch() === epoch) onRecovered(saved);
      } else {
        const result = await resumeUpload(item, session.csrfToken, attempt.signal, reservation, owner);
        if (attempt.signal.aborted || sessionWorkEpoch() !== epoch) return;
        if (result.action === "received") onRecovered(result.media);
        else setNeedsFile(true);
      }
    } catch (error) {
      if (sessionWorkEpoch() === epoch) setIssue(attempt.signal.aborted ? "Upload paused. You can resume this file." : errorText(error));
    } finally { if (controller.current === attempt) { controller.current = null; setBusy(false); } }
  }
  const matching = file && reservation.current && matchesUploadFile(file, reservation.current.info);
  return <div className="ct-upload-recovery">
    {needsFile && <><p>Choose the original {item.fileName || "file"} to finish this saved upload.</p><input type="file" accept={item.kind + "/*"} aria-label={"Original file for " + (item.fileName || "this upload")} disabled={busy || !enabled} onChange={event => { void chooseOriginal(event.target.files?.[0] ?? null); }} /></>}
    {busy && <div className="ct-upload-progress"><progress max={100} value={percent} aria-label="Upload recovery progress" /><span role="status">{needsFile ? percent === 100 ? "Confirming your file…" : "Resuming your upload…" : "Checking your saved file…"}</span></div>}
    {issue && <p className="ct-error-text" role="alert">{issue}<PlanHint message={issue} /></p>}
    {busy ? <button type="button" className="ct-button ct-button-soft" onClick={() => controller.current?.abort()}>Pause upload</button> : <button type="button" className="ct-button ct-button-soft" disabled={!enabled || (needsFile && !matching)} onClick={() => void recover()}>{needsFile ? "Resume with this file" : "Resume upload"}</button>}
  </div>;
}

export function MediaTile({ item, onRecovered, onDeleted, onPrivacyChanged }: { item: MediaItem; onRecovered?(item: MediaItem): void; onDeleted?(): void; onPrivacyChanged?(): void }) {
  const source = safeMediaUrl(item.url);
  const tile = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const players = Array.from(tile.current?.querySelectorAll("audio,video") ?? []) as HTMLMediaElement[];
    return () => { for (const player of players) player.pause(); };
  }, [source]);
  return <article ref={tile} className="ct-media-tile"><div className={"ct-media-preview ct-media-" + item.kind}>{source && item.kind === "image" ? <img src={source} alt={item.fileName || "Your uploaded photo"} loading="lazy" /> : source && item.kind === "video" ? <video src={source} controls preload="metadata" playsInline /> : source && item.kind === "audio" ? <audio src={source} controls preload="none" {...narrationPlaybackProps} /> : <Icon name={item.kind === "audio" ? "activity" : "studio"} size={32} />}</div><div className="ct-media-description"><strong>{item.fileName || (item.kind === "audio" ? "Spoken explanation" : "Uploaded " + item.kind)}</strong><span className={"ct-status ct-status-" + item.status}>{item.uploadRecovery === "expired" ? "Upload paused" : mediaStatus(item.status)}</span>{item.status === "ready" && <small className="ct-media-use">{item.usedAsNarration || item.usedOnPost ? "In a post" : "Not used yet"}</small>}{typeof item.byteLength === "number" && <small>{(item.byteLength / 1024 / 1024).toFixed(1)} MB{typeof item.durationSeconds === "number" ? " · " + Math.round(item.durationSeconds) + " seconds" : ""}</small>}{item.status === "failed" && !item.uploadRecovery && <small className="ct-error-text">This file couldn’t be used. Delete it, then upload or record it again.</small>}{onRecovered && item.uploadRecovery && <UploadRecovery item={item} onRecovered={onRecovered} />}{onDeleted && <MediaRemoval item={item} onDeleted={onDeleted} />}{onPrivacyChanged && item.status !== "pending" && <MediaPrivacy mediaId={item.id} current={item.privacy ?? { visibility: "public" }} onChanged={onPrivacyChanged} />}</div></article>;
}
// A narration is listened to here and deleted here, never downloaded or reused (M-015).
// One that belongs to a post stays until that post is deleted.
// The owner deletes a file from the Library (M-015, M-042). A recording or a photo or
// video that is still on a post stays until that post is deleted.
function MediaRemoval({ item, onDeleted }: { item: MediaItem; onDeleted(): void }) {
  const { session } = useSession();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const noun = item.kind === "audio" ? "recording" : item.kind === "video" ? "video" : "photo";
  if (item.usedAsNarration || item.usedOnPost) return <p className="ct-field-note">On a post. Delete that post first to delete this {noun}.</p>;
  if (item.status !== "ready" && item.status !== "failed") return null;
  async function remove() {
    if (!session) return;
    setBusy(true); setIssue("");
    try { await api<{ deleted: boolean }>("/api/media/" + encodeURIComponent(item.id), { method: "DELETE", csrfToken: session.csrfToken }); onDeleted(); }
    catch (error) { setIssue(errorText(error)); setBusy(false); }
  }
  return <div className="ct-media-removal">
    {!confirming ? <button className="ct-text-button" type="button" onClick={() => setConfirming(true)}>Delete {noun}</button> : <div role="alert"><p>Delete this {noun}? It is removed from your library and storage and cannot be restored. If it is in your unfinished post, it is taken out of it.</p><div className="ct-actions"><button className="ct-button" type="button" disabled={busy} onClick={() => void remove()}>{busy ? "Deleting…" : "Delete"}</button><button className="ct-button ct-button-soft" type="button" disabled={busy} onClick={() => setConfirming(false)}>Keep</button></div></div>}
    {issue && <p className="ct-error-text" role="alert">{issue}<PlanHint message={issue} /></p>}
  </div>;
}
export function mediaStatus(status: string) { return ({ pending: "Upload not confirmed", uploaded: "Received", processing: "Processing", ready: "Ready", failed: "Needs attention" })[status] ?? "Checking"; }


type Usage = { plan: string; managed: boolean; usedBytes: number; allowanceBytes: number | null };
const formatBytes = (bytes: number) => bytes >= 1024 ** 3 ? (bytes / 1024 ** 3).toLocaleString(undefined, { maximumFractionDigits: 1 }) + " GB" : Math.max(0, Math.round(bytes / 1024 ** 2)).toLocaleString() + " MB";

/** Storage used against the plan's allowance (M-095). Near the limit it offers more space. */
function StorageMeter({ revision }: { revision: number }) {
  const { session } = useSession();
  const usage = useResource<Usage>("/api/media/usage", (session?.account.id ?? "") + ":" + revision);
  const data = usage.data;
  if (!data || !data.allowanceBytes) return null;
  const share = Math.min(1, data.usedBytes / data.allowanceBytes);
  const near = share >= 0.8;
  return <section className={"ct-storage" + (near ? " ct-storage-near" : "")} aria-label="Storage">
    <div className="ct-storage-row"><strong>{formatBytes(data.usedBytes)} of {formatBytes(data.allowanceBytes)} used</strong><span>{data.plan}</span></div>
    <div className="ct-storage-bar" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)} aria-label="Storage used"><i style={{ width: (share * 100).toFixed(1) + "%" }} /></div>
    {!data.managed && data.plan !== "Ultra" && <p>{near ? "You are close to your storage allowance. " : ""}<Link className="ct-text-link" href="/plans/">{near ? "Get more space" : "Compare storage on each plan"}</Link></p>}
  </section>;
}
