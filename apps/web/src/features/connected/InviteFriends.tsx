"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import Icon from "@/components/Icon";
import { api, ApiError, errorText } from "./api";
import { useSession } from "./session";
import { Loading, Problem } from "./Shell";
import { InviteContacts, WhatsAppInviteForm, type Contact, keepsContacts, type InviteDraft } from "./InviteWhatsApp";
import { CODES_SHOWN, freeCodes, hideNudge, unusedCodeText, invitePanelText, orderedCodes, type InvitePeriod, inviteMessage, joinLink, nudgeHidden, postInviteMessage, setReferralKey, whatsAppUrl, withReferral } from "./referral";

/**
 * Invites made easy to find and send (M-090). The same data drives the account page panel,
 * the account menu and header, the feed and profile cards and the after-publish card.
 * While Matlao is invite-only (M-066) each code lets one person join; when sign-up is open,
 * the member's own link is the invite.
 */
export type Invites = { inviteOnly: boolean; codes: { code: string; status: "available" | "used" | "revoked"; sent?: boolean; sentTo?: string | null }[]; referralKey: string | null; brought: number; perMonth?: number; period?: InvitePeriod; nextInvitesAt?: string | null };

const dayMonth = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "long", timeZone: "UTC" });

// One shared copy per signed-in account, so the header, menu and cards make a single request.
const store: { scope: string; data: Invites | null; loading: boolean; /** Why there is nothing, for the panel to say; "none" when this account has no invites. */ issue: string; listeners: Set<() => void> } = { scope: "", data: null, loading: false, issue: "", listeners: new Set() };
function emit() { for (const listener of store.listeners) listener(); }
async function loadInvites(scope: string) {
  if (store.loading && store.scope === scope) return;
  store.scope = scope; store.loading = true; store.issue = ""; emit();
  try { const data = await api<Invites>("/api/invites"); if (store.scope === scope) { store.data = data; setReferralKey(scope, data.referralKey); } }
  // The menu and cards leave invites out after a failed read; the panel on the account page says it.
  catch (error) { if (store.scope === scope) store.issue = error instanceof ApiError && error.status === 403 ? "none" : errorText(error); }
  finally { if (store.scope === scope) { store.loading = false; emit(); } }
}

/** A code just sent to somebody is not offered again; the next page load reads it from the contacts. */
function markSent(code: string, name: string) {
  if (!store.data) return;
  store.data = { ...store.data, codes: store.data.codes.map(item => item.code === code ? { ...item, sentTo: name } : item) };
  emit();
}

/** The signed-in member's invites, or null for guests, curated accounts and until loaded. */
export function useInvites(): { data: Invites | null; issue: string; retry(): void } {
  const { session } = useSession();
  const scope = session && !session.account.managed ? session.account.id : "";
  const [, render] = useState(0);
  useEffect(() => {
    const listener = () => render(n => n + 1);
    store.listeners.add(listener);
    if (scope && (store.scope !== scope || (!store.data && !store.loading))) { store.data = null; void loadInvites(scope); }
    return () => { store.listeners.delete(listener); };
  }, [scope]);
  const mine = Boolean(scope) && store.scope === scope;
  return { data: mine ? store.data : null, issue: mine ? store.issue : "", retry: () => { if (scope) void loadInvites(scope); } };
}

/** What the member can send right now: the first code nobody was sent, or their own link when sign-up is open. */
export function nextInvite(data: Invites | null | undefined, origin: string) {
  if (!data) return null;
  if (data.inviteOnly) {
    const free = freeCodes(data.codes);
    return free.length ? { link: joinLink(origin, { code: free[0].code, ref: data.referralKey }), code: free[0].code, single: true, left: free.length } : null;
  }
  return data.referralKey ? { link: joinLink(origin, { ref: data.referralKey }), code: null, single: false, left: null } : null;
}

export function invitesLeftText(left: number | null) {
  return left === null ? "Share your invite link" : left === 1 ? "1 invite left" : left + " invites left";
}

