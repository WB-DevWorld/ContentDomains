"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { NumberBox } from "./number-box";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { useSession } from "./session";
import { PlanHint } from "./plan-hint";
import { QuickQuestion } from "./QuickQuestion";
import { ProfileToOrganization } from "./ProfileToOrganization";
import { endOrganizationTrip, leaveForOrganization } from "./organization-trip";
import { OrganizationTypeBadge, type OrganizationType } from "./OrganizationBanner";

// Organisation accounts (M-027, M-028). Organisations and roles come from AccessLobby and
// are rechecked live. The owner states the organisation's kind and what it does. Kinds are
// AccessLobby's ten shared kinds (its ADR 023, accepted by the owner), shown as
// self-described, never as verified.
type Listed = { id: string; name: string; role: "owner" | "administrator" | "member"; accountId: string | null; type: OrganizationType | null; canOpen: boolean; suspended?: boolean };
/** Which organisation the person shares with Matlao, once AccessLobby lets them choose. */
type Choice = { state: "not_chosen" | "chosen" | "none" | "ended"; url: string | null };
const CHOICE: Record<Choice["state"], { text: string; action: string }> = {
  not_chosen: { text: "Make an organisation in AccessLobby, or choose one you already have, and share it with Matlao. Then you come back here.", action: "Make or choose an organisation" },
  chosen: { text: "Matlao sees only the organisation you chose to share, one at a time.", action: "Share or make a different one" },
  none: { text: "You chose not to share an organisation with Matlao.", action: "Make or choose one" },
  ended: { text: "The organisation you shared with Matlao is no longer available to you.", action: "Make or choose another one" },
};
const ROLE: Record<Listed["role"], string> = { owner: "Owner", administrator: "Administrator", member: "Member" };
export const ORGANIZATION_TYPES: { value: string; label: string }[] = [
  { value: "business", label: "Business or company" },
  { value: "sole_proprietor", label: "Just me, such as an independent hairdresser" },
  { value: "nonprofit", label: "Charity, NGO or nonprofit" },
  { value: "educational_institution", label: "School or training centre" },
  { value: "association", label: "Professional or trade association" },
  { value: "cooperative", label: "Cooperative of producers or traders" },
  { value: "community_organization", label: "Local community group" },
  { value: "government_institution", label: "Government body or public agency" },
  { value: "project_organization", label: "Temporary project or initiative" },
  { value: "informal_group", label: "Small team without incorporation" },
];

