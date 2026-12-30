"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type TouchEvent } from "react";
import Icon from "@/components/Icon";
import type { MediaItem } from "./contracts";
import { mediaWaitCopy, slideGesture, slideIndex, visualItemLabel, visualMedia } from "./media-selection";
import { safeMediaUrl } from "./mode";
import { useDataSaver } from "./data-saver";
import { useNearView } from "./WhenNear";
import "./v10-post-media.css";

/**
 * How wide a post's photo counts when the browser picks a file. A phone is told 180 pixels, not its
 * real width, so it takes the 720-pixel WebP: counted at full width, a phone with a sharp screen takes
 * the 1600-pixel one, about eight times the data (M-180). Opening the photo still loads the full one.
 */
export const POST_PHOTO_SIZES = "(max-width: 480px) 180px, (max-width: 760px) 100vw, 680px";

/** A clip further down a page asks for its still and its length only when it comes near, so the first photo is not kept waiting. */
function PostVideo({ item, source, label, preview, lazy, saver }: { item: MediaItem; source: string; label: string; preview: boolean; lazy: boolean; saver: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const near = useNearView(ref, lazy);
  return <video ref={ref} src={source} poster={near ? safeMediaUrl(item.posterUrl) || undefined : undefined} controls={!preview} muted={preview} playsInline preload={saver || !near ? "none" : "metadata"} aria-label={item.description?.trim() || label} />;
}

/**
 * One photo or video. Photos with a small rendition use responsive sources: phones
 * and feed tiles load the 720-pixel WebP, wide screens the 1600-pixel one, and Data
 * Saver always the small one until the person asks for full quality.
 */
export function PostFrame({ item, label, preview = false, lazy = false, sizes = POST_PHOTO_SIZES, fullQuality = false, onFail }: { item: MediaItem; label: string; preview?: boolean; lazy?: boolean; sizes?: string; fullQuality?: boolean; onFail?: () => void }) {
  const saver = useDataSaver() && !fullQuality;
  const source = safeMediaUrl(item.url);
  const small = safeMediaUrl(item.smallUrl);
  if (!source || item.status === "failed") return <div className="ct-media-wait">{mediaWaitCopy(item.status)}</div>;
  if (item.kind === "video") return <PostVideo item={item} source={source} label={label} preview={preview} lazy={lazy} saver={saver} />;
  const described = item.description?.trim() || label;
  const alt = item.madeWithAi ? described + " (made with AI)" : described;
  const fullWidth = Math.min(item.width ?? 1600, 1600);
  const dimensions = saver && small && item.smallWidth && item.smallHeight ? { width: item.smallWidth, height: item.smallHeight }
    : item.width && item.height ? { width: fullWidth, height: Math.round(item.height * fullWidth / item.width) } : {};
  // "Load full quality" means the full file, on a phone too.
  const responsive = !saver && !fullQuality && small;
  return <img src={saver && small ? small : source} srcSet={responsive ? `${small} ${item.smallWidth ?? 720}w, ${source} ${fullWidth}w` : undefined}
    sizes={responsive ? sizes : undefined} {...dimensions} alt={alt} loading={preview || lazy ? "lazy" : "eager"} fetchPriority={preview || lazy ? undefined : "high"} decoding="async" onError={onFail} />;
}

/**
 * v10's photo carousel (feed/PostMedia.tsx): the photo fills the frame, "1 / 3" sits top right,
 * round arrows browse, swipes work on touch, and a tap opens the full-photo viewer.
 */
export function MediaCarousel({ items, index, onIndex, authorName, title, priority = false, postHref }: {
  items: readonly MediaItem[]; index: number; onIndex: (next: number) => void; authorName: string; title: string; priority?: boolean;
  /** In a list of posts: the way from the full photo into the post (M-220). */ postHref?: string;
}) {
  const saver = useDataSaver();
  const [full, setFull] = useState("");
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const skipClick = useRef(false);
  // A photo that failed to load (EA-044, Chameleon M05): a readable note and "Try again" in its place.
  const [failed, setFailed] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
    if (!open && dialog.current?.open) dialog.current.close();
  }, [open]);
  const item = items[index] ?? items[0];
  if (!item) return null;
  const label = visualItemLabel(item.kind, index) + " shared by " + authorName + (title ? ". " + title : "");
  function move(step: number) { onIndex(slideIndex(index, step, items.length)); }
  const swipes = {
    onTouchStart(event: TouchEvent) {
      const point = event.touches.length === 1 ? event.touches[0] : undefined;
      skipClick.current = false;
      touch.current = point ? { x: point.clientX, y: point.clientY } : null;
    },
    onTouchEnd(event: TouchEvent) {
      const start = touch.current;
      const point = event.changedTouches[0];
      touch.current = null;
      if (!start || !point || items.length < 2) return;
      const step = slideGesture(point.clientX - start.x, point.clientY - start.y);
      if (step) { skipClick.current = true; move(step); }
    },
    onTouchCancel() { touch.current = null; },
  };
  const count = items.length > 1 && <span className="sf-count" aria-live="polite" aria-atomic="true"><span aria-hidden="true">{index + 1} / {items.length}</span><span className="sf-sr">{(item.kind === "video" ? "Item " : "Photo ") + (index + 1) + " of " + items.length}</span></span>;
  const paging = items.length > 1 && <div className="sf-paging" role="group" aria-label="Browse photos">
    <button type="button" aria-label="Previous photo" onClick={() => move(-1)}><Icon name="next" size={21} style={{ transform: "rotate(180deg)" }} /></button>
    <button type="button" aria-label="Next photo" onClick={() => move(1)}><Icon name="next" size={21} /></button>
  </div>;
  const frame = <PostFrame key={item.id + ":" + attempt} item={item} label={label} lazy={!priority} fullQuality={full === item.id} onFail={() => setFailed(item.id)} />;
  const aiFramed = item.madeWithAi ? <div className="ct-ai-frame">{frame}<small className="ct-ai-note" title="This photo was made with AI">Made with AI</small></div> : frame;
  const fullQuality = saver && item.kind === "image" && item.smallUrl && full !== item.id && <button type="button" className="ct-full-quality" onClick={() => setFull(item.id)}>Load full quality</button>;
  const playableVideo = item.kind === "video" && item.status !== "failed" && Boolean(safeMediaUrl(item.url));
  if (playableVideo) return <figure className="sf-movie" {...swipes}>{aiFramed}{count}{paging}</figure>;
  const source = safeMediaUrl(full === item.id || !saver ? item.url : item.smallUrl ?? item.url);
  return <div className={"sf-media " + (items.length > 1 ? "sf-carousel" : "sf-single")} role="group" aria-roledescription={items.length > 1 ? "carousel" : undefined} aria-label={items.length > 1 ? "Post photos" : "Post photo"}
    onKeyDown={event => { if (!open && items.length > 1 && (event.key === "ArrowRight" || event.key === "ArrowLeft")) { event.preventDefault(); move(event.key === "ArrowRight" ? 1 : -1); } }}>
    <div className="sf-media-panels" data-frame={index} {...swipes}>
      {failed === item.id ? <div className="sf-photo-main sf-photo-failed" role="status">
        <p>This photo didn’t load. Your connection may be slow, or the photo may have moved.</p>
        <button type="button" className="ct-button ct-button-soft" onClick={() => { setFailed(""); setAttempt(n => n + 1); }}>Try again</button>
      </div>
      : <button type="button" className="sf-photo-main" aria-label={"View full photo of " + title} onClick={event => { if (skipClick.current && event.detail !== 0) { skipClick.current = false; return; } setOpen(true); }}>{aiFramed}</button>}
      {paging}
    </div>
    {count}
    {fullQuality}
    <dialog ref={dialog} className="sf-lightbox" aria-label={"Photos from " + authorName} onClose={() => setOpen(false)}
      onKeyDown={event => { if (event.key === "ArrowRight") move(1); if (event.key === "ArrowLeft") move(-1); }}
      onClick={event => { if (event.target === dialog.current) setOpen(false); }}>
      {open && <>
        <div className="sf-lightbox-head">
          <span aria-live="polite"><strong>{authorName}</strong>{title ? " · " + title : ""}{items.length > 1 ? " · " + (index + 1) + "/" + items.length : ""}</span>
          {postHref && <Link className="sf-lightbox-post" href={postHref}>View post</Link>}
          <button type="button" aria-label="Close photo viewer" onClick={() => setOpen(false)}><Icon name="x" /></button>
        </div>
        {source ? <img className="sf-full-photo" {...swipes} src={source} alt={(item.description?.trim() || label) + (item.madeWithAi ? " (made with AI)" : "")} /> : <div className="ct-media-wait">{mediaWaitCopy(item.status)}</div>}
        {items.length > 1 && <div className="sf-lightbox-buttons"><button type="button" onClick={() => move(-1)}>Previous</button><button type="button" onClick={() => move(1)}>Next</button></div>}
      </>}
    </dialog>
  </div>;
}

/** The post page's photos. The chosen photo stays in the address (?photo=2) so a shared link opens it. */
export function PostMedia({ items, authorName, caption, index, onIndex }: {
  items: readonly MediaItem[]; authorName: string; caption?: string; index: number; onIndex: (next: number) => void;
}) {
  const visual = visualMedia(items);
  if (!visual.length) return null;
  function choose(next: number) {
    onIndex(next);
    const url = new URL(location.href);
    url.searchParams.delete("angle");
    if (next > 0) url.searchParams.set("photo", String(next + 1)); else url.searchParams.delete("photo");
    history.replaceState(history.state, "", url.pathname + url.search + location.hash);
  }
  return <div className="ct-detail-media">
    <MediaCarousel items={visual} index={Math.min(index, visual.length - 1)} onIndex={choose} authorName={authorName} title={(caption ?? "").split(/\n/u)[0].trim()} priority />
  </div>;
}
