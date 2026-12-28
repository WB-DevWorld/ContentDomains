"use client";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import "./v10-featured.css";
import { api, errorText } from "./api";
import { newPhoneTopic, partState, splitEmails, type AlertPart } from "./alerts-rules";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { Loading, Problem } from "./Shell";

// Admin > Alerts (M-172): what is wrong now, what each part of Matlao last said about itself,
// who is told when something fails, and a test that goes the same way a real failure goes.
type Channels = { emails: string[]; phoneTopic: string | null };
type Fault = { key: string; message: string; since: string; toldAt: string | null; overAt: string | null };
type Page = { faults: Fault[]; parts: AlertPart[]; channels: Channels; emailReady: boolean; webhook: boolean; admins: number };

// Accra time, as every admin page shows it.
const when = (value: string) => new Date(value).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Accra" });

export default function AdminAlerts() {
  return <AccountRequired><AlertsPage /></AccountRequired>;
}

function AlertsPage() {
  const { session } = useSession();
  const allowed = session?.capabilities.platformSettings === true;
  const page = useResource<Page>(allowed ? "/api/admin/alerts" : null, session?.user.id ?? "public");
  if (!allowed) return <div className="ct-page"><div className="ct-empty"><h1>This page isn’t available for your account.</h1><Link className="ct-button" href="/">Return to the feed</Link></div></div>;
  return <div className="ct-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Admin</span><h1>Alerts</h1><p>Matlao checks itself every minute and tells the people below when a release, a backup, the background work or a payment goes wrong. Each problem is told once, again if it grows or lasts a day, and once more when it is over.</p></div></header>
    {page.loading && !page.data ? <Loading text="Opening alerts…" /> : page.error ? <Problem message={page.error} retry={page.reload} /> : page.data && <>
      <Faults faults={page.data.faults} loading={page.loading} onRefresh={page.reload} />
      <ChannelsForm data={page.data} onSaved={page.reload} />
      <Parts parts={page.data.parts} />
    </>}
  </div>;
}

function Faults({ faults, loading, onRefresh }: { faults: Fault[]; loading: boolean; onRefresh: () => void }) {
  const open = faults.filter(fault => !fault.overAt), over = faults.filter(fault => fault.overAt);
  return <section aria-labelledby="alerts-now">
    <h2 id="alerts-now" className="ct-admin-subheading">Now</h2>
    {!open.length ? <p>Nothing is wrong.</p> : <ul className="ct-alert-list">{open.map(fault => <li key={fault.key} className="ct-data-row ct-data-danger"><div><strong>{fault.message}</strong><small>Since {when(fault.since)}. {fault.toldAt ? `Told ${when(fault.toldAt)}.` : "Nobody has been told yet."}</small></div></li>)}</ul>}
    {over.length > 0 && <details className="ct-more-detail"><summary>Over in the last 30 days ({over.length})</summary><ul className="ct-alert-list">{over.map(fault => <li key={fault.key} className="ct-data-row"><div><strong>{fault.message}</strong><small>{when(fault.since)} to {when(fault.overAt!)}</small></div></li>)}</ul></details>}
    <button className="ct-button ct-button-soft" type="button" onClick={onRefresh} disabled={loading}>{loading ? "Checking…" : "Refresh"}</button>
  </section>;
}

