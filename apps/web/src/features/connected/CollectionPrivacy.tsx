"use client";
import { useEffect, useId, useState } from "react";
import { api, errorText } from "./api";
import { collectionPath, postPath } from "./mode";
import { useResource } from "./resource";
import { useSession } from "./session";
import { Problem } from "./Shell";
import { PlanHint } from "./plan-hint";
import type { Visibility } from "./visibility";

// Who can see a collection, a post or a library file (M-037, share lists). Each has its own
// setting, public by default. A collection's setting reaches its posts and their files only
// when the owner chooses "everything inside"; the server checks the plan on every change.
export type SharedPerson = { id: string; displayName: string; handle?: string | null };
export type Privacy = { visibility: Visibility; sharedWith?: SharedPerson[] | { id: string | null; displayName: string | null }; linkKey?: string; follows?: "collection" | "post" };
const OPTIONS: { value: Visibility; label: string; plan: string; note: string }[] = [
  { value: "public", label: "Everyone", plan: "Free", note: "Anyone can find and open it." },
  { value: "private", label: "Only me", plan: "Basic", note: "Only you can open it." },
  { value: "person", label: "Chosen people", plan: "Plus", note: "You and the people you add, up to 100." },
  { value: "link", label: "Anyone with the link", plan: "Pro", note: "Anyone who has the link, signed in or not. It is not listed anywhere." },
];
const PLANS = ["Free", "Basic", "Plus", "Pro", "Max", "Ultra"];

/** Older answers carried one person as an object; newer ones carry a list. */
export function sharedList(value: Privacy["sharedWith"]): SharedPerson[] {
  if (!value) return [];
  if (Array.isArray(value)) return value;
  return value.id ? [{ id: value.id, displayName: value.displayName ?? "One account" }] : [];
}

type CollectionImpact = { posts: number; postsFollowing: number; postsWithOtherSettings: number; files: number; filesWithOwnSettings: number };
type PostImpact = { followsCollection: boolean; collection: { name: string; visibility: Visibility }; files: number; filesFollowing: number; filesWithOtherSettings: number };

export function CollectionPrivacy({ collectionId, onChanged }: { collectionId: string; onChanged(): void }) {
  const { session } = useSession();
  const owned = useResource<{ items: ({ id: string } & Privacy)[] }>("/api/collections", session?.account.id ?? "guest");
  const current = owned.data?.items.find(item => item.id === collectionId);
  if (!current) return null;
  return <PrivacyControl noun="collection" endpoint={"/api/collections/" + encodeURIComponent(collectionId) + "/visibility"} current={current}
    impactPath={"/api/collections/" + encodeURIComponent(collectionId) + "/privacy-impact"}
    linkFor={key => collectionPath(collectionId) + "&key=" + encodeURIComponent(key)} onChanged={() => { owned.reload(); onChanged(); }} />;
}

export function PostPrivacy({ postId, current, onChanged }: { postId: string; current: Privacy; onChanged(): void }) {
  return <PrivacyControl noun="post" endpoint={"/api/posts/" + encodeURIComponent(postId) + "/visibility"} current={current}
    impactPath={"/api/posts/" + encodeURIComponent(postId) + "/privacy-impact"}
    linkFor={key => postPath(postId) + "&key=" + encodeURIComponent(key)} onChanged={onChanged} />;
}

// A library item's own setting. Its link opens the file itself; inside a post a link-only
// item shows only to its owner, because the post's link is a different link.
export function MediaPrivacy({ mediaId, current, profilePicture, onChanged }: { mediaId: string; current: Privacy; profilePicture?: boolean; onChanged(): void }) {
  return <PrivacyControl noun="file" profilePicture={profilePicture} endpoint={"/api/media/" + encodeURIComponent(mediaId) + "/visibility"} current={current}
    linkFor={key => "/api/media/" + encodeURIComponent(mediaId) + "/content?mediaKey=" + encodeURIComponent(key)} onChanged={onChanged} />;
}

