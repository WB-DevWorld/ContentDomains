"use client";
import { useEffect, useRef, useState } from "react";
import Icon from "@/components/Icon";
import { api, ApiError, errorText } from "./api";
import type { MediaItem } from "./contracts";
import { useFocusReturn } from "./focus-return";
import { PlanHint } from "./plan-hint";
import { signInPart, useSession } from "./session";
import "./studio-polish.css";

export const mediaNoun = (item: Pick<MediaItem, "kind">) => item.kind === "audio" ? "recording" : item.kind === "video" ? "video" : "photo";

/**
 * Asks once, then deletes a file for good. When the server wants the password first, the
 * question changes in place, and Delete works once the password is entered (M-186).
 */
export function MediaDeletion({ item, onPost = false, onDeleted, onKeep }: { item: MediaItem; /** Chosen for the post being made. */ onPost?: boolean; onDeleted(): void; onKeep(): void }) {
  const { session, status, reauthenticate, reauthenticating, reauthenticationError, reauthenticationUrl } = useSession();
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  // The sign-in that was refused. After any newer one the question is asked anew: a password
  // entered for something else must never delete a file, and a deletion cannot be undone.
  const [refused, setRefused] = useState<{ signIn: string | null } | null>(null);
  const [signedInAgain, setSignedInAgain] = useState(false);
  const pressed = useRef(true);
  const panel = useRef<HTMLDivElement>(null);
  const noun = mediaNoun(item);
  const name = item.fileName || "this " + noun;
  // Focus follows only the person's own press here, not a sign-in made for another file.
  useEffect(() => {
    if (!pressed.current) return;
    pressed.current = false;
    panel.current?.focus(); panel.current?.scrollIntoView({ block: "nearest" });
  }, [Boolean(refused)]);
  async function remove() {
    if (!session || busy) return;
    setBusy(true); setIssue(""); setSignedInAgain(false);
    try {
      await api<{ deleted: boolean }>("/api/media/" + encodeURIComponent(item.id), { method: "DELETE", csrfToken: session.csrfToken, asksPasswordHere: true });
      onDeleted();
    } catch (error) {
      // Gone already, for example deleted in another tab.
      if (error instanceof ApiError && error.status === 404) { onDeleted(); return; }
      if (error instanceof ApiError && error.code === "reauth_required") { pressed.current = true; setRefused({ signIn: signInPart(session.csrfToken) }); }
      else setIssue(errorText(error));
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!refused || status !== "authenticated" || !session || signInPart(session.csrfToken) === refused.signIn) return;
    setRefused(null); setSignedInAgain(true);
  }, [refused, status, session]);
  return <div className="mr-question" role="group" aria-label={"Delete " + name} ref={panel} tabIndex={-1}>
    {refused ? <>
      <p><strong>Confirm it’s you to delete {name}.</strong> Use your AccessLobby password or passkey, then press Delete once more. Matlao asks this before it deletes older files.</p>
      <div className="ct-actions">
        <button className="ct-button" type="button" onClick={() => { pressed.current = true; reauthenticate({ password: true }); }}>{reauthenticating ? "Open the sign-in window" : "Confirm it’s you"}</button>
        <button className="ct-button ct-button-soft" type="button" onClick={onKeep}>Keep</button>
      </div>
      {reauthenticating && <p role="status">Finish in the other window, then return here. <a className="ct-text-link" href={reauthenticationUrl} target="_blank" rel="noopener noreferrer">Open it in a new tab instead</a></p>}
      {reauthenticationError && <p className="ct-error-text" role="alert">{reauthenticationError}</p>}
    </> : <>
      <p>{signedInAgain && "You’re signed in again. "}<strong>Delete {name}?</strong> {onPost ? "It comes off this post and out of your library." : "It leaves your library, and your unfinished post if it is on it."}{item.usedElsewhere && " It also disappears from your profile, product or service."} This cannot be undone.</p>
      <div className="ct-actions">
        <button className="ct-button" type="button" disabled={busy} onClick={() => void remove()}>{busy ? "Deleting…" : "Delete"}</button>
        <button className="ct-button ct-button-soft" type="button" disabled={busy} onClick={onKeep}>Keep</button>
      </div>
    </>}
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
