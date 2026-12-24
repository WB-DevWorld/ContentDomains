"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api, errorText } from "./api";
import { keyQuery, postPath, profilePath, signInPath } from "./mode";
import { useSession } from "./session";
import { viewerScope } from "./social-scope";
import { useViewerKey } from "./use-viewer-key";
import "./pending-action.css";
import { productPath } from "./shop-helpers";
import { savePath } from "./shop-saves";
import { aboutProduct, clearPending, pendingLinkKey, readPending, rememberPending, type PendingAction, type PendingKind } from "./pending-store";

// A visitor's action that needs an account (M-136 EA-043, Chameleon ACT-09). Before sign-in
// the page remembers which post or person and what they meant to do, in this tab only. After
// sign-in they come back to the same page and post, and are asked once: "Save this post?".
// Nothing is replayed silently: they confirm, or say not now.
/** Sends a visitor to sign in and back to this page, remembering what they meant to do. */
export function signInFor(action: Omit<PendingAction, "at" | "path">, returnTo?: string) {
  const here = returnTo ?? location.pathname + location.search;
  const anchor = action.kind === "follow" || aboutProduct(action.kind) ? "" : "#post-" + action.id;
  rememberPending(action, here);
  location.assign(signInPath(here.split("#")[0] + anchor));
}

const QUESTION: Record<PendingKind, string> = { save: "Save this post?", like: "Like this post?", follow: "Follow this person?", product: "Save this product?", restock: "Tell you when this is back in stock?" };
const DONE: Record<PendingKind, string> = { save: "Saved. You’ll find it in Saved.", like: "Liked.", follow: "You’re following them now.", product: "Saved. You’ll find it in the shop, under Saved.", restock: "Saved. We’ll tell you in Matlao when it’s back." };
const VERB: Record<PendingKind, string> = { save: "Save", like: "Like", follow: "Follow", product: "Save", restock: "Tell me" };

/** Shown once after sign-in when a visitor's action is waiting. Lives in the app shell. */
export function PendingActionPrompt() {
  return <Prompt key={useViewerKey()} />;
}
function Prompt() {
  const { session, status } = useSession();
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");
  const [issue, setIssue] = useState("");
  const heading = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (status !== "authenticated") return;
    const found = readPending();
    if (!found) return;
    setPending(found);
    // Bring the post back into view when it is on this page.
    if (found.kind !== "follow" && !aboutProduct(found.kind)) requestAnimationFrame(() => document.getElementById("post-" + found.id)?.scrollIntoView({ block: "center" }));
  }, [status]);
  useEffect(() => { if (pending) heading.current?.focus({ preventScroll: true }); }, [pending]);
  if (!pending || !session) return null;
  const close = () => { clearPending(); setPending(null); setDone(""); setIssue(""); };
  async function accept() {
    if (!session || !pending || busy) return;
    setBusy(true); setIssue("");
    const scope = viewerScope(session);
    try {
      if (aboutProduct(pending.kind)) {
        await api(savePath(pending.id), { method: "PUT", csrfToken: session.csrfToken, body: pending.kind === "restock" ? { notifyStock: true } : {} });
        window.dispatchEvent(new Event("matlao:shop-saves"));
      } else if (pending.kind === "follow") {
        const result = await api<{ following: boolean; followerCount: number }>("/api/accounts/" + encodeURIComponent(pending.id) + "/follow", { method: "POST", csrfToken: session.csrfToken });
        window.dispatchEvent(new CustomEvent("matlao:follow", { detail: { scope, accountId: pending.id, following: result.following, followerCount: result.followerCount } }));
      } else if (pending.kind === "like") {
        const result = await api<{ liked: boolean; likeCount: number }>("/api/posts/" + encodeURIComponent(pending.id) + "/like" + keyQuery(pendingLinkKey(pending)), { method: "POST", csrfToken: session.csrfToken });
        window.dispatchEvent(new CustomEvent("matlao:like", { detail: { scope, postId: pending.id, liked: result.liked, likeCount: result.likeCount } }));
      } else {
        const result = await api<{ saved: boolean }>("/api/posts/" + encodeURIComponent(pending.id) + "/save", { method: "POST", csrfToken: session.csrfToken });
        window.dispatchEvent(new CustomEvent("matlao:save", { detail: { scope, postId: pending.id, saved: result.saved } }));
      }
      clearPending();
      setDone(DONE[pending.kind]);
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  const open = aboutProduct(pending.kind) ? productPath(pending.id) : pending.kind === "follow" ? profilePath(pending.id) : postPath(pending.id, pendingLinkKey(pending));
  return <aside className="pa-prompt" aria-label="Finish what you started">
    {done ? <>
      <p role="status" ref={heading} tabIndex={-1}>{done}</p>
      <div className="pa-actions"><button type="button" className="ct-button ct-button-soft" onClick={close}>Close</button></div>
    </> : <>
      <p ref={heading} tabIndex={-1}><strong>{QUESTION[pending.kind]}</strong> <span className="pa-label">{pending.label}</span></p>
      {issue && <p className="pa-issue" role="alert">{issue}</p>}
      <div className="pa-actions">
        <button type="button" className="ct-button" disabled={busy} onClick={() => void accept()}>{busy ? "Saving…" : VERB[pending.kind]}</button>
        <button type="button" className="ct-button ct-button-soft" disabled={busy} onClick={close}>Not now</button>
        <Link className="ct-text-link" href={open}>{pending.kind === "follow" ? "Open profile" : aboutProduct(pending.kind) ? "Open the product" : "Open the post"}</Link>
      </div>
    </>}
  </aside>;
}