/** Copy, with a select-it-yourself fallback where the clipboard is blocked. */
export function useCopy() {
  const [copied, setCopied] = useState("");
  const [manual, setManual] = useState("");
  async function copy(text: string, id = text) {
    setManual("");
    try { await navigator.clipboard.writeText(text); setCopied(id); setTimeout(() => setCopied(current => current === id ? "" : current), 2500); }
    catch { setManual(text); }
  }
  return { copied, manual, copy };
}

/** `onWhatsApp` opens the form for a name and number (M-216); without it WhatsApp asks who it is for. */
function SendButtons({ link, message, label, primary = false, onWhatsApp }: { link: string; message: string; label: string; primary?: boolean; onWhatsApp?(from: HTMLElement): void }) {
  const { copied, manual, copy } = useCopy();
  const [canShare, setCanShare] = useState(false);
  useEffect(() => setCanShare(typeof navigator !== "undefined" && typeof navigator.share === "function"), []);
  async function share() {
    try { await navigator.share({ title: "Join me on Matlao", text: message.replace(link, "").trim(), url: link }); }
    catch (error) { if (!(error instanceof Error && error.name === "AbortError")) void copy(link); }
  }
  return <>
    <div className="ct-invite-send" role="group" aria-label={label}>
      {onWhatsApp ? <button type="button" className={"ct-button ct-invite-whatsapp" + (primary ? "" : " ct-button-soft")} onClick={event => onWhatsApp(event.currentTarget)}><WhatsAppGlyph />Invite on WhatsApp</button>
      : <a className={"ct-button ct-invite-whatsapp" + (primary ? "" : " ct-button-soft")} href={whatsAppUrl(message)} target="_blank" rel="noopener noreferrer"><WhatsAppGlyph />WhatsApp<span className="sf-sr"> (opens WhatsApp)</span></a>}
      {canShare && <button type="button" className="ct-button ct-button-soft" onClick={() => void share()}>Share…</button>}
      <button type="button" className="ct-button ct-button-soft" onClick={() => void copy(link)}>{copied === link ? <><Icon name="check" size={16} />Copied</> : "Copy link"}</button>
    </div>
    {manual && <label className="ct-field ct-invite-manual">Copying is blocked here. Select the link to copy it<input readOnly value={manual} onFocus={event => event.target.select()} /></label>}
  </>;
}

function WhatsAppGlyph() {
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2c-1.5 0-3-.4-4.3-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2c0 1.3.9 2.5 1 2.7.1.2 1.8 2.8 4.4 3.9 1.6.7 2.3.8 3.1.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z" /></svg>;
}

