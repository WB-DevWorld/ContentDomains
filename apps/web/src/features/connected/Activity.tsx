"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import ContentDecisions from "./ContentDecisions";
import { ReportReceipts } from "./SafetyLists";
import { api, errorText } from "./api";
import type { Page, Thread } from "./contracts";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { Empty, Loading, Problem } from "./Shell";
import Notifications from "./Notifications";
import { useFocusReturn } from "./focus-return";
import "./activity.css";

const BOXES = [["", "All"], ["received", "Received"], ["sent", "Sent"]] as const;
const boxPath = (box: string) => "/activity/?tab=enquiries" + (box ? "&box=" + box : "");

export default function ConnectedActivity() { return <AccountRequired><ActivityContent /></AccountRequired>; }
function ActivityContent() {
  const { session } = useSession();
  const parameters = useSearchParams();
  const selected = parameters.get("thread");
  const tab = selected || parameters.get("tab") === "enquiries" ? "enquiries" : parameters.get("tab") === "reports" ? "reports" : "updates";
  const enabled = session!.capabilities.enquiries;
  const box = BOXES.find(([value]) => value === parameters.get("box"))?.[0] ?? "";
  const inbox = useResource<Page<Thread>>(enabled ? "/api/enquiries" + (box ? "?box=" + box : "") : null, session!.account.id);
  const detail = useResource<{ enquiry: Thread }>(enabled && selected ? "/api/enquiries/" + encodeURIComponent(selected) : null, session!.account.id);
  const enquiry = detail.data?.enquiry;
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [receipt, setReceipt] = useState("");
  const request = useRef<{ payload: string; id: string } | null>(null);
  useEffect(() => { setBody(""); setIssue(""); setReceipt(""); }, [selected]);
  useEffect(() => {
    const refresh = () => { if (!document.hidden) { inbox.reload(); if (selected) detail.reload(); } };
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [inbox.reload, detail.reload, selected]);
  // Open on the screen is read: the dot and the notice about it go together (EA-307).
  const seen = useRef("");
  const newest = enquiry?.id === selected && enquiry?.unread ? enquiry.messages?.at(-1)?.id : undefined;
  const reloadInbox = inbox.reload, csrfToken = session!.csrfToken;
  useEffect(() => {
    if (!selected || !newest || seen.current === newest) return;
    seen.current = newest;
    api("/api/enquiries/" + encodeURIComponent(selected) + "/read", { method: "POST", csrfToken, body: { messageId: newest } })
      .then(reloadInbox).catch(() => { seen.current = ""; /* The dot stays, and the next look tries again. */ });
  }, [selected, newest, enquiry, csrfToken, reloadInbox]); // enquiry: a refresh is the next look
  // On a phone the list and the conversation take turns, so the pressed link goes away: the keyboard goes along.
  const list = useRef<HTMLElement>(null), conversation = useRef<HTMLHeadingElement>(null);
  const shownId = enquiry?.id === selected ? selected : null;
  const before = useRef(shownId);
  useEffect(() => {
    const left = before.current;
    before.current = shownId;
    if (document.activeElement && document.activeElement !== document.body && document.activeElement.getClientRects().length) return;
    if (shownId) conversation.current?.focus({ preventScroll: true });
    else if (left && !selected) list.current?.focus({ preventScroll: true });
  }, [shownId, selected]);
  async function send(event: FormEvent) {
    event.preventDefault();
    if (!selected || !body.trim() || busy || ["closed", "reported"].includes(enquiry?.status ?? "")) return;
    const payload = JSON.stringify({ selected, message: body.trim() });
    if (request.current?.payload !== payload) request.current = { payload, id: crypto.randomUUID() };
    setBusy(true); setIssue(""); setReceipt("");
    try {
      await api("/api/enquiries/" + encodeURIComponent(selected) + "/replies", { method: "POST", csrfToken: session!.csrfToken, body: { clientRequestId: request.current.id, message: body.trim() } });
      setBody(""); request.current = null; setReceipt("Your reply was sent."); detail.reload(); inbox.reload();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <div className="ct-page"><header className="ct-heading ct-type-account"><div><span className="ct-eyebrow">Keep the conversation going</span><h1>Your activity.</h1><p>News about your posts, enquiries, and reports you have sent.</p></div>{tab === "enquiries" && <button type="button" className="ct-button ct-button-soft" onClick={() => { inbox.reload(); detail.reload(); }} disabled={!enabled || inbox.loading || detail.loading}>Refresh</button>}</header>
    <nav className="ct-tabs" aria-label="Activity views"><Link href="/activity/" aria-current={tab === "updates" ? "page" : undefined}>Updates</Link><Link href="/activity/?tab=enquiries" aria-current={tab === "enquiries" ? "page" : undefined}>Enquiries</Link><Link href="/activity/?tab=reports" aria-current={tab === "reports" ? "page" : undefined}>Reports</Link></nav>
    {tab === "updates" ? <Notifications /> : tab === "reports" ? <><ContentDecisions /><ReportReceipts /></> : !enabled ? <p className="ct-info">Enquiries are temporarily unavailable.</p> : <div className={"ct-inbox-layout av-inbox" + (selected ? " av-open" : "")}><section ref={list} tabIndex={-1} className="ct-inbox-list" aria-label="Your enquiries">
      <nav className="av-boxes" aria-label="Which enquiries">{BOXES.map(([value, label]) => <Link key={label} href={boxPath(value)} aria-current={box === value ? "true" : undefined}>{label}</Link>)}</nav>
      {inbox.loading && !inbox.data ? <Loading text="Opening your enquiries…" /> : inbox.error ? <Problem message={inbox.error} retry={inbox.reload} /> : !inbox.data?.items.length ? <Empty title="Room for a conversation."><p>{box === "received" ? "Enquiries that people send you will appear here." : box === "sent" ? "Enquiries you send will appear here." : "Enquiries you send or receive will appear here."}</p></Empty> : inbox.data.items.map(thread => <Link href={"/activity/?thread=" + encodeURIComponent(thread.id) + (box ? "&box=" + box : "")} key={thread.id} className={"ct-thread-row" + (selected === thread.id ? " selected" : "")} aria-current={selected === thread.id ? "page" : undefined}><strong>{thread.unread && <span className="av-dot"><span className="sf-sr">New message. </span></span>}{thread.offering.name}</strong><span>{direction(thread, session!.account.id)}</span><small>{dateLabel(thread.updatedAt ?? thread.createdAt)}{["closed", "reported"].includes(thread.status) ? " · " + thread.status : ""}</small></Link>)}
    </section><section className="ct-thread-panel" aria-label="Enquiry conversation">
      {selected && <Link className="ct-text-link av-back" href={boxPath(box)}>Back to your enquiries</Link>}
      {!selected ? <div className="ct-thread-placeholder"><h2>A little detail makes a difference.</h2><p>Select an enquiry to read the conversation.</p></div> : detail.loading && !detail.data ? <Loading text="Opening the conversation…" /> : detail.error ? <Problem message={detail.error} retry={detail.reload} /> : enquiry ? <><header><span className="ct-eyebrow">Enquiry</span><h2 ref={conversation} tabIndex={-1}>{enquiry.offering.name}</h2><p>{direction(enquiry, session!.account.id)}</p></header><div className="ct-messages">{(enquiry.messages ?? []).map(message => <article className={"ct-message" + (message.accountId === session!.account.id ? " own" : "")} key={message.id}><strong>{message.accountId === enquiry.sender.id ? enquiry.sender.displayName : enquiry.recipient.displayName}</strong><p>{message.message ?? "This message was removed by Matlao."}</p><time dateTime={message.createdAt}>{dateLabel(message.createdAt)}</time>{message.accountId !== session!.account.id && message.message !== null && <ReportMessage enquiryId={enquiry.id} messageId={message.id} reported={Boolean(message.reported)} onDone={detail.reload} />}</article>)}</div>
        {["closed", "reported"].includes(enquiry.status) ? <p className="ct-info">This enquiry is closed to replies.</p> : <><CloseEnquiry id={enquiry.id} onDone={() => { detail.reload(); inbox.reload(); }} /><form className="ct-reply" onSubmit={event => void send(event)}><label className="ct-field">Your reply<textarea rows={4} value={body} onChange={event => setBody(event.target.value)} maxLength={5000} disabled={busy} required /></label>{issue && <Problem message={issue} />}{receipt && <p className="ct-success-text" role="status">{receipt}</p>}<button className="ct-button" type="submit" disabled={busy || !body.trim()}>{busy ? "Sending…" : "Send reply"}</button></form></>}
      </> : null}
    </section></div>}
  </div>;
}
function dateLabel(value: string) { const date = new Date(value); return Number.isNaN(date.valueOf()) ? "" : new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" }).format(date); }
function direction(thread: Thread, accountId: string) { return thread.sender.id === accountId ? "Sent to " + thread.recipient.displayName : "Received from " + thread.sender.displayName; }


// M-023: a participant can report a private message. Staff can read it only after a report.
const MESSAGE_REASONS = [
  { code: "inappropriate", label: "Inappropriate or offensive" },
  { code: "spam", label: "Spam" },
  { code: "fraud", label: "Suspicious or fraudulent" },
  { code: "community_guidelines", label: "Breaks community guidelines" },
  { code: "other", label: "Something else" },
];

function ReportMessage({ enquiryId, messageId, reported, onDone }: { enquiryId: string; messageId: string; reported: boolean; onDone: () => void }) {
  const { session } = useSession();
  const [open, setOpen] = useState(false);
  const { trigger, close } = useFocusReturn(setOpen);
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  if (reported) return <small className="ct-field-note">You reported this message. Matlao staff will review it.</small>;
  if (!open) return <button ref={trigger} className="ct-text-button" type="button" onClick={() => setOpen(true)}>Report message</button>;
  async function send(event: FormEvent) {
    event.preventDefault();
    if (!session || busy || !reason) return;
    setBusy(true); setIssue("");
    try {
      await api(`/api/enquiries/${encodeURIComponent(enquiryId)}/messages/${encodeURIComponent(messageId)}/report`, { method: "POST", csrfToken: session.csrfToken, body: { reason, details: details.trim() } });
      setOpen(false); onDone();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <form className="ct-report-message" onSubmit={event => void send(event)}>
    <p className="ct-field-note">Reporting lets Matlao staff read this message so they can act on it.</p>
    <label className="ct-field">Reason<select value={reason} onChange={event => setReason(event.target.value)} required disabled={busy}><option value="">Choose a reason</option>{MESSAGE_REASONS.map(item => <option key={item.code} value={item.code}>{item.label}</option>)}</select></label>
    <label className="ct-field">Details {reason === "other" ? "(required)" : "(optional)"}<textarea rows={2} value={details} onChange={event => setDetails(event.target.value)} maxLength={2000} required={reason === "other"} disabled={busy} /></label>
    {issue && <Problem message={issue} />}
    <div className="ct-actions"><button className="ct-button" type="submit" disabled={busy || !reason}>{busy ? "Reporting…" : "Report"}</button><button className="ct-button ct-button-soft" type="button" disabled={busy} onClick={close}>Cancel</button></div>
  </form>;
}

/** Either person can close an enquiry once it's settled. It stays readable. */
function CloseEnquiry({ id, onDone }: { id: string; onDone(): void }) {
  const { session } = useSession();
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  async function close() {
    setBusy(true); setIssue("");
    try { await api("/api/enquiries/" + encodeURIComponent(id) + "/close", { method: "POST", csrfToken: session!.csrfToken }); onDone(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <p className="ct-field-note">Settled? Closing keeps the conversation here but stops new replies. <button type="button" className="ct-text-button" onClick={() => void close()} disabled={busy}>{busy ? "Closing…" : "Close enquiry"}</button>{issue && <small className="ct-error-text" role="alert"> {issue}</small>}</p>;
}
