"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { NumberBox } from "./number-box";
import "./install.css";
import "./v10-featured.css";
import { api, errorText } from "./api";
import { hourLabel } from "./hour-label";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { Loading, Problem } from "./Shell";
import { AdminHeading } from "./AdminHub";

// Device notification rules (M-086). Staff see them; admins change them. Defaults are M-061.
export type PushRules = { on: boolean; quietStart: number; quietEnd: number; digestHour: number; dailyLimit: number; maxAgeHours: number };
type Page = { rules: PushRules; devices: number; sentLast7Days: number };


export default function NotificationAdmin({ embedded = false }: { embedded?: boolean } = {}) {
  return <AccountRequired><Rules embedded={embedded} /></AccountRequired>;
}

function Rules({ embedded }: { embedded: boolean }) {
  const { session } = useSession();
  const allowed = session?.capabilities.editorialReview === true || session?.capabilities.platformSettings === true;
  const page = useResource<Page>(allowed ? "/api/admin/notifications" : null, session?.user.id ?? "public");
  if (!allowed) return <div className="ct-page"><div className="ct-empty"><h1>This page isn’t available for your account.</h1><Link className="ct-button" href="/">Return to the feed</Link></div></div>;
  return <div className="ct-page">
    <AdminHeading embedded={embedded} eyebrow="Admin" title="Notifications">When Matlao sends notifications to members’ phones and computers. Members choose what they hear about in Activity; safety, moderation and billing notices always show. Hours are each member’s own: the time zone they chose, or their country’s.</AdminHeading>
    {page.loading && !page.data ? <Loading text="Opening notification rules…" /> : page.error ? <Problem message={page.error} retry={page.reload} /> : page.data && <>
      <div className="ct-admin-table-wrap"><table className="ct-admin-table"><tbody>
        <tr><th scope="row">Devices with notifications on</th><td>{page.data.devices.toLocaleString()}</td></tr>
        <tr><th scope="row">Messages sent in the last 7 days</th><td>{page.data.sentLast7Days.toLocaleString()}</td></tr>
      </tbody></table></div>
      <RulesForm initial={page.data.rules} canEdit={session?.capabilities.platformSettings === true} onSaved={page.reload} />
    </>}
  </div>;
}

function HourField({ label, value, disabled, onChange }: { label: string; value: number; disabled: boolean; onChange(value: number): void }) {
  return <label className="ct-field">{label}<select style={{ width: "auto" }} value={value} disabled={disabled} onChange={event => onChange(Number(event.target.value))}>{Array.from({ length: 24 }, (_, hour) => <option key={hour} value={hour}>{hourLabel(hour)}</option>)}</select></label>;
}

function RulesForm({ initial, canEdit, onSaved }: { initial: PushRules; canEdit: boolean; onSaved(): void }) {
  const { session } = useSession();
  const [draft, setDraft] = useState<PushRules>(initial);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [done, setDone] = useState("");
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const set = (change: Partial<PushRules>) => setDraft(current => ({ ...current, ...change }));
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!session || busy || !dirty) return;
    setBusy(true); setIssue(""); setDone("");
    try { await api("/api/admin/notifications", { method: "PUT", csrfToken: session.csrfToken, body: draft }); setDone("Saved. The next send, within a minute, follows the new rules."); onSaved(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  const off = !canEdit;
  return <section className="ct-featured-settings" aria-labelledby="push-rules-title">
    <h2 id="push-rules-title" className="ct-admin-subheading">Rules in effect</h2>
    <form onSubmit={event => void save(event)}>
      <label className="ct-check"><input type="checkbox" checked={draft.on} disabled={off} onChange={event => set({ on: event.target.checked })} /><span>Send notifications to devices</span></label>
      <div className="ct-admin-toolbar">
        <HourField label="Quiet from" value={draft.quietStart} disabled={off} onChange={quietStart => set({ quietStart })} />
        <HourField label="Quiet until" value={draft.quietEnd} disabled={off} onChange={quietEnd => set({ quietEnd })} />
        <HourField label="Followers and likes summary at" value={draft.digestHour} disabled={off} onChange={digestHour => set({ digestHour })} />
      </div>
      <div className="ct-admin-toolbar">
        <label className="ct-field">Most messages a day per member<NumberBox min={1} max={50} value={draft.dailyLimit} disabled={off} onNumber={value => set({ dailyLimit: value })} /></label>
        <label className="ct-field">Don’t send notices older than (hours)<NumberBox min={1} max={72} value={draft.maxAgeHours} disabled={off} onNumber={value => set({ maxAgeHours: value })} /></label>
      </div>
      <p className="ct-admin-meta">Defaults: on, quiet 10 PM to 7 AM, summary at 7 PM, 5 a day, nothing older than 24 hours. Choosing the same quiet start and end means no quiet hours. Turning devices off drops waiting notices rather than saving them up; they still show in Activity. {canEdit ? "Saving asks you to confirm it’s you if you haven’t done so recently, and is recorded under your name." : "Only admins can change these."}</p>
      {canEdit && <button className="ct-button" type="submit" disabled={busy || !dirty}>{busy ? "Saving…" : "Save rules"}</button>}
      {canEdit && dirty && <button className="ct-button ct-button-soft" type="button" onClick={() => setDraft(initial)}>Undo changes</button>}
      {done && <p role="status">{done}</p>}
      {issue && <p role="alert">{issue}</p>}
    </form>
  </section>;
}