/** Account page: the full invite panel, near the top. */
export function InvitePanel() {
  const invites = useInvites();
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(location.origin), []);
  const { copied, manual, copy } = useCopy();
  const { session } = useSession();
  const [allCodes, setAllCodes] = useState(false);
  // One form at a time; `n` gives each its own fields, and focus goes back to the button that opened it.
  const [sending, setSending] = useState<{ n: number; draft: InviteDraft } | null>(null);
  const [contacts, setContacts] = useState(0);
  const [none, setNone] = useState("");
  const opener = useRef<HTMLElement | null>(null);
  const panel = useRef<HTMLHeadingElement>(null);
  const data = invites.data;
  if (!session || session.account.managed || invites.issue === "none") return null;
  // Drawn at once, so that a link to #invite has somewhere to arrive (M-222).
  if (!data || !origin) return <section className="ct-invite-panel" id="invite" aria-labelledby="invite-heading">
    <div className="ct-invite-intro">
      <span className="ct-invite-badge" aria-hidden="true"><Icon name="gift" size={22} /></span>
      <div><span className="ct-eyebrow">Invite friends</span><h2 id="invite-heading" ref={panel} tabIndex={-1}>Bring the people whose style you love</h2></div>
    </div>
    {invites.issue && !data ? <Problem message={invites.issue} retry={invites.retry} /> : <Loading text="Opening your invites…" />}
  </section>;
  const next = nextInvite(data, origin);
  const left = data.inviteOnly ? freeCodes(data.codes).length : null;
  const listed = session !== null && keepsContacts(session.account);
  const waiting = data.inviteOnly && data.codes.some(item => item.status === "available" && (item.sent || item.sentTo));
  function write(draft: InviteDraft, from?: HTMLElement) {
    if (from) opener.current = from;
    setNone(""); setSending(current => ({ n: (current?.n ?? 0) + 1, draft }));
  }
  function close() {
    setSending(null);
    requestAnimationFrame(() => (opener.current?.isConnected ? opener.current : panel.current)?.focus());
  }
  /** The same person keeps the code they were sent, while nobody has joined with it. */
  function again(contact: Contact, from: HTMLElement) {
    const person = { name: contact.name, number: contact.number };
    if (data?.inviteOnly && contact.code) write({ link: joinLink(origin, { code: contact.code, ref: data.referralKey }), code: contact.code, person }, from);
    else if (next) write({ link: next.link, code: next.code, person }, from);
    else setNone(`You have no invite left for ${contact.name} right now.`);
  }
  return <section className="ct-invite-panel" id="invite" aria-labelledby="invite-heading">
    <div className="ct-invite-intro">
      <span className="ct-invite-badge" aria-hidden="true"><Icon name="gift" size={22} /></span>
      <div>
        <span className="ct-eyebrow">Invite friends</span>
        <h2 id="invite-heading" ref={panel} tabIndex={-1}>Bring the people whose style you love</h2>
        <p>{invitePanelText(data.inviteOnly, data.perMonth ?? 3, data.period)}</p>
      </div>
    </div>
    <dl className="ct-invite-stats">
      {left !== null && <div><dt>Invites left</dt><dd>{left}</dd></div>}
      <div><dt>Joined from your invites</dt><dd>{data.brought}</dd></div>
    </dl>
    {sending ? <WhatsAppInviteForm key={sending.n} draft={sending.draft} onClose={close}
      onSent={name => { if (sending.draft.code) markSent(sending.draft.code, name); }} onSaved={() => setContacts(n => n + 1)}
      onAnother={next ? () => write({ link: next.link, code: next.code }) : undefined} />
    : next ? <SendButtons link={next.link} message={inviteMessage(next.link, next.single)} label="Send an invite" primary onWhatsApp={from => write({ link: next.link, code: next.code }, from)} />
    : <p className="ct-muted">{waiting ? "Every invite you have is with someone." + (listed && data.codes.some(item => item.status === "available" && item.sentTo) ? " Remove a contact below to give theirs to somebody else." : "") : "You have used all your invites for now. Thank you for bringing people in."}{data.nextInvitesAt ? ` New invites arrive ${data.period === "day" ? "tomorrow" : "on " + dayMonth(data.nextInvitesAt)}.` : ""}</p>}
    <p role="status" className="ct-field-note">{none}</p>
    {session && listed && <InviteContacts key={session?.account.id} revision={contacts} onInvite={again} onRemoved={() => { if (session) void loadInvites(session.account.id); }} />}
    {data.inviteOnly && data.codes.length > 0 && <ul className="ct-invite-codes" id="invite-codes" aria-label="Your invite codes">
      {(allCodes ? orderedCodes(data.codes) : orderedCodes(data.codes).slice(0, CODES_SHOWN)).map(item => {
        const link = joinLink(origin, { code: item.code });
        const sent = item.sent || Boolean(item.sentTo);
        return <li key={item.code} data-status={item.status}>
          <code>{item.code}</code>
          <span className="ct-invite-status">{item.status === "available" ? unusedCodeText(item) : item.status === "used" ? "Joined" : "Withdrawn"}</span>
          {item.status === "available" && <span className="ct-invite-row-actions">
            {!sent && <button type="button" className="ct-text-button" onClick={event => write({ link, code: item.code }, event.currentTarget)}>WhatsApp<span className="sf-sr"> invite {item.code}</span></button>}
            <button type="button" className="ct-text-button" onClick={() => void copy(link)}>{copied === link ? "Copied" : "Copy link"}<span className="sf-sr"> for {item.code}</span></button>
          </span>}
        </li>;
      })}
    </ul>}
    {data.inviteOnly && data.codes.length > CODES_SHOWN && <button type="button" className="ct-text-button ct-invite-more" aria-expanded={allCodes} aria-controls="invite-codes" onClick={() => setAllCodes(value => !value)}>
      {allCodes ? "Show fewer codes" : `Show all ${data.codes.length} codes`}</button>}
    {manual && <label className="ct-field ct-invite-manual">Copying is blocked here. Select the link to copy it<input readOnly value={manual} onFocus={event => event.target.select()} /></label>}
    <p className="ct-field-note">Your link only tells Matlao that a new member came from you. Their account is their own.</p>
  </section>;
}