/** On the account page: open an AccessLobby organisation, or set its type as its owner. */
export function OrganizationsPanel() {
  const { session } = useSession();
  const enabled = session?.capabilities.organizations === true;
  const inside = session?.account.kind === "organization";
  const list = useResource<{ enabled: boolean; choice?: Choice | null; organizations: Listed[] }>(enabled && !inside ? "/api/auth/organizations" : null, session?.user.id ?? "public");
  const [busy, setBusy] = useState("");
  const [issue, setIssue] = useState("");
  const [moving, setMoving] = useState("");
  const choice = list.data?.choice ?? null;
  // Settings reads the same address, so this adds no request.
  const createUrl = useResource<{ organizationsUrl?: string | null }>(enabled && !inside ? "/api/account/links" : null).data?.organizationsUrl;
  // Read the list again when the person comes back to this page: from another tab, or with Back.
  const { reload } = list;
  const choosing = Boolean(choice?.url || createUrl);
  useEffect(() => {
    if (!choosing) return;
    const back = () => { endOrganizationTrip(); reload(); };
    const restored = (event: PageTransitionEvent) => { if (event.persisted) back(); };
    addEventListener("focus", back);
    addEventListener("pageshow", restored);
    return () => { removeEventListener("focus", back); removeEventListener("pageshow", restored); };
  }, [choosing, reload]);
  if (!session || !enabled) return null;
  if (inside) return session.capabilities.organizationManagement ? <><OrganizationTypeForm /><TeamSeats /><QuickQuestion placement="business" /></> : null;
  async function open(id: string) {
    if (!session || busy) return;
    setBusy(id); setIssue("");
    try { await api("/api/auth/organizations/open", { method: "POST", csrfToken: session.csrfToken, body: { organizationId: id } }); location.replace("/account/"); }
    catch (error) { setIssue(errorText(error)); setBusy(""); }
  }
  const items = list.data?.organizations ?? [];
  return <section className="ct-form-section" id="organizations" aria-labelledby="organizations-heading"><h2 id="organizations-heading">Your organisations</h2>
    <p className="ct-field-note">A salon, business, school or team can have a page of its own, with its own posts, services, reviews and plan, and several people can look after it. You keep your personal profile. If you work under your own name, you don’t need one.</p>
    <p className="ct-field-note">A new organisation starts with an empty page, and what you posted as yourself stays on your own profile. If this profile has been your business until now, you can make it the organisation’s page instead.</p>
    {list.loading && !list.data ? <p className="ct-muted">Checking AccessLobby…</p> : list.error ? <p className="ct-error-text" role="alert">{list.error}<PlanHint message={list.error} /></p> : <>
      {choice ? <p className="ct-field-note">{choice.state === "not_chosen" && !choice.url ? "Making or choosing an organisation isn’t available at the moment. Try again later." : CHOICE[choice.state].text}{choice.url && <> <a className={choice.state === "not_chosen" || choice.state === "ended" ? "ct-button ct-button-soft" : "ct-text-link"} href={choice.url} onClick={event => { if (!(event.ctrlKey || event.metaKey || event.shiftKey)) leaveForOrganization(); }}>{CHOICE[choice.state].action}<span className="sf-sr"> (opens AccessLobby)</span></a></>}</p>
        : !items.length && <p className="ct-muted">AccessLobby lists no organisation for you.</p>}
      {items.length > 0 && <ul className="ct-moderation-list">{items.map(item => <li key={item.id}>
        <strong>{item.name}</strong>{item.type && <> <OrganizationTypeBadge type={item.type} /></>}
        <p className="ct-field-note">{ROLE[item.role]}{!item.accountId ? " · not on Matlao yet" : ""}</p>
        {moving === item.id ? null : item.canOpen ? <button className="ct-button ct-button-soft" type="button" disabled={Boolean(busy)} onClick={() => void open(item.id)}>{busy === item.id ? "Opening…" : item.accountId ? "Act for this organisation" : "Bring this organisation to Matlao"}</button>
          : item.suspended ? <small className="ct-field-note">Suspended in AccessLobby, so nobody can act for it now.</small>
          : <small className="ct-field-note">An owner or administrator must bring it to Matlao first.</small>}
        {item.role === "owner" && item.canOpen && (moving === item.id ? <ProfileToOrganization id={item.id} name={item.name} onClose={() => { setMoving(""); requestAnimationFrame(() => document.getElementById("move-" + item.id)?.focus()); }} />
          : <> <button className="ct-text-button" id={"move-" + item.id} type="button" disabled={Boolean(busy)} onClick={() => { setIssue(""); setMoving(item.id); }}>Use my profile as its page<span className="sf-sr">: {item.name}</span></button></>)}
      </li>)}</ul>}
      {!choice && createUrl && <p className="ct-field-note">{items.length ? "Need another one?" : "No organisation yet?"} <a className="ct-text-link" href={createUrl} target="_blank" rel="noopener noreferrer">Create one in AccessLobby<span className="sf-sr"> (opens AccessLobby)</span></a> and share it with Matlao, then come back here. Matlao sees one at a time.</p>}</>}
    {issue && <p className="ct-error-text" role="alert">{issue}<PlanHint message={issue} /></p>}
  </section>;
}