function ChannelsForm({ data, onSaved }: { data: Page; onSaved: () => void }) {
  const { session } = useSession();
  const [emails, setEmails] = useState(data.channels.emails.join("\n"));
  const [topic, setTopic] = useState(data.channels.phoneTopic ?? "");
  const [busy, setBusy] = useState<"" | "save" | "test">("");
  const [issue, setIssue] = useState("");
  const [done, setDone] = useState("");
  const dirty = splitEmails(emails).join() !== data.channels.emails.join() || topic.trim() !== (data.channels.phoneTopic ?? "");
  const anyone = data.channels.emails.length > 0 || data.channels.phoneTopic !== null || data.webhook;
  // Until someone is named, admins are told at their own email address, if this server can send email.
  const admins = data.emailReady ? data.admins : 0;
  // The test is told by the next check, within about a minute: read the page again then.
  const [testing, setTesting] = useState(false);
  useEffect(() => {
    if (!testing) return;
    const timer = setTimeout(() => { setTesting(false); onSaved(); }, 75_000);
    return () => clearTimeout(timer);
  }, [testing, onSaved]);
  async function run(kind: "save" | "test", work: (csrfToken: string) => Promise<unknown>, message: string) {
    if (!session || busy) return;
    setBusy(kind); setIssue(""); setDone("");
    try { await work(session.csrfToken); setDone(message); onSaved(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(""); }
  }
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (dirty) void run("save", csrfToken => api("/api/admin/alerts/channels", { method: "PUT", csrfToken, body: { emails: splitEmails(emails), phoneTopic: topic.trim() || null } }), "Saved. Send a test to be sure it arrives.");
  };
  const test = () => void run("test", csrfToken => api("/api/admin/alerts/test", { method: "POST", csrfToken }).then(() => setTesting(true)), "The test is on its way. It should arrive within two minutes, and a second message says that it is over.");
  return <section aria-labelledby="alerts-who">
    <h2 id="alerts-who" className="ct-admin-subheading">Who is told</h2>
    {!anyone && (admins > 0
      ? <p role="note"><strong>Nobody is named yet, so {admins === 1 ? "the admin is" : `${admins} admins are`} told by email.</strong> Add a phone to hear within seconds. Once you save someone here, only the people below are told.</p>
      : <p role="note"><strong>Nobody is told yet.</strong> Add an email address or a phone.</p>)}
    <form onSubmit={save} className="ct-featured-settings">
      <label className="ct-field">Email addresses, one on each line (at most 5)
        <textarea rows={3} value={emails} onChange={event => setEmails(event.target.value)} autoComplete="off" spellCheck={false} aria-describedby={data.emailReady ? undefined : "alerts-mail"} /></label>
      {!data.emailReady && <p id="alerts-mail" className="ct-field-note">Email is not set up on this server, so only phone messages can arrive for now.</p>}
      <label className="ct-field">Phone topic
        <input type="text" value={topic} onChange={event => setTopic(event.target.value)} autoComplete="off" spellCheck={false} maxLength={64} aria-describedby="alerts-phone" /></label>
      <p id="alerts-phone" className="ct-field-note">For a message on your phone within seconds: install the free app “ntfy” from Google Play or the App Store, tap +, and type this topic exactly. Whoever knows the topic can read the alerts, so keep it private. Alerts never hold names, amounts or messages.</p>
      <div className="ct-actions">
        <button className="ct-button" type="submit" disabled={!!busy || !dirty}>{busy === "save" ? "Saving…" : "Save"}</button>
        {!topic.trim() && <button className="ct-button ct-button-soft" type="button" onClick={() => setTopic(newPhoneTopic())}>Make a phone topic</button>}
        <button className="ct-button ct-button-soft" type="button" onClick={test} disabled={!!busy || dirty || (!anyone && !admins) || testing}>{busy === "test" ? "Sending…" : "Send a test"}</button>
      </div>
      <p className="ct-admin-meta">Saving asks you to confirm it’s you if you haven’t done so recently, and is recorded under your name.{data.webhook ? " This server also tells the address in its own settings." : ""}</p>
      {done && <p role="status">{done}</p>}
      {issue && <p role="alert">{issue}</p>}
    </form>
  </section>;
}

function Parts({ parts }: { parts: AlertPart[] }) {
  return <section aria-labelledby="alerts-parts">
    <h2 id="alerts-parts" className="ct-admin-subheading">What each part last said</h2>
    {!parts.length ? <p className="ct-muted">Nothing has reported yet. The first reports come within a minute of a release.</p> : <ul className="ct-alert-list">{parts.map(part => <li key={part.name} className={part.state === "ok" ? "ct-data-row" : "ct-data-row ct-data-danger"}><div><strong>{part.label}</strong><small>{partState(part)}. Last heard {when(part.heardAt)}{part.state === "ok" ? "" : `, last worked ${part.okAt ? when(part.okAt) : "never"}`}.</small></div></li>)}</ul>}
    <p className="ct-admin-meta">Times are in Accra time. A backup, a release or the copy of members’ files appears here once it has run with the newer server scripts.</p>
  </section>;
}
