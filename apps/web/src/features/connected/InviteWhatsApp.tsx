"use client";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { api, errorText } from "./api";
import { personalInvite, whatsAppUrl } from "./referral";
import { useResource } from "./resource";
import { useSession } from "./session";
import { viewerScope } from "./social-scope";
import { Loading, Problem } from "./Shell";
import { phoneExample, phoneHint } from "./phone-numbers";
import { whatsappDigits, whatsappLink } from "./whatsapp";
import "./invite-whatsapp.css";

/**
 * M-216: invite one person on WhatsApp by name and number, with words the member can change. The
 * member's own WhatsApp opens with the message in it; Matlao sends nothing and cannot see whether it
 * was sent. The person is kept in the contacts of the account in use, which nobody else reads.
 */
export const CONTACTS_PATH = "/api/me/contacts";
export type Contact = { id: string; name: string; number: string; lastInvitedAt: string; code: string | null };
/** What is being sent: the link, its single-use code if it has one, and whom to when already known. */
export type InviteDraft = { link: string; code: string | null; person?: { name: string; number: string } };

/** Matlao-managed accounts keep no contacts, and someone who only looks at an organisation saves none for it. */
export function keepsContacts(account: { managed?: boolean; role?: string }) { return account.managed !== true && account.role !== "viewer"; }

type Sent = { name: string; number: string; url: string };

export function WhatsAppInviteForm({ draft, onSent, onSaved, onClose, onAnother }: { draft: InviteDraft; onSent(name: string): void; onSaved?(): void; onClose(): void; onAnother?(): void }) {
  const { session } = useSession();
  const ids = useId();
  const first = useRef<HTMLInputElement>(null);
  const after = useRef<HTMLParagraphElement>(null);
  const [name, setName] = useState(draft.person?.name ?? "");
  const [number, setNumber] = useState(draft.person ? "+" + draft.person.number : "");
  const [own, setOwn] = useState<string | null>(null);
  const [wrong, setWrong] = useState<"name" | "number" | "message" | "">("");
  const [sent, setSent] = useState<Sent | null>(null);
  const [saving, setSaving] = useState<"busy" | "done" | "failed">("busy");
  const [issue, setIssue] = useState("");
  useEffect(() => { first.current?.focus(); }, []);
  useEffect(() => { if (sent) after.current?.focus(); }, [sent]);
  const keeps = session !== null && session !== undefined && keepsContacts(session.account);
  const country = session?.account.country ?? null;
  const message = own ?? personalInvite(name, draft.link, draft.code !== null);
  const hasLink = message.includes(draft.link);

  async function save(person: Sent) {
    if (!session || !keeps) return;
    setSaving("busy"); setIssue("");
    // keepalive: on a phone WhatsApp comes to the front at once and the page behind it may stop.
    try { await api<Contact>(CONTACTS_PATH, { method: "POST", csrfToken: session.csrfToken, keepalive: true, body: { name: person.name, number: person.number, ...(draft.code ? { code: draft.code } : {}) } }); setSaving("done"); onSaved?.(); }
    catch (error) { setSaving("failed"); setIssue(errorText(error)); }
  }

  function send(event: FormEvent) {
    event.preventDefault();
    if (sent) return;
    const digits = whatsappDigits(number, country);
    const missing = !name.trim() ? "name" : !digits ? "number" : !message.trim() ? "message" : "";
    setWrong(missing);
    if (missing) { document.getElementById(ids + missing)?.focus(); return; }
    const person = { name: name.trim(), number: "+" + digits, url: whatsappLink("https://wa.me/" + digits, message.trim()) };
    void save(person);
    // Opened in the same press: a browser blocks a window that opens later.
    window.open(person.url, "_blank", "noopener,noreferrer");
    setSent(person);
    onSent(person.name);
  }

  if (sent) return <div className="iw-form">
    <p ref={after} tabIndex={-1} className="iw-after"><strong>WhatsApp opens with your message for {sent.name}.</strong> Press send there: Matlao can’t send it for you. If it didn’t open, <a className="ct-text-link" href={sent.url} target="_blank" rel="noopener noreferrer">open WhatsApp</a>.</p>
    {keeps && <p role="status" className="ct-field-note">{saving === "busy" ? "Saving to your contacts…" : saving === "done" ? `${sent.name} is in your contacts.` : ""}</p>}
    {saving === "failed" && <Problem message={`${sent.name} was not saved to your contacts. ${issue}`} retry={() => void save(sent)} />}
    <div className="iw-actions">
      {onAnother && <button type="button" className="ct-button" onClick={onAnother}>Invite another person</button>}
      <button type="button" className="ct-button ct-button-soft" onClick={onClose}>Done</button>
    </div>
  </div>;

  return <form className="iw-form" noValidate onSubmit={send} aria-label="Invite someone on WhatsApp">
    <div className="iw-person">
      <label className="ct-field">Their name<input ref={first} id={ids + "name"} value={name} maxLength={80} autoComplete="off" aria-invalid={wrong === "name"} aria-describedby={wrong === "name" ? ids + "issue" : undefined} onChange={event => setName(event.target.value)} /></label>
      <label className="ct-field">Their WhatsApp number<input id={ids + "number"} type="tel" inputMode="tel" autoComplete="off" maxLength={40} placeholder={phoneExample(country) ?? "+44 7700 900123"} value={number} aria-invalid={wrong === "number"} aria-describedby={wrong === "number" ? ids + "issue" : undefined} onChange={event => setNumber(event.target.value)} /></label>
    </div>
    <label className="ct-field">Message<textarea id={ids + "message"} rows={6} maxLength={1000} value={message} aria-invalid={wrong === "message"} aria-describedby={wrong === "message" ? ids + "issue" : undefined} onChange={event => setOwn(event.target.value)} /></label>
    {!hasLink && <p className="iw-warning" role="note">Your message has no invite link, so {name.trim() || "this person"} can’t join from it. <button type="button" className="ct-text-button" onClick={() => setOwn(`${message.trim()} ${draft.link}`.trim())}>Add the link</button></p>}
    {wrong && <p className="ct-error-text" role="alert" id={ids + "issue"}>{wrong === "name" ? "Enter the person’s name." : wrong === "number" ? `Enter a number ${phoneHint(country)}.` : "Write a message."}</p>}
    <div className="iw-actions">
      <button type="submit" className="ct-button ct-invite-whatsapp">Open WhatsApp to send</button>
      <button type="button" className="ct-button ct-button-soft" onClick={onClose}>Cancel</button>
    </div>
    <p className="ct-field-note">{!keeps ? "You can’t save contacts for this account, so the name and number are not saved." : session?.account.kind === "organization" ? "The name and number are saved to this organisation’s contacts. Only its owners and editors see them." : "The name and number are saved to your contacts, which only you see."}</p>
    <a className="ct-text-link" href={whatsAppUrl(message)} target="_blank" rel="noopener noreferrer">Choose the person in WhatsApp instead<span className="sf-sr"> (opens WhatsApp, saves nobody)</span></a>
  </form>;
}

