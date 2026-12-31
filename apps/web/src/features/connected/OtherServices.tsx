"use client";
import Link from "next/link";
import { useId, useState, type FormEvent } from "react";
import { api, errorText } from "./api";
import type { Offering, Page } from "./contracts";
import { useFocusReturn } from "./focus-return";
import { useResource } from "./resource";
import { OfferRow } from "./ServicePicker";
import { useSession } from "./session";
import { Loading, Problem } from "./Shell";

// Providers and somebody else's post (M-037, screens from M-220): a member adds a service of their own below
// what the author chose, and an author on Pro or above says whether others may. Loads for signed-in members only.

/** On somebody else's post: put a service of one's own under Similar services. */
export function AddMyService({ postId, author, onOpened, onAdded }: { postId: string; author: string; onOpened(): void; onAdded(): void }) {
  const [open, setOpen] = useState(false);
  const { trigger, close } = useFocusReturn(setOpen);
  return <div className="ct-attach">
    {open ? <section aria-label="Add my service to this post"><AddForm postId={postId} author={author} onClose={close} onSaved={() => { setOpen(false); onAdded(); }} /></section>
      : <button ref={trigger} type="button" className="ct-text-button" onClick={() => { onOpened(); setOpen(true); }}>Add my service to this post</button>}
  </div>;
}

function AddForm({ postId, author, onClose, onSaved }: { postId: string; author: string; onClose(): void; onSaved(): void }) {
  const { session } = useSession();
  const me = session!.account;
  const allowed = me.plan !== "Free" && me.plan !== "Basic";
  const group = useId();
  const own = useResource<Page<Offering>>(allowed ? "/api/offerings" : null, me.id);
  const [chosen, setChosen] = useState("");
  const [why, setWhy] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const cancel = <button className="ct-button ct-button-soft" type="button" disabled={busy} onClick={onClose}>Cancel</button>;
  if (!allowed) return <div className="ct-pick"><p>From Plus, you can show your own service on other people’s posts.</p><div className="ct-actions">{cancel}<Link className="ct-button" href="/plans/">See plans</Link></div></div>;
  if (own.error) return <Problem message={own.error} retry={own.reload} />;
  if (!own.data) return <Loading text="Opening your services…" />;
  const services = own.data.items.filter(item => item.kind === "service" && item.status === "active");
  if (!services.length) return <div className="ct-pick"><p>You have no service yet. Add one first, then come back to this post.</p><div className="ct-actions">{cancel}<Link className="ct-button" href="/listings/">Add a service</Link></div></div>;
  const service = chosen || (services.length === 1 ? services[0].id : "");
  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setIssue("");
    try {
      await api("/api/posts/" + encodeURIComponent(postId) + "/attachment", { method: "POST", csrfToken: session!.csrfToken, body: { offeringId: service, relevanceNote: why.trim() } });
      onSaved();
    } catch (error) { setIssue(errorText(error)); setBusy(false); }
  }
  return <form className="ct-pick" onSubmit={event => void save(event)}>
    <fieldset className="ct-pick-own"><legend>Your service</legend>
      {services.map(item => <label key={item.id}><input type="radio" name={group} value={item.id} checked={service === item.id} disabled={busy} onChange={() => setChosen(item.id)} /><OfferRow offering={item} me={me.id} /></label>)}
    </fieldset>
    <label className="ct-field">How does it fit this post?<textarea rows={3} maxLength={2000} value={why} disabled={busy} required onChange={event => setWhy(event.target.value)} /></label>
    <p className="ct-field-note">Only Matlao staff read this, if somebody reports your service here. {author} is told that you added it. It stands under Similar services with your name on it.{(me.plan === "Plus" || me.plan === "Pro") && " On " + me.plan + ", your service must be for another area than the post’s."}</p>
    {issue && <Problem message={issue} />}
    <div className="ct-actions">{cancel}<button className="ct-button" type="submit" disabled={busy || !service || !why.trim()}>{busy ? "Adding…" : "Add my service"}</button></div>
  </form>;
}

/** On one's own post, Pro and above: whether other providers may add their services. */
export function OthersSwitch({ postId, allow, onChanged }: { postId: string; allow: boolean; onChanged(): void }) {
  const { session } = useSession();
  const [busy, setBusy] = useState(false);
  const [on, setOn] = useState(allow);
  const [issue, setIssue] = useState("");
  async function change(next: boolean) {
    if (busy) return;
    setBusy(true); setIssue(""); setOn(next);
    try {
      await api("/api/posts/" + encodeURIComponent(postId) + "/attachment-policy", { method: "PATCH", csrfToken: session!.csrfToken, body: { allow: next } });
      onChanged();
    } catch (error) { setOn(!next); setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <div className="ct-attach">
    <label className="ct-check"><input type="checkbox" checked={on} aria-busy={busy} onChange={event => void change(event.target.checked)} /><span>Let other providers add their services to this post<small className="ct-field-note">If you switch this off, services already here are taken off and do not come back by themselves.</small></span></label>
    {issue && <Problem message={issue} />}
  </div>;
}
