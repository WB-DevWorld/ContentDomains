"use client";
import Link from "next/link";
import { useState } from "react";
import { api, errorText } from "./api";
import { CONTACT_STATUS, MESSAGE_MAX, topicLabel } from "./contact-topics";
import { useAdminSummary } from "./AdminNav";
import { hasDuty } from "./admin-sections";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { viewerScope } from "./social-scope";
import { profilePath } from "./mode";
import { Loading, Problem } from "./Shell";
import "./contact.css";

// Admin > Contact (M-137): messages from Help > Contact Matlao. Waiting messages show
// oldest first so nobody waits longest. A member's answer also reaches Activity > Updates;
// a visitor's is emailed by Matlao (M-146), or written by staff while mail is not set up.
type Item = {
  id: string; reference: string; topic: string; message: string; link: string | null; status: string; reply: string | null;
  sentAt: string; answeredAt: string | null; name: string | null; email: string | null;
  member: { id: string; displayName: string | null; handle: string | null; plan: string | null; kind: string | null; country: string | null;
    joinedAt: string | null; deactivated: boolean; posts: number; messages: number } | null;
  handledBy: string | null; firstMessage: boolean; answerEmail?: "sent" | "waiting" | "failed" | null;
};
type Inbox = { status: string; sort: string; who: string; counts: Record<string, number>; items: Item[]; next: number | null; mailReady?: boolean };
const TABS = ["open", "answered", "closed", "all"] as const;
const TAB_LABEL: Record<string, string> = { open: "Waiting for a reply", answered: "Answered", closed: "Closed", all: "All" };
const MAIL_STATE = { sent: "The answer was emailed.", waiting: "The answer is waiting to be emailed. This usually takes a minute.", failed: "The answer could not be emailed after five tries. Check the address, then send it again or write to the visitor yourself." };

export default function AdminContact() {
  return <AccountRequired><AdminContactContent /></AccountRequired>;
}

function AdminContactContent() {
  const { session } = useSession();
  const every = !!(session?.capabilities.editorialReview || session?.capabilities.platformSettings);
  // Shop staff answer messages about orders; the server gives them no other topic (M-215).
  const allowed = every || hasDuty(session, "contact.orders");
  const [tab, setTab] = useState<string>("open");
  const [sort, setSort] = useState("plan");
  const [who, setWho] = useState("all");
  const [offset, setOffset] = useState(0);
  const path = allowed ? `/api/admin/contact?status=${tab}&sort=${sort}&who=${who}&offset=${offset}` : null;
  const inbox = useResource<Inbox>(path, viewerScope(session));
  const { reload: recount } = useAdminSummary();
  if (!session) return <div className="ct-page"><Loading text="Checking your account…" /></div>;
  if (!allowed) return <div className="ct-page"><div className="ct-empty"><h1>This page isn’t available for your account.</h1><Link className="ct-button" href="/">Return to the feed</Link></div></div>;
  const data = inbox.data;
  return <div className="ct-page ct-settings-page ap-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Admin</span><h1>Contact</h1>
      <p>Messages sent from <Link href="/help/contact/">Contact Matlao</Link>. {every ? "Safety messages that wait come first, whatever the plan. Then higher plans, oldest message first within each plan." : "You see the ones about a shop order or booking. Higher plans come first, the oldest message first within each plan. Leave a message waiting if it is about a booking or something else, and tell a moderator."} Members get the answer in Activity{data?.mailReady ? ", and visitors by email." : ". Matlao’s email is not set up here, so write to visitors yourself and record what you said."}</p></div>
      <div className="ap-save"><button className="ct-button ct-button-soft" type="button" onClick={inbox.reload} disabled={inbox.loading}>Refresh</button></div></header>
    <div className="cm-tabs" role="group" aria-label="Show messages">
      {TABS.map(key => <button key={key} type="button" className={"ct-button " + (tab === key ? "" : "ct-button-soft")} aria-pressed={tab === key}
        onClick={() => { setTab(key); setOffset(0); }}>{TAB_LABEL[key]}{data && key !== "all" ? ` (${data.counts[key] ?? 0})` : ""}</button>)}
    </div>
    <div className="cm-sorts">
      <label className="ct-field">Order
        <select value={sort} onChange={e => { setSort(e.target.value); setOffset(0); }}>
          <option value="plan">{every ? "Safety first, then highest plan" : "Highest plan first, then oldest"}</option>
          <option value="date">Oldest first</option>
        </select>
      </label>
      <label className="ct-field">Who
        <select value={who} onChange={e => { setWho(e.target.value); setOffset(0); }}>
          <option value="all">Everyone</option>
          <option value="first">{every ? "First message to Matlao" : "First message about an order"}</option>
          <option value="returning">{every ? "Has written before" : "Has written about an order before"}</option>
        </select>
      </label>
    </div>
    {inbox.error ? <Problem message={inbox.error} retry={inbox.reload} /> : !data ? <Loading text="Opening the inbox…" />
      : !data.items.length ? <div className="ct-empty"><h2>{tab === "open" ? "Nothing is waiting." : "No messages here yet."}</h2></div>
      : <ul className="cm-list">{data.items.map(item => <Message key={item.id} item={item} mailReady={!!data.mailReady} every={every} onChange={() => { inbox.reload(); recount(); }} />)}</ul>}
    {data && (offset > 0 || data.next !== null) && <div className="ct-actions">
      {offset > 0 && <button className="ct-button ct-button-soft" type="button" onClick={() => setOffset(Math.max(0, offset - 50))}>Previous 50</button>}
      {data.next !== null && <button className="ct-button ct-button-soft" type="button" onClick={() => setOffset(data.next!)}>Next 50</button>}
    </div>}
  </div>;
}