const dayText = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

/** The saved people, read only when opened. `revision` changes after somebody was saved. */
export function InviteContacts({ revision, onInvite, onRemoved }: { revision: number; onInvite?(contact: Contact, from: HTMLElement): void; onRemoved(): void }) {
  const [open, setOpen] = useState(false);
  return <div className="iw-contacts">
    <button type="button" className="ct-text-button" aria-expanded={open} aria-controls="invite-contacts" onClick={() => setOpen(value => !value)}>{open ? "Hide your contacts" : "Your contacts"}</button>
    <div id="invite-contacts">{open && <ContactList key={revision} onInvite={onInvite} onRemoved={onRemoved} />}</div>
  </div>;
}

type Page = { contacts: Contact[]; next: string | null };
function ContactList({ onInvite, onRemoved }: { onInvite?(contact: Contact, from: HTMLElement): void; onRemoved(): void }) {
  const { session } = useSession();
  const result = useResource<Page>(CONTACTS_PATH, viewerScope(session));
  const [more, setMore] = useState<Page[]>([]);
  const [gone, setGone] = useState<string[]>([]);
  const [asking, setAsking] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [said, setSaid] = useState("");
  const status = useRef<HTMLParagraphElement>(null);
  const question = useRef<HTMLElement>(null);
  // The question takes the focus, not a button, so a held Enter cannot answer it (M-213).
  useEffect(() => { if (asking) question.current?.focus(); }, [asking]);
  function keep() { const id = asking; setAsking(""); requestAnimationFrame(() => document.getElementById("remove-" + id)?.focus()); }
  if (result.error) return <Problem message={result.error} retry={result.reload} />;
  if (!result.data) return <Loading text="Opening your contacts…" />;
  const pages = [result.data, ...more];
  const people = pages.flatMap(page => page.contacts).filter(contact => !gone.includes(contact.id));
  const next = pages[pages.length - 1].next;
  async function showMore() {
    if (busy || !next) return;
    setBusy(true); setIssue("");
    // The last person shown may have been removed since, so the page after somebody still there is asked for.
    const from = people.length ? people[people.length - 1].id : null;
    try { const page = await api<Page>(CONTACTS_PATH + (from ? "?after=" + from : "")); setMore(current => [...current, page]); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  async function remove(contact: Contact) {
    if (busy || !session) return;
    setBusy(true); setIssue("");
    try {
      await api(CONTACTS_PATH + "/" + contact.id, { method: "DELETE", csrfToken: session.csrfToken });
      setGone(current => [...current, contact.id]); setAsking(""); setSaid(`${contact.name} was removed.`); status.current?.focus(); onRemoved();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <>
    <p role="status" ref={status} tabIndex={-1} className="ct-field-note">{said || (people.length || next ? "" : "Nobody yet. People you invite on WhatsApp by name and number are kept here.")}</p>
    {issue && <Problem message={issue} />}
    {people.length > 0 && <ul className="iw-people" aria-label="Your contacts">{people.map(contact => <li key={contact.id}>
      <div><strong>{contact.name}</strong><small>+{contact.number} · Invited {dayText(contact.lastInvitedAt)}</small></div>
      <span className="ct-invite-row-actions">{asking === contact.id ? <>
        <strong ref={question} tabIndex={-1}>Remove {contact.name}?</strong>
        <button type="button" className="ct-text-button" disabled={busy} onClick={() => void remove(contact)}>{busy ? "Removing…" : "Yes, remove"}<span className="sf-sr"> {contact.name}</span></button>
        <button type="button" className="ct-text-button" disabled={busy} onClick={keep}>Keep</button>
      </> : <>
        {onInvite && <button type="button" className="ct-text-button" onClick={event => onInvite(contact, event.currentTarget)}>Invite again<span className="sf-sr">: {contact.name}</span></button>}
        <button type="button" id={"remove-" + contact.id} className="ct-text-button" onClick={() => { setSaid(""); setAsking(contact.id); }}>Remove<span className="sf-sr"> {contact.name}</span></button>
      </>}</span>
    </li>)}</ul>}
    {next && <button type="button" className="ct-text-button" disabled={busy} onClick={() => void showMore()}>{busy ? "Opening…" : "Show more"}</button>}
  </>;
}
