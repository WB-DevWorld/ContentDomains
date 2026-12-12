"use client";
import Link from "next/link";
import type { MediaItem } from "./contracts";
import { mediaWaitCopy, postPhotoPath, selectedVisualIndex, visualItemLabel, visualMedia } from "./media-selection";
import { safeMediaUrl } from "./mode";
import { useDataSaver } from "./data-saver";

/**
 * One photo or video. Photos with a small rendition use responsive sources: phones
 * and feed tiles load the 720-pixel WebP, wide screens the 1600-pixel one, and Data
 * Saver always the small one. The full-size rendition is the fallback.
 */
export function PostFrame({ item, label, preview = false, lazy = false, sizes = "(max-width: 760px) 100vw, 680px" }: { item: MediaItem; label: string; preview?: boolean; lazy?: boolean; sizes?: string }) {
  const saver = useDataSaver();
  const source = safeMediaUrl(item.url);
  const small = safeMediaUrl(item.smallUrl);
  if (!source || item.status === "failed") return <div className="ct-media-wait">{mediaWaitCopy(item.status)}</div>;
  if (item.kind === "video") return <video src={source} controls={!preview} muted={preview} playsInline preload={saver ? "none" : "metadata"} aria-label={label} />;
  const alt = item.madeWithAi ? label + " (made with AI)" : label;
  const fullWidth = Math.min(item.width ?? 1600, 1600);
  const dimensions = saver && small && item.smallWidth && item.smallHeight ? { width: item.smallWidth, height: item.smallHeight }
    : item.width && item.height ? { width: fullWidth, height: Math.round(item.height * fullWidth / item.width) } : {};
  return <img src={saver && small ? small : source} srcSet={!saver && small ? `${small} ${item.smallWidth ?? 720}w, ${source} ${fullWidth}w` : undefined}
    sizes={!saver && small ? sizes : undefined} {...dimensions} alt={alt} loading={preview || lazy ? "lazy" : "eager"} decoding="async" />;
}

export function PostMedia({ postId, items, authorName, caption, query }: {
  postId: string; items: readonly MediaItem[]; authorName: string; caption?: string; query: string;
}) {
  const visual = visualMedia(items);
  if (!visual.length) return null;
  const selected = selectedVisualIndex(query, visual.length);
  const item = visual[selected] ?? visual[0]!;
  const label = visualItemLabel(item.kind, selected) + " shared by " + authorName + (caption ? ". " + caption : "");
  return <div className="ct-detail-media">
    {item.madeWithAi ? <div className="ct-ai-frame"><PostFrame item={item} label={label} /><small className="ct-ai-note" title="This photo was made with AI">Made with AI</small></div> : <PostFrame item={item} label={label} />}
    {visual.length > 1 && <nav className="ct-photo-controls" aria-label="Photos and videos in this post">{visual.map((entry, index) => <Link key={entry.id} href={postPhotoPath(postId, index)} aria-current={index === selected ? "true" : undefined}>{visualItemLabel(entry.kind, index)}</Link>)}</nav>}
  </div>;
}