/**
 * A short invite card for the feed, your profile and right after you publish. Hidden for 14 days
 * on this device when dismissed; never shown when there is nothing left to send.
 */
export function InviteNudge({ place, postUrl }: { place: "feed" | "profile" | "published"; postUrl?: string }) {
  const invites = useInvites();
  const [origin, setOrigin] = useState("");
  const [hidden, setHidden] = useState(true);
  useEffect(() => { setOrigin(location.origin); setHidden(place !== "published" && nudgeHidden(place)); }, [place]);
  const next = nextInvite(invites.data, origin);
  if (hidden || !origin || (!next && place !== "published")) return null;
  const shared = postUrl ? withReferral(postUrl, invites.data?.referralKey ?? null) : null;
  const heading = place === "published" ? "Your post is live. Send it to friends" : "Invite a friend to Matlao";
  const text = place === "published"
    ? (next ? "Share your post on WhatsApp with your invite, so friends can join and follow you." : "Share your post on WhatsApp so friends can see it.")
    : (next?.single ? `You have ${invitesLeftText(next.left)}. Each one lets one person join.` : "Send your invite link. You'll see here when friends join.");
  const message = place === "published" && shared ? postInviteMessage(shared, next?.link ?? null) : inviteMessage(next!.link, next!.single);
  return <aside className="ct-invite-nudge" data-place={place} aria-label={heading}>
    <span className="ct-invite-badge" aria-hidden="true"><Icon name="gift" size={20} /></span>
    <div className="ct-invite-nudge-body">
      <strong>{heading}</strong>
      <p>{text}</p>
      <SendButtons link={place === "published" && shared ? shared : next!.link} message={message} label={heading} />
      {place !== "published" && <Link className="ct-text-link" href="/account/#invite">See your invites</Link>}
    </div>
    <button type="button" className="ct-invite-dismiss" aria-label="Hide this for 14 days" title="Hide for 14 days" onClick={() => { if (place !== "published") hideNudge(place); setHidden(true); }}><Icon name="x" size={18} /></button>
  </aside>;
}

/** Account menu entry, with how many invites are left. */
export function InviteMenuItem() {
  const invites = useInvites();
  const next = nextInvite(invites.data, "");
  if (!invites.data) return null;
  return <Link href="/account/#invite" className="mn-invite-item"><Icon name="gift" size={19} />Invite friends{next?.left ? <span className="mn-count">{next.left}</span> : null}</Link>;
}

/** Header button beside Create, on wider screens. Gone once every invite is used. */
export function InviteHeaderButton() {
  const invites = useInvites();
  const next = nextInvite(invites.data, "");
  if (!next) return null;
  return <Link className="mn-invite-link" href="/account/#invite" title={invitesLeftText(next.left)} aria-label={"Invite friends, " + invitesLeftText(next.left)}><Icon name="gift" size={19} /><span>Invite</span>{next.left ? <span className="mn-count" aria-hidden="true">{next.left}</span> : null}</Link>;
}

/** On your own post page, right after Studio publishes it: share the post with an invite (M-090). */
export function JustPublished({ postId }: { postId: string }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    try { if (sessionStorage.getItem("matlao.just-posted") === postId) { sessionStorage.removeItem("matlao.just-posted"); setShow(true); } }
    catch { /* No storage: no card. */ }
  }, [postId]);
  if (!show) return null;
  return <InviteNudge place="published" postUrl={location.origin + "/post/?id=" + encodeURIComponent(postId)} />;
}
