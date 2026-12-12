"use client";
import { useState } from "react";
import { api, errorText } from "./api";
import { collectionPath } from "./mode";
import { useResource } from "./resource";
import { useSession } from "./session";
import { Problem } from "./Shell";

// Who can see a collection (M-036). The server checks the plan again on every change.
type Visibility = "public" | "private" | "person" | "link";
type Owned = { id: string; name: string; visibility: Visibility; sharedWith?: { id: string; displayName: string | null }; linkKey?: string };
const OPTIONS: { value: Visibility; label: string; plan: string; note: string }[] = [
  { value: "public", label: "Everyone", plan: "Free", note: "Anyone can find and open it." },
  { value: "private", label: "Only me", plan: "Basic", note: "Only you can open it." },
  { value: "person", label: "One person", plan: "Plus", note: "You and one account you choose." },
  { value: "link", label: "Anyone with the link", plan: "Pro", note: "Anyone who has the link, signed in or not. It is not listed anywhere." },
];
const PLANS = ["Free", "Basic", "Plus", "Pro", "Max", "Ultra"];
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

export function CollectionPrivacy({ collectionId, onChanged }: { collectionId: string; onChanged(): void }) {
  const { session } = useSession();
  const owned = useResource<{ items: Owned[] }>("/api/collections", session?.account.id ?? "guest");
  const current = owned.data?.items.find(item => item.id === collectionId);
  const [choice, setChoice] = useState<Visibility | null>(null);
  const [person, setPerson] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [receipt, setReceipt] = useState("");
  if (!session || !current) return null;
  const plan = PLANS.indexOf(session.account.plan ?? "Free");
  const selected = choice ?? current.visibility;
  async function save(newLink = false) {
    if (!session || busy) return;
    const sharedWithAccountId = selected === "person" ? (person.match(UUID)?.[0] ?? current?.sharedWith?.id) : undefined;
    if (selected === "person" && !sharedWithAccountId) { setIssue("Paste the profile link of the person you want to share with."); return; }
    setBusy(true); setIssue(""); setReceipt("");
    try {
      await api("/api/collections/" + encodeURIComponent(collectionId) + "/visibility", { method: "PATCH", csrfToken: session.csrfToken, body: { visibility: selected, ...(sharedWithAccountId ? { sharedWithAccountId } : {}), ...(newLink ? { newLink: true } : {}) } });
      setReceipt(newLink ? "Made a new link. The old one no longer works." : "Saved."); setChoice(null); setPerson(""); owned.reload(); onChanged();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  const link = current.visibility === "link" && current.linkKey && typeof window !== "undefined" ? window.location.origin + collectionPath(collectionId) + "&key=" + encodeURIComponent(current.linkKey) : "";
  return <details className="ct-context"><summary>Who can see this collection · {OPTIONS.find(option => option.value === current.visibility)?.label}</summary>
    <fieldset className="ct-form-fields" disabled={busy}>
      {OPTIONS.map(option => { const allowed = plan >= PLANS.indexOf(option.plan); return <label key={option.value} className="ct-check"><input type="radio" name={"visibility-" + collectionId} checked={selected === option.value} disabled={!allowed} onChange={() => setChoice(option.value)} />
        <span><strong>{option.label}</strong><small> · {option.note}{!allowed ? ` ${option.plan} and above.` : ""}</small></span></label>; })}
      {selected === "person" && <label className="ct-field">Their profile link{current.sharedWith ? <small> · now shared with {current.sharedWith.displayName}</small> : null}<input value={person} placeholder="Paste the link to their Matlao profile" onChange={event => setPerson(event.target.value)} /></label>}
      {link && <p className="ct-field-note">Link: <a className="ct-text-link" href={link}>{link}</a></p>}
      {issue && <Problem message={issue} />}
      {receipt && <p className="ct-success-text" role="status">{receipt}</p>}
      <div className="ct-actions"><button className="ct-button ct-button-soft" type="button" onClick={() => void save()}>{busy ? "Saving…" : "Save"}</button>
        {current.visibility === "link" && <button className="ct-text-button" type="button" onClick={() => void save(true)}>Make a new link</button>}</div>
    </fieldset></details>;
}
