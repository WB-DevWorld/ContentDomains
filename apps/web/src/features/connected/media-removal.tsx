"use client";
import { useEffect, useRef, useState } from "react";
import Icon from "@/components/Icon";
import { api, ApiError, errorText } from "./api";
import type { MediaItem } from "./contracts";
import { useFocusReturn } from "./focus-return";
import { PlanHint } from "./plan-hint";
import { useSession } from "./session";
import "./studio-polish.css";

export const mediaNoun = (item: Pick<MediaItem, "kind">) => item.kind === "audio" ? "recording" : item.kind === "video" ? "video" : "photo";

/** Asks once, then deletes a file for good. Whether it is really them is asked in one place (M-219). */
export function MediaDeletion({ item, onPost = false, onDeleted, onKeep }: { item: MediaItem; /** Chosen for the post being made. */ onPost?: boolean; onDeleted(): void; onKeep(): void }) {
  const { session } = useSession();
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const panel = useRef<HTMLDivElement>(null);
  const name = item.fileName || "this " + mediaNoun(item);
  useEffect(() => { panel.current?.focus(); panel.current?.scrollIntoView({ block: "nearest" }); }, []);
  async function remove() {
    if (!session || busy) return;
    setBusy(true); setIssue("");
    try {
      await api<{ deleted: boolean }>("/api/media/" + encodeURIComponent(item.id), { method: "DELETE", csrfToken: session.csrfToken });
      onDeleted();
    } catch (error) {
      // Gone already, for example deleted in another tab.
      if (error instanceof ApiError && error.status === 404) { onDeleted(); return; }
      setIssue(errorText(error));
      setBusy(false);
    }
  }
  return <div className="mr-question" role="group" aria-label={"Delete " + name} ref={panel} tabIndex={-1}>
    <p><strong>Delete {name}?</strong> {onPost ? "It comes off this post and out of your library." : "It leaves your library, and your unfinished post if it is on it."}{item.usedElsewhere && " It also disappears from your profile, product or service."} This cannot be undone.</p>
    <div className="ct-actions">
      <button className="ct-button" type="button" disabled={busy} onClick={() => void remove()}>{busy ? "Deleting…" : "Delete"}</button>
      <button className="ct-button ct-button-soft" type="button" disabled={busy} onClick={onKeep}>Keep</button>
    </div>
    {issue && <p className="ct-error-text" role="alert">{issue}<PlanHint message={issue} /></p>}
  </div>;
}

/**
 * The library's delete button (M-015, M-042). A narration is listened to and deleted there, never
 * downloaded or reused. A file on a post stays until that post is deleted.
 */
export function MediaRemoval({ item, onDeleted }: { item: MediaItem; onDeleted(): void }) {
  const [asking, setAsking] = useState(false);
  const { trigger, close } = useFocusReturn(setAsking);
  const noun = mediaNoun(item);
  if (item.usedAsNarration || item.usedOnPost) return <p className="ct-field-note">On a post. Delete that post first to delete this {noun}.</p>;
  if (item.status === "pending") return null;
  return asking ? <MediaDeletion item={item} onDeleted={onDeleted} onKeep={close} />
    : <button ref={trigger} className="ct-button ct-button-soft mr-open" type="button" aria-label={"Delete " + (item.fileName || "your " + noun)} onClick={() => setAsking(true)}><Icon name="trash" size={18} />Delete</button>;
}