/** Find people by name or username and keep a list of up to 100. */
function PeoplePicker({ people, onChange }: { people: SharedPerson[]; onChange(next: SharedPerson[]): void }) {
  const { session } = useSession();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SharedPerson[]>([]);
  const [issue, setIssue] = useState("");
  const listId = useId();
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2 || !session) { setResults([]); return; }
    const request = new AbortController();
    const timer = setTimeout(() => {
      api<{ items: SharedPerson[] }>("/api/people/share-search?q=" + encodeURIComponent(q), { signal: request.signal })
        .then(found => { setResults(found.items); setIssue(""); })
        .catch(error => { if (!request.signal.aborted) setIssue(errorText(error)); });
    }, 250);
    return () => { clearTimeout(timer); request.abort(); };
  }, [query, session]);
  const chosen = new Set(people.map(person => person.id));
  return <div className="ct-share-people">
    <label className="ct-field">Add people<input type="search" value={query} placeholder="Name or @username" aria-controls={listId} onChange={event => setQuery(event.target.value)} /></label>
    {query.trim().length >= 2 && <ul id={listId} className="ct-share-results" aria-label="People found">
      {results.filter(person => !chosen.has(person.id)).map(person => <li key={person.id}><button type="button" className="ct-text-button" disabled={people.length >= 100} onClick={() => { onChange([...people, person]); setQuery(""); }}>Add {person.displayName}{person.handle ? " · @" + person.handle : ""}</button></li>)}
      {!results.length && !issue && <li className="ct-field-note">No one found yet. Try another name.</li>}
    </ul>}
    {issue && <p className="ct-error-text" role="alert">{issue}<PlanHint message={issue} /></p>}
    {people.length ? <ul className="ct-share-chips" aria-label="Shared with">
      {people.map(person => <li key={person.id}><span>{person.displayName}{person.handle ? " · @" + person.handle : ""}</span><button type="button" aria-label={"Remove " + person.displayName} onClick={() => onChange(people.filter(other => other.id !== person.id))}>Remove</button></li>)}
    </ul> : <p className="ct-field-note">No one added yet.</p>}
    <p className="ct-field-note" role="status">{people.length} of 100 people.</p>
  </div>;
}

function plural(count: number, one: string, many: string) { return count + " " + (count === 1 ? one : many); }