function Message({ item, mailReady, every, onChange }: { item: Item; mailReady: boolean; every: boolean; onChange: () => void }) {
  const { session } = useSession();
  const [reply, setReply] = useState(item.reply ?? "");
  const [busy, setBusy] = useState("");
  const [issue, setIssue] = useState("");
  const visitor = !item.member;
  const byHand = visitor && !mailReady;
  // The same words are not emailed twice, so there is nothing to send until staff change them.
  const already = item.status === "answered" && (item.answerEmail === "sent" || item.answerEmail === "waiting") && reply.trim() === item.reply;
  async function save(status: string) {
    if (!session || busy) return;
    setBusy(status); setIssue("");
    try { await api(`/api/admin/contact/${item.id}`, { method: "PUT", csrfToken: session.csrfToken, body: { status, reply: reply.trim() || undefined, seenHandledAt: item.answeredAt ?? null } }); onChange(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(""); }
  }
  const mail = item.email ? `mailto:${item.email}?subject=${encodeURIComponent(`Your message to Matlao (${item.reference})`)}` : null;
  return <li className="cm-item">
    <div className="cm-row"><strong>{topicLabel(item.topic)}</strong><span className="cm-badges">
      <span className="cm-status">{item.member?.plan ? item.member.plan + " plan" : "Visitor"}</span>
      {item.firstMessage && <span className="cm-status">{every ? "First message" : "First about an order"}</span>}
      <span className={"cm-status cm-status-" + item.status}>{CONTACT_STATUS[item.status] ?? item.status}</span></span></div>
    <p className="ct-admin-meta">{item.reference} · {new Date(item.sentAt).toLocaleString()} · {item.member
      ? <>member <Link href={profilePath(item.member.id)}>{item.member.displayName ?? "account"}</Link></>
      : <>visitor{item.name ? ` ${item.name}` : ""}</>}
      {item.email && mail && <> · <a href={mail}>{item.email}</a></>}
      {item.handledBy && <> · handled by {item.handledBy}</>}</p>
    {item.member && <MemberContext member={item.member} email={item.email} every={every} />}
    <p className="cm-text">{item.message}</p>
    {item.link && <p className="ct-admin-meta">About: {item.link.startsWith("/") ? <Link href={item.link}>{item.link}</Link> : <a href={item.link}>{item.link}</a>}</p>}
    <label className="ct-field cm-answer">{byHand ? "What you answered by email (kept with the message)" : visitor ? "Answer (Matlao emails it to the visitor)" : "Answer (the member sees it in Matlao)"}
      <textarea rows={4} maxLength={MESSAGE_MAX} value={reply} onChange={e => setReply(e.target.value)} />
    </label>
    {item.answerEmail && <p className={item.answerEmail === "failed" ? "cm-issue" : "ct-admin-meta"}>{MAIL_STATE[item.answerEmail]}</p>}
    {issue && <p className="cm-issue" role="alert">{issue}</p>}
    <div className="ct-actions">
      <button className="ct-button" type="button" disabled={!!busy || !reply.trim() || already} onClick={() => void save("answered")}>{busy === "answered" ? "Saving…" : byHand ? "Mark answered" : "Send answer"}</button>
      {item.status !== "closed" && <button className="ct-button ct-button-soft" type="button" disabled={!!busy} onClick={() => void save("closed")}>{busy === "closed" ? "Saving…" : "Close, no answer needed"}</button>}
      {item.status !== "open" && <button className="ct-button ct-button-soft" type="button" disabled={!!busy} onClick={() => void save("open")}>{busy === "open" ? "Saving…" : "Reopen"}</button>}
    </div>
  </li>;
}

/** Who wrote, for a signed-in member: enough to understand the message without leaving the inbox. */
function MemberContext({ member, email, every }: { member: NonNullable<Item["member"]>; email: string | null; every: boolean }) {
  const { session } = useSession();
  const find = member.handle ?? email ?? member.displayName ?? "";
  const facts = [
    member.handle ? "@" + member.handle : null,
    member.kind === "organization" ? "organisation" : "personal account",
    member.plan ? member.plan + " plan" : null,
    member.country,
    member.joinedAt ? "joined " + new Date(member.joinedAt).toLocaleDateString() : null,
    `${member.posts} ${member.posts === 1 ? "post" : "posts"}`,
    member.messages > 1 ? `${member.messages} messages ${every ? "to Matlao" : "about orders"}` : every ? "first message to Matlao" : "first message about an order",
  ].filter(Boolean).join(" · ");
  return <div className="cm-member">
    <p className="ct-admin-meta">{facts}{member.deactivated && <strong> · deactivated</strong>}</p>
    <div className="cm-member-links">
      <Link className="ct-text-link" href={profilePath(member.id)}>Open profile</Link>
      {session?.capabilities.platformSettings && find && <Link className="ct-text-link" href={`/admin/users/?q=${encodeURIComponent(find)}`}>Open in Users (plan, sign-ins, roles)</Link>}
    </div>
  </div>;
}