function OrganizationTypeForm() {
  const { session, refresh } = useSession();
  const current = session?.account.organizationType ?? null;
  const [type, setType] = useState(current?.type ?? "");
  const [category, setCategory] = useState(current?.businessCategory ?? "");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [receipt, setReceipt] = useState("");
  const categoryText = category.trim();
  const valid = (Boolean(type) || categoryText.length >= 2) && (categoryText.length === 0 || categoryText.length >= 2);
  async function save() {
    if (!session || busy || !valid) return;
    setBusy(true); setIssue(""); setReceipt("");
    try {
      await api("/api/auth/organization-type", { method: "PUT", csrfToken: session.csrfToken, body: { type: type || null, businessCategory: categoryText || null } });
      setReceipt("Saved. Your profile shows this as self-described.");
      refresh();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <section className="ct-form-section"><h2>About this organisation</h2>
    <p className="ct-field-note">Say what kind of organisation this is and what it does. Your profile shows it as self-described; Matlao does not verify it.</p>
    <label>Kind of organisation <select value={type} onChange={event => setType(event.target.value)}><option value="">Not stated</option>{ORGANIZATION_TYPES.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
    <label>What it does <input value={category} maxLength={80} placeholder="For example, hair salon" onChange={event => setCategory(event.target.value)} /></label>
    <p><button className="ct-button" type="button" disabled={busy || !valid} onClick={() => void save()}>{busy ? "Saving…" : "Save"}</button></p>
    {receipt && <p className="ct-field-note" role="status">{receipt}</p>}
    {issue && <p className="ct-error-text" role="alert">{issue}<PlanHint message={issue} /></p>}
  </section>;
}

type ExtraSeats = { onSale: boolean; reason: string | null; seatMinor: number; currency: string; terms: number[]; maximum: number; balanceMinor: number; lots: { id: string; seats: number; until: string }[]; graceUntil: string | null };
type Seats = { limit: number; used: number; people: { id: string; name: string; role: "owner" | "editor" | "viewer"; you: boolean }[]; extra?: ExtraSeats | null };
const SEAT_ROLE: Record<Seats["people"][number]["role"], string> = { owner: "Owner", editor: "Administrator", viewer: "Member" };

/** Who acts for the organisation in Matlao, and freeing a seat, for its owners (M-146). */
function TeamSeats() {
  const { session } = useSession();
  const seats = useResource<Seats>("/api/auth/organization-seats", session?.account.id ?? "guest");
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");
  const [issue, setIssue] = useState("");
  const result = useRef<HTMLParagraphElement>(null);
  async function free(person: Seats["people"][number]) {
    if (!session || busy) return;
    setBusy(person.id); setIssue(""); setNote("");
    try {
      await api("/api/auth/organization-seats/" + person.id, { method: "DELETE", csrfToken: session.csrfToken });
      setNote(`${person.name} no longer has a seat.`);
      seats.reload();
      // The pressed button goes away with its row, so the result takes the focus.
      requestAnimationFrame(() => result.current?.focus());
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(""); }
  }
  const data = seats.data;
  return <section className="ct-form-section" aria-labelledby="team-seats"><h2 id="team-seats">Team seats</h2>
    <p className="ct-field-note">Everyone who has opened this organisation in Matlao uses one seat. To add someone, invite them to the organisation in AccessLobby; they then open it from their own Matlao account.</p>
    {seats.error ? <p className="ct-error-text" role="alert">{seats.error} <button type="button" className="ct-text-button" onClick={seats.reload}>Try again</button></p> : !data ? <p className="ct-muted">Opening your team…</p> : <>
      <p><strong>{data.used} of {data.limit} {data.limit === 1 ? "seat" : "seats"} used</strong>{data.used >= data.limit && <> · <Link className="ct-text-link" href="/plans/">See plans with more seats</Link></>}</p>
      {data.used > data.limit && <p className="ct-field-note">{data.extra?.graceUntil ? `Some of your extra seats have ended. ${data.extra.onSale ? "Buy seats or free some" : "Free some seats or choose a bigger plan"} by ${seatDay(data.extra.graceUntil)}, or the last people to join will lose their seat.` : "Everyone here keeps their seat. Nobody new can join until there is room."}</p>}
      <ul className="ct-settings-list ct-seat-list">{data.people.map(person => <li key={person.id}>
        <div><strong>{person.name}</strong><small>{SEAT_ROLE[person.role]}{person.you ? " · you" : ""}</small></div>
        {!person.you && <button type="button" className="ct-text-button" disabled={Boolean(busy)} onClick={() => void free(person)}>{busy === person.id ? "Freeing…" : "Free up seat"}<span className="sf-sr"> held by {person.name}</span></button>}
      </li>)}</ul>
      {data.people.length > 1 && <p className="ct-field-note">Freeing a seat stops that person acting for the organisation now. To keep them out, remove them in AccessLobby too. An owner can always come back.</p>}
      {data.extra && <ExtraTeamSeats extra={data.extra} onBought={message => { setIssue(""); setNote(message); seats.reload(); requestAnimationFrame(() => result.current?.focus()); }} onProblem={seats.reload} />}
    </>}
    <p ref={result} tabIndex={-1} role="status" className="ct-field-note">{note}</p>
    {issue && <p className="ct-error-text" role="alert">{issue}</p>}
  </section>;
}

const seatDay = (value: string) => new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Accra" });
const seatCount = (count: number) => `${count} extra ${count === 1 ? "seat" : "seats"}`;

/** Seats on top of the plan's, paid from the organisation's wallet (M-156). Shown once they are on sale or paid for. */
function ExtraTeamSeats({ extra, onBought, onProblem }: { extra: ExtraSeats; onBought: (message: string) => void; onProblem: () => void }) {
  const { session } = useSession();
  // Closed, buying new seats, or keeping paid ones for longer. The id is this one payment's: trying again after a lost answer never pays twice.
  const [form, setForm] = useState<{ id: string; keep: ExtraSeats["lots"][number] | null; seats: string; months: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const money = (minor: number) => `${extra.currency} ${(minor / 100).toFixed(2)}`;
  const start = (keep: ExtraSeats["lots"][number] | null) => { setIssue(""); setForm({ id: crypto.randomUUID(), keep, seats: "1", months: 1 }); requestAnimationFrame(() => heading.current?.focus()); };
  const change = (part: { seats?: string; months?: number }) => { setIssue(""); setForm(now => now && { ...now, ...part, id: crypto.randomUUID() }); };
  const seats = form ? form.keep?.seats ?? Number(form.seats) : 0;
  const valid = Number.isInteger(seats) && seats >= 1 && seats <= extra.maximum;
  const total = form && valid ? extra.seatMinor * seats * form.months : 0;
  const short = total > extra.balanceMinor;
  async function pay() {
    if (!session || !form || !valid || (short && !issue) || busy) return;
    setBusy(true); setIssue("");
    try {
      const done = await api<{ message: string }>("/api/billing/extra-seats", { method: "POST", csrfToken: session.csrfToken, body: { id: form.id, months: form.months, totalMinor: total, ...(form.keep ? { renews: form.keep.id } : { seats }) } });
      setForm(null);
      onBought(done.message);
    } catch (error) {
      setIssue(errorText(error));
      // The answer may be lost after paying, or the price may have changed: show what is true now.
      onProblem();
    } finally { setBusy(false); }
  }
  function cancel() { setForm(null); setIssue(""); requestAnimationFrame(() => title.current?.focus()); }
  // Not on sale and nothing paid for: only the note above about seats that ended.
  if (!extra.onSale && !extra.lots.length) return null;
  return <div className="ct-extra-seats">
    <h3 ref={title} tabIndex={-1}>Extra seats</h3>
    {extra.lots.length > 0 && <ul className="ct-settings-list ct-seat-list">{extra.lots.map(lot => <li key={lot.id}>
      <div><strong>{seatCount(lot.seats)}</strong><small>Paid until {seatDay(lot.until)}</small></div>
      {extra.onSale && <button type="button" className="ct-text-button" disabled={busy} onClick={() => start(lot)}>Keep for longer<span className="sf-sr">: {seatCount(lot.seats)} paid until {seatDay(lot.until)}</span></button>}
    </li>)}</ul>}
    {!extra.onSale ? extra.lots.length > 0 && <p className="ct-field-note">{extra.reason}</p> : !form ? <>
      <p className="ct-field-note">{money(extra.seatMinor)} a month for each seat, on top of your plan’s seats.</p>
      <p><button type="button" className="ct-button ct-button-soft" onClick={() => start(null)}>Add extra seats</button></p>
    </> : <form onSubmit={event => { event.preventDefault(); void pay(); }}>
      <h4 ref={heading} tabIndex={-1}>{form.keep ? `Keep ${seatCount(form.keep.seats)} for longer` : "Add extra seats"}</h4>
      <div className="ct-inline-fields">
        {!form.keep && <label className="ct-field">How many seats<NumberBox min={1} max={extra.maximum} value={form.seats} onText={value => change({ seats: value })} /></label>}
        <label className="ct-field">For how long<select value={form.months} onChange={event => change({ months: Number(event.target.value) })}>{extra.terms.map(term => <option key={term} value={term}>{term === 1 ? "1 month" : `${term} months`}</option>)}</select></label>
      </div>
      {!valid ? <p className="ct-field-note">Choose 1 to {extra.maximum} seats.</p> : <p><strong>{money(total)}</strong> from your organisation’s wallet, which has {money(extra.balanceMinor)}.</p>}
      {valid && short && !issue && <p className="ct-field-note">You need {money(total - extra.balanceMinor)} more. <Link className="ct-text-link" href="/wallet/">Add money to the wallet</Link></p>}
      <p className="ct-field-note">{form.keep ? `The new time starts when these seats end, on ${seatDay(form.keep.until)}. ` : ""}Nothing renews by itself, and wallet payments are not refunded. If seats end while your team needs them, the last people to join lose their seat after 3 days.</p>
      <div className="ct-inline-form">
        <button type="submit" className="ct-button" disabled={busy || !valid || (short && !issue)}>{busy ? "Paying…" : valid ? `Pay ${money(total)}` : "Pay"}</button>
        <button type="button" className="ct-button ct-button-soft" disabled={busy} onClick={cancel}>Cancel</button>
      </div>
      {issue && <p className="ct-error-text" role="alert">{issue}</p>}
    </form>}
  </div>;
}
