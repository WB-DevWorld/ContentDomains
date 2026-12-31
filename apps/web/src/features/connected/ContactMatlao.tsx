"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError, api, errorText } from "./api";
import { CONTACT_STATUS, CONTACT_TOPICS, MESSAGE_MAX, MESSAGE_MIN, contactNeeds, topicForMember } from "./contact-topics";
import { useResource } from "./resource";
import { useShopShown } from "./use-shop-shown";
import { useSession } from "./session";
import { viewerScope } from "./social-scope";
import { Loading, Problem } from "./Shell";
import "./contact.css";

// Help > Contact Matlao (M-137). One short form instead of an email address: choose a
// topic, say what happened, send. Every message gets a reference to quote. Members are
// answered in Matlao (Activity > Updates and "Your messages" below); visitors by email.
type Sent = { reference: string; answerIn: "matlao" | "email" };
type Mine = { items: { reference: string; topic: string; message: string; status: string; reply: string | null; sentAt: string; answeredAt: string | null }[] };

const SUPPORT_EMAIL = "support@matlao.com";
// Owner, 21 Dec 2026: WhatsApp Business, messages only (M-137).
const WHATSAPP_NUMBER = "+233 59 602 1590";
const WHATSAPP_LINK = "https://wa.me/233596021590";