function PrivacyControl({ noun, profilePicture = false, endpoint, current, impactPath, linkFor, onChanged }: { noun: "collection" | "post" | "file"; profilePicture?: boolean; endpoint: string; current: Privacy; impactPath?: string; linkFor(key: string): string; onChanged(): void }) {
  const { session } = useSession();
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<Visibility | null>(null);
  const [people, setPeople] = useState<SharedPerson[] | null>(null);
  const [applyTo, setApplyTo] = useState<"everything" | "each">("everything");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [receipt, setReceipt] = useState("");
  const impact = useResource<CollectionImpact & PostImpact>(open && impactPath ? impactPath : null, session?.account.id ?? "guest");
  if (!session) return null;
  const plan = PLANS.indexOf(session.account.plan ?? "Free");
  const selected = choice ?? current.visibility;
  const list = people ?? sharedList(current.sharedWith);
  const inside = noun === "collection" ? (impact.data?.posts ?? 0) : noun === "post" ? (impact.data?.files ?? 0) : 0;
  async function save(newLink = false) {
    if (!session || busy) return;
    if (selected === "person" && !list.length) { setIssue("Add at least one person to share with."); return; }
    // The "apply to everything inside" choice must be shown before saving (M-076).
    if (impactPath && !impact.data) { setIssue(impact.error || "Still checking what is inside. Try again in a moment."); if (impact.error) impact.reload(); return; }
    setBusy(true); setIssue(""); setReceipt("");
    try {
      await api(endpoint, { method: "PATCH", csrfToken: session.csrfToken, body: {
        visibility: selected,
        ...(selected === "person" ? { sharedWithAccountIds: list.map(person => person.id) } : {}),
        ...(inside > 0 ? { applyTo } : {}),
        ...(newLink ? { newLink: true } : {}),
      } });
      setReceipt(newLink ? "Made a new link. The old one no longer works." : "Saved. " + (inside > 0 && applyTo === "everything" ? (noun === "collection" ? "Every post in this collection and its files now follow this setting." : "Every file in this post now follows this setting.") : ""));
      setChoice(null); setPeople(null); onChanged(); impact.reload();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  const link = current.visibility === "link" && current.linkKey && typeof window !== "undefined" ? window.location.origin + linkFor(current.linkKey) : "";
  const label = OPTIONS.find(option => option.value === current.visibility)?.label;
  return <details className="ct-context" onToggle={event => setOpen((event.target as HTMLDetailsElement).open)}><summary>Who can see this {noun} · {label}{current.follows ? " · follows its " + current.follows : ""}</summary>
    <fieldset className="ct-form-fields" disabled={busy}>
      <legend className="ct-field-note">Now: {label}{current.visibility === "person" ? " (" + plural(sharedList(current.sharedWith).length, "person", "people") + ")" : ""}. You can change this at any time.</legend>
      {current.follows === "collection" && noun === "post" && <p className="ct-field-note">This post follows its collection{impact.data?.collection ? " “" + impact.data.collection.name + "”" : ""}. Saving a setting here gives it its own setting instead.</p>}
      {current.follows === "post" && noun === "file" && <p className="ct-field-note">This file follows the post it is in. Saving a setting here gives it its own setting instead.</p>}
      {OPTIONS.map(option => { const allowed = plan >= PLANS.indexOf(option.plan); return <label key={option.value} className="ct-check"><input type="radio" name={"visibility-" + endpoint} checked={selected === option.value} disabled={!allowed} onChange={() => setChoice(option.value)} />
        <span><strong>{option.label}</strong><small> · {option.note}{!allowed ? ` ${option.plan} and above.` : ""}</small></span></label>; })}
      {selected === "person" && <PeoplePicker people={list} onChange={setPeople} />}
      {link && <p className="ct-field-note">Link: <a className="ct-text-link" href={link}>{link}</a></p>}
      {inside > 0 && <fieldset className="ct-form-fields ct-apply-to">
        <legend><strong>{noun === "collection" ? "Posts in this collection" : "Files in this post"}</strong></legend>
        <p className="ct-field-note">{noun === "collection"
          ? plural(impact.data!.posts, "post", "posts") + " and " + plural(impact.data!.files, "file", "files") + ". " + (impact.data!.postsWithOtherSettings ? plural(impact.data!.postsWithOtherSettings, "post has", "posts have") + " a different setting now." : "")
          : plural(impact.data!.files, "file", "files") + ". " + (impact.data!.filesWithOtherSettings ? plural(impact.data!.filesWithOtherSettings, "file has", "files have") + " a different setting now." : "")}</p>
        <label className="ct-check"><input type="radio" name={"apply-" + endpoint} checked={applyTo === "everything"} onChange={() => setApplyTo("everything")} /><span><strong>Apply to everything inside</strong><small> · they follow this setting, now and when it changes.</small></span></label>
        <label className="ct-check"><input type="radio" name={"apply-" + endpoint} checked={applyTo === "each"} onChange={() => setApplyTo("each")} /><span><strong>Let each keep its own setting</strong><small> · only this {noun} changes.</small></span></label>
      </fieldset>}
      {profilePicture && selected !== "public" && <p className="ct-info" role="alert">This is your profile picture. With this setting, other people see your initials instead.</p>}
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
    {issue && <p className="ct-error-text" role="alert">{issue}<PlanHint message={issue} /></p>}
  </div>;
}

