"use client";
import { useState } from "react";
import { api, errorText } from "./api";
import { collectionPath, postPath } from "./mode";
import { useResource } from "./resource";
import { useSession } from "./session";
import { Problem } from "./Shell";

// Who can see a collection, a post or a library file (M-037). Each has its own setting,
// public by default; a collection's setting does not hide the posts in it. The server checks the plan on every change.
export type Visibility = "public" | "private" | "person" | "link";
export type Privacy = { visibility: Visibility; sharedWith?: { id: string | null; displayName: string | null }; linkKey?: string };
const OPTIONS: { value: Visibility; label: string; plan: string; note: string }[] = [
  { value: "public", label: "Everyone", plan: "Free", note: "Anyone can find and open it." },
  { value: "private", label: "Only me", plan: "Basic", note: "Only you can open it." },
  { value: "person", label: "One person", plan: "Plus", note: "You and one account you choose." },
  { value: "link", label: "Anyone with the link", plan: "Pro", note: "Anyone who has the link, signed in or not. It is not listed anywhere." },
];
const PLANS = ["Free", "Basic", "Plus", "Pro", "Max", "Ultra"];
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
export const VISIBILITY_LABEL: Record<Exclude<Visibility, "public">, string> = { private: "Only you can see this", person: "Shared with one person", link: "Shared by link" };

export function CollectionPrivacy({ collectionId, onChanged }: { collectionId: string; onChanged(): void }) {
  const { session } = useSession();
  const owned = useResource<{ items: ({ id: string } & Privacy)[] }>("/api/collections", session?.account.id ?? "guest");
  const current = owned.data?.items.find(item => item.id === collectionId);
  if (!current) return null;
  return <PrivacyControl noun="collection" endpoint={"/api/collections/" + encodeURIComponent(collectionId) + "/visibility"} current={current}
    linkFor={key => collectionPath(collectionId) + "&key=" + encodeURIComponent(key)} onChanged={() => { owned.reload(); onChanged(); }} />;
}

export function PostPrivacy({ postId, current, onChanged }: { postId: string; current: Privacy; onChanged(): void }) {
  return <PrivacyControl noun="post" endpoint={"/api/posts/" + encodeURIComponent(postId) + "/visibility"} current={current}
    linkFor={key => postPath(postId) + "&key=" + encodeURIComponent(key)} onChanged={onChanged} />;
}

// A library item's own setting. Its link opens the file itself; inside a post a link-only
// item shows only to its owner, because the post's link is a different link.
export function MediaPrivacy({ mediaId, current, onChanged }: { mediaId: string; current: Privacy; onChanged(): void }) {
  return <PrivacyControl noun="file" endpoint={"/api/media/" + encodeURIComponent(mediaId) + "/visibility"} current={current}
    linkFor={key => "/api/media/" + encodeURIComponent(mediaId) + "/content?mediaKey=" + encodeURIComponent(key)} onChanged={onChanged} />;
}

function PrivacyControl({ noun, endpoint, current, linkFor, onChanged }: { noun: string; endpoint: string; current: Privacy; linkFor(key: string): string; onChanged(): void }) {
  const { session } = useSession();
  const [choice, setChoice] = useState<Visibility | null>(null);
  const [person, setPerson] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [receipt, setReceipt] = useState("");
  if (!session) return null;
  const plan = PLANS.indexOf(session.account.plan ?? "Free");
  const selected = choice ?? current.visibility;
  async function save(newLink = false) {
    if (!session || busy) return;
    const sharedWithAccountId = selected === "person" ? (person.match(UUID)?.[0] ?? current.sharedWith?.id ?? undefined) : undefined;
    if (selected === "person" && !sharedWithAccountId) { setIssue("Paste the profile link of the person you want to share with."); return; }
    setBusy(true); setIssue(""); setReceipt("");
    try {
      await api(endpoint, { method: "PATCH", csrfToken: session.csrfToken, body: { visibility: selected, ...(sharedWithAccountId ? { sharedWithAccountId } : {}), ...(newLink ? { newLink: true } : {}) } });
      setReceipt(newLink ? "Made a new link. The old one no longer works." : "Saved."); setChoice(null); setPerson(""); onChanged();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  const link = current.visibility === "link" && current.linkKey && typeof window !== "undefined" ? window.location.origin + linkFor(current.linkKey) : "";
  return <details className="ct-context"><summary>Who can see this {noun} · {OPTIONS.find(option => option.value === current.visibility)?.label}</summary>
    <fieldset className="ct-form-fields" disabled={busy}>
      {OPTIONS.map(option => { const allowed = plan >= PLANS.indexOf(option.plan); return <label key={option.value} className="ct-check"><input type="radio" name={"visibility-" + endpoint} checked={selected === option.value} disabled={!allowed} onChange={() => setChoice(option.value)} />
        <span><strong>{option.label}</strong><small> · {option.note}{!allowed ? ` ${option.plan} and above.` : ""}</small></span></label>; })}
      {selected === "person" && <label className="ct-field">Their profile link{current.sharedWith?.displayName ? <small> · now shared with {current.sharedWith.displayName}</small> : null}<input value={person} placeholder="Paste the link to their Matlao profile" onChange={event => setPerson(event.target.value)} /></label>}
      {link && <p className="ct-field-note">Link: <a className="ct-text-link" href={link}>{link}</a></p>}
      {noun === "collection" && selected !== "public" && <p className="ct-field-note">Each post keeps its own setting. Posts that are public still show in the feed and search.</p>}
      {issue && <Problem message={issue} />}
      {receipt && <p className="ct-success-text" role="status">{receipt}</p>}
      <div className="ct-actions"><button className="ct-button ct-button-soft" type="button" onClick={() => void save()}>{busy ? "Saving…" : "Save"}</button>
        {current.visibility === "link" && <button className="ct-text-button" type="button" onClick={() => void save(true)}>Make a new link</button>}</div>
    </fieldset></details>;
}

// The owner deletes an empty collection (M-042). Posts must be moved or deleted first;
// the server checks again and explains what is left.
export function CollectionRemoval({ collectionId, postCount }: { collectionId: string; postCount: number }) {
  const { session } = useSession();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  if (!session) return null;
  async function remove() {
    if (!session) return;
    setBusy(true); setIssue("");
    try { await api("/api/collections/" + encodeURIComponent(collectionId), { method: "DELETE", csrfToken: session.csrfToken }); location.assign("/me/"); }
    catch (error) { setIssue(errorText(error)); setBusy(false); }
  }
  return <div className="ct-media-removal">
    {!confirming ? <button className="ct-text-button" type="button" onClick={() => setConfirming(true)}>Delete collection</button>
      : <div role="alert">{postCount > 0
        ? <p>This collection still has posts. Move them to another collection or delete them first; deleting a collection never deletes posts.</p>
        : <p>Delete this collection? It leaves your profile and its link stops working. Its name becomes free to use again. This cannot be undone.</p>}
        <div className="ct-actions">{postCount === 0 && <button className="ct-button" type="button" disabled={busy} onClick={() => void remove()}>{busy ? "Deleting…" : "Delete"}</button>}<button className="ct-button ct-button-soft" type="button" disabled={busy} onClick={() => setConfirming(false)}>Keep</button></div></div>}
    {issue && <p className="ct-error-text" role="alert">{issue}</p>}
  </div>;
}