export default function ContactMatlao() {
  const { session, status } = useSession();
  const shop = useShopShown() === "on";
  const [topic, setTopic] = useState("");
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [sent, setSent] = useState<Sent | null>(null);
  // One id for one message, so sending again after a lost answer never sends it twice.
  const request = useRef<{ payload: string; id: string } | null>(null);
  const done = useRef<HTMLHeadingElement>(null);
  const mine = useResource<Mine>(session ? "/api/contact/mine" : null, viewerScope(session));
  const { reload } = mine;

  // Arriving from a post or profile ("Contact Matlao about this") fills the link.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const about = params.get("about");
    if (about && about.startsWith("/") && !about.startsWith("//")) setLink(about);
    const wanted = params.get("topic");
    if (wanted && CONTACT_TOPICS.some(t => t.key === wanted)) setTopic(wanted);
  }, []);
  useEffect(() => { if (sent) done.current?.focus(); }, [sent]);

  const needs = contactNeeds({ topic, message, email, signedIn: Boolean(session) });
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (needs) { document.getElementById("cm-" + needs.field)?.focus(); return; }
    setBusy(true); setIssue("");
    const value = { topic, message, name: session ? undefined : name, email: session ? undefined : email, link: link || undefined };
    const payload = JSON.stringify(value);
    if (request.current?.payload !== payload) request.current = { payload, id: crypto.randomUUID() };
    const body = { ...value, clientRequestId: request.current.id };
    try {
      let answer: Sent;
      if (session) answer = await api<Sent>("/api/contact", { method: "POST", csrfToken: session.csrfToken, body });
      else {
        const response = await fetch("/api/contact", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) })
          .catch(() => { throw new ApiError("We could not reach Matlao. Check your connection and try again.", 0, "connection_failed"); });
        const data = await response.json().catch(() => null) as (Sent & { message?: string | string[] }) | null;
        if (!response.ok) throw new Error(Array.isArray(data?.message) ? data!.message[0] : data?.message || "Your message could not be sent. Please try again.");
        answer = data as Sent;
      }
      setSent(answer); request.current = null; setMessage(""); setLink("");
      if (session) reload();
    } catch (error) { setIssue(error instanceof Error && !session ? error.message : errorText(error)); }
    finally { setBusy(false); }
  }

  return <div className="ct-page ct-narrow cm-page">
    <header className="ct-heading"><div>
      <span className="ct-eyebrow">Help</span>
      <h1>Contact Matlao</h1>
      <p>This form is the fastest way to reach us: your message goes straight to our team, and you can follow it below. We answer as soon as we can; busy times can take longer. To report a post, comment or profile, use <strong>Report</strong> on it.</p>
    </div></header>

    {sent ? <section className="cm-sent" aria-labelledby="cm-sent-title">
      <h2 id="cm-sent-title" ref={done} tabIndex={-1}>Message sent</h2>
      <p>Your reference is <strong className="cm-ref">{sent.reference}</strong>. Quote it if you write to us again.</p>
      <p>{sent.answerIn === "matlao" ? "We’ll answer here and in Activity, under Updates." : "We’ll answer by email. Check your spam folder if you don’t see it."}</p>
      <div className="ct-actions">
        <button className="ct-button ct-button-soft" type="button" onClick={() => setSent(null)}>Send another message</button>
        <Link className="ct-button ct-button-soft" href="/help/">Back to Help</Link>
      </div>
    </section> : status === "loading" ? <Loading text="Opening the form…" /> : <form className="cm-form" onSubmit={submit} noValidate={false}>
      <label className="ct-field">What is it about?
        <select id="cm-topic" required value={topic} onChange={e => setTopic(e.target.value)}>
          <option value="" disabled>Choose a topic</option>
          {CONTACT_TOPICS.map(t => <option key={t.key} value={t.key}>{topicForMember(t.key, shop)}</option>)}
        </select>
      </label>
      {topic === "safety" && <p className="cm-hint" role="note">If someone is in immediate danger, call 112 first.</p>}
      <label className="ct-field">What happened?
        <textarea id="cm-message" required rows={6} minLength={MESSAGE_MIN} maxLength={MESSAGE_MAX} value={message} onChange={e => setMessage(e.target.value)}
          aria-describedby="cm-message-note cm-needs" placeholder="What you were doing, what you expected and what happened instead" />
        <span id="cm-message-note" className="ct-field-note">At least {MESSAGE_MIN} characters. Never send your password or card number.</span>
      </label>
      <label className="ct-field">{shop ? "Link to the post, profile or order (optional)" : "Link to the post or profile (optional)"}
        <input type="text" inputMode="url" value={link} onChange={e => setLink(e.target.value)} placeholder="https://matlao.com/…" autoComplete="off" />
      </label>
      {!session && <>
        <label className="ct-field">Your email
          <input id="cm-email" type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} aria-describedby="cm-email-note" />
          <span id="cm-email-note" className="ct-field-note">We use it only to answer this message. Signed-in members get the answer in Matlao.</span>
        </label>
        <label className="ct-field">Your name (optional)
          <input type="text" autoComplete="name" maxLength={80} value={name} onChange={e => setName(e.target.value)} />
        </label>
      </>}
      {issue && <p className="cm-issue" role="alert">{issue}</p>}
      <div className="ct-actions">
        <button className="ct-button" type="submit" disabled={busy} aria-disabled={needs ? true : undefined} aria-describedby={needs ? "cm-needs" : undefined}>{busy ? "Sending…" : "Send message"}</button>
        {needs && !busy && <span id="cm-needs" className="ct-field-note cm-needs">{needs.text}</span>}
      </div>
      <p className="ct-field-note">Can’t use the form? Email and WhatsApp take longer to answer. Write to <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>, or message us on <a href={WHATSAPP_LINK} target="_blank" rel="noopener noreferrer">WhatsApp {WHATSAPP_NUMBER}<span className="sf-sr"> (opens in a new tab)</span></a> (messages only, no calls; answered 9am to 4pm, Monday to Friday). For privacy requests, see the <Link href="/privacy/">privacy notice</Link>.</p>
    </form>}

    {session && <section className="cm-mine" id="mine" aria-labelledby="cm-mine-title">
      <h2 id="cm-mine-title">Your messages</h2>
      {mine.error ? <Problem message={mine.error} retry={reload} /> : !mine.data ? <Loading text="Opening your messages…" />
        : !mine.data.items.length ? <p className="ct-field-note">Messages you send appear here with our answers.</p>
        : <ul className="cm-list">{mine.data.items.map(item => <li key={item.reference}>
          <div className="cm-row"><strong>{topicForMember(item.topic, shop)}</strong><span className={"cm-status cm-status-" + item.status}>{CONTACT_STATUS[item.status] ?? item.status}</span></div>
          <p className="ct-admin-meta">{item.reference} · sent {new Date(item.sentAt).toLocaleDateString()}</p>
          <p className="cm-text">{item.message}</p>
          {item.reply && <div className="cm-reply"><span className="ct-eyebrow">Matlao answered</span><p className="cm-text">{item.reply}</p></div>}
        </li>)}</ul>}
    </section>}
  </div>;
}
