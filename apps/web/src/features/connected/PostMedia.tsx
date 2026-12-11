import Link from "next/link";
import type { MediaItem } from "./contracts";
import { mediaWaitCopy, postPhotoPath, selectedVisualIndex, visualItemLabel, visualMedia } from "./media-selection";
import { safeMediaUrl } from "./mode";

export function PostFrame({ item, label, preview = false, lazy = false }: { item: MediaItem; label: string; preview?: boolean; lazy?: boolean }) {
  const source = safeMediaUrl(item.url);
  if (!source || item.status === "failed") return <div className="ct-media-wait">{mediaWaitCopy(item.status)}</div>;
  if (item.kind === "video") return <video src={source} controls={!preview} muted={preview} playsInline preload="metadata" aria-label={label} />;
  return <img src={source} alt={item.madeWithAi ? label + " (made with AI)" : label} loading={preview || lazy ? "lazy" : "eager"} />;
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
