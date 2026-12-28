"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { NumberBox } from "./number-box";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { viewerScope } from "./social-scope";
import { Loading, Problem } from "./Shell";
import { useCopy } from "./InviteFriends";
import { WhatsAppInviteForm } from "./InviteWhatsApp";
import { joinLink, unusedCodeText } from "./referral";

// Admin › Invites (M-090): where new members came from and who brought them. Counts only:
// nothing is paid or granted for an invite until the owner sets reward rules.
type Report = {
  days: number;
  totals: { invite: number; memberLink: number; campaign: number; direct: number };
  campaigns: { source: string; medium: string | null; campaign: string | null; joined: number; posted: number }[];
  inviters: { accountId: string; displayName: string; codes: number; codesUsed: number; brought: number; viaLink: number; posted: number }[];
  recent: { createdAt: string; displayName: string; via: string; referrer: string | null; source: string | null; campaign: string | null; landingPath: string | null }[];
};
const VIA: Record<string, string> = { invite: "Invite code", member_link: "Member's link", campaign: "Tagged campaign link", direct: "No tag" };
const RANGES = [7, 30, 90, 365];

export default function AdminInvites() {
  return <AccountRequired><AdminInvitesContent /></AccountRequired>;
}

/** Builds a link with utm tags so a campaign's sign-ups show up in the report. */
export function taggedLink(origin: string, path: string, source: string, medium: string, campaign: string) {
  const clean = (value: string) => value.trim().toLowerCase().replace(/[^a-z0-9 ._+-]/g, "").slice(0, 64);
  const url = new URL(path.startsWith("/") && !path.startsWith("//") ? path : "/", origin);
  if (clean(source)) url.searchParams.set("utm_source", clean(source));
  if (clean(medium)) url.searchParams.set("utm_medium", clean(medium));
  if (clean(campaign)) url.searchParams.set("utm_campaign", clean(campaign));
  return url.href;
}

function LinkBuilder() {
  const [origin, setOrigin] = useState("");
  const [path, setPath] = useState("/join/");
  const [source, setSource] = useState("whatsapp");
  const [medium, setMedium] = useState("status");
  const [campaign, setCampaign] = useState("pilot");
  useEffect(() => setOrigin(location.origin), []);
  if (!origin) return null;
  const link = taggedLink(origin, path, source, medium, campaign);
  return <section className="ap-section" aria-labelledby="iv-builder"><h2 id="iv-builder">Make a tagged link</h2>
    <p className="ct-muted">Use a tagged link on a poster, a WhatsApp Status, a flyer QR code or an ad. People who join after opening it are counted under that campaign.</p>
    <div className="ap-rules">
      <label className="ct-field">Page<input value={path} onChange={event => setPath(event.target.value)} /></label>
      <label className="ct-field">Source<input value={source} onChange={event => setSource(event.target.value)} placeholder="whatsapp, instagram, flyer" /></label>
      <label className="ct-field">Medium<input value={medium} onChange={event => setMedium(event.target.value)} placeholder="status, story, poster" /></label>
      <label className="ct-field">Campaign<input value={campaign} onChange={event => setCampaign(event.target.value)} placeholder="pilot, madina-launch" /></label>
    </div>
    <label className="ct-field">Link<input readOnly value={link} onFocus={event => event.target.select()} /></label>
  </section>;
}

type Unit = "hour" | "day" | "week" | "month" | "year";
const UNIT_HOURS: Record<Unit, number> = { hour: 1, day: 24, week: 168, month: 720, year: 8760 };
const UNITS: { value: Unit; label: string }[] = [{ value: "hour", label: "hours" }, { value: "day", label: "days" }, { value: "week", label: "weeks" }, { value: "month", label: "months" }, { value: "year", label: "years" }];
type WaitlistSettings = { autoInvite: boolean; minHours: number; maxHours: number; minUnit?: Unit; maxUnit?: Unit };
/** Shows stored hours in the admin's chosen unit, falling back to hours when it doesn't divide evenly. */
export function inUnit(hours: number, unit: Unit | undefined): { amount: string; unit: Unit } {
  const u = unit ?? "hour";
  return hours % UNIT_HOURS[u] === 0 ? { amount: String(hours / UNIT_HOURS[u]), unit: u } : { amount: String(hours), unit: "hour" };
}
type Period = "day" | "week" | "month" | "year";
const PERIODS: { value: Period; label: string }[] = [{ value: "day", label: "Each day" }, { value: "week", label: "Each week" }, { value: "month", label: "Each month" }, { value: "year", label: "Each year" }];
type Settings = { inviteOnly: boolean; perMonth: number; period?: Period; fromAdmin: { inviteOnly: boolean; perMonth: boolean }; updatedAt: string | null; waitlist: WaitlistSettings; mailReady: boolean; mailCheckedAt: string | null };
const amountText = (value: string, unit: Unit) => /^\d{1,4}$/.test(value) && Number(value) * UNIT_HOURS[unit] <= 8760;

/** Who can join and how many invites each member gets a month (owner, 13 December 2026). */
function InviteSettings({ result }: { result: ReturnType<typeof useResource<Settings>> }) {
  const { session } = useSession();
  const [inviteOnly, setInviteOnly] = useState<boolean | null>(null);
  const [perMonth, setPerMonth] = useState("");
  const [period, setPeriod] = useState<Period>("month");
  const [autoInvite, setAutoInvite] = useState(true);
  const [minHours, setMinHours] = useState("");
  const [maxHours, setMaxHours] = useState("");
  const [minUnit, setMinUnit] = useState<Unit>("hour");
  const [maxUnit, setMaxUnit] = useState<Unit>("hour");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [done, setDone] = useState("");
  const data = result.data;
  useEffect(() => {
    if (!data) return;
    setInviteOnly(data.inviteOnly); setPerMonth(String(data.perMonth)); setPeriod(data.period ?? "month");
    setAutoInvite(data.waitlist.autoInvite);
    const lo = inUnit(data.waitlist.minHours, data.waitlist.minUnit), hi = inUnit(data.waitlist.maxHours, data.waitlist.maxUnit);
    setMinHours(lo.amount); setMinUnit(lo.unit); setMaxHours(hi.amount); setMaxUnit(hi.unit);
  }, [data]);
  if (result.error) return <Problem message={result.error} retry={result.reload} />;
  if (!data || inviteOnly === null) return <Loading text="Opening invite settings…" />;
  const count = Number(perMonth);
  const loHours = Number(minHours) * UNIT_HOURS[minUnit], hiHours = Number(maxHours) * UNIT_HOURS[maxUnit];
  const hoursValid = amountText(minHours, minUnit) && amountText(maxHours, maxUnit) && loHours <= hiHours;
  const valid = /^\d{1,2}$/.test(perMonth) && count <= 50 && hoursValid;
  const waitlist = { autoInvite, minHours: loHours, maxHours: hiHours, minUnit, maxUnit };
  const dirty = inviteOnly !== data.inviteOnly || count !== data.perMonth || period !== (data.period ?? "month")
    || autoInvite !== data.waitlist.autoInvite || waitlist.minHours !== data.waitlist.minHours || waitlist.maxHours !== data.waitlist.maxHours
    || minUnit !== (data.waitlist.minUnit ?? "hour") || maxUnit !== (data.waitlist.maxUnit ?? "hour");
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!session || busy || !dirty || !valid) return;
    setBusy(true); setIssue(""); setDone("");
    try { await api("/api/admin/invite-settings", { method: "PUT", csrfToken: session.csrfToken, body: { inviteOnly, perMonth: count, period, waitlist } }); setDone(inviteOnly ? "Saved. New people now need an invite code." : "Saved. Anyone can now create an account."); result.reload(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <section className="ap-section" aria-labelledby="iv-settings"><h2 id="iv-settings">Who can join</h2>
    <form onSubmit={event => void save(event)} className="ct-invite-settings">
      <fieldset><legend>Sign-up</legend>
        <label className="ct-check"><input type="radio" name="signup" checked={inviteOnly} onChange={() => setInviteOnly(true)} /> <span><strong>By invitation</strong><small>New people need an invite code from a member, from you or from the waitlist. You can switch to this and back as often as you like, for example for a few weeks several times a year to build excitement.</small></span></label>
        <label className="ct-check"><input type="radio" name="signup" checked={!inviteOnly} onChange={() => setInviteOnly(false)} /> <span><strong>Open to everyone</strong><small>Anyone can create an account. Invite links still work and are still counted.</small></span></label>
      </fieldset>
      <fieldset><legend>Waitlist invites by email</legend>
        <label className="ct-check"><input type="checkbox" checked={autoInvite} onChange={event => setAutoInvite(event.target.checked)} /> <span><strong>Email each person an invite code automatically</strong><small>Each person gets their own random time in the range below, counted from when they joined the waitlist. Turning this on gives everyone already waiting a time too.</small></span></label>
        <div className="ct-invite-hours">
          <label className="ct-field">Earliest<NumberBox min={0} value={minHours} onText={setMinHours} aria-invalid={!amountText(minHours, minUnit)} disabled={!autoInvite} /></label>
          <label className="ct-field"><span className="ct-invite-sr">Earliest, unit</span><select value={minUnit} onChange={event => setMinUnit(event.target.value as Unit)} disabled={!autoInvite}>{UNITS.map(u => <option key={u.value} value={u.value}>{u.label}</option>)}</select></label>
          <label className="ct-field">Latest<NumberBox min={0} value={maxHours} onText={setMaxHours} aria-invalid={!amountText(maxHours, maxUnit) || loHours > hiHours} disabled={!autoInvite} /></label>
          <label className="ct-field"><span className="ct-invite-sr">Latest, unit</span><select value={maxUnit} onChange={event => setMaxUnit(event.target.value as Unit)} disabled={!autoInvite}>{UNITS.map(u => <option key={u.value} value={u.value}>{u.label}</option>)}</select></label>
        </div>
        <small className="ct-field-note">After the person joins the list. Up to 1 year; a month counts as 30 days. Changing the range applies to people who join from now on.</small>
        {!data.mailReady && <p className="ct-invite-warning" role="note">Email isn’t set up on the server yet, so invites are held until it is. They go out at each person’s time once it’s working; anyone whose time has passed gets theirs within a minute. You can still make a code below and send it yourself.</p>}
      </fieldset>
      <div className="ct-invite-hours">
        <label className="ct-field">Invites per member<NumberBox min={0} max={50} value={perMonth} onText={setPerMonth} aria-invalid={!/^\d{1,2}$/.test(perMonth) || count > 50} /></label>
        <label className="ct-field">How often<select value={period} onChange={event => setPeriod(event.target.value as Period)}>{PERIODS.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}</select></label>
      </div>
      <small className="ct-field-note">0 to 50. New codes arrive at the start of each day, week (Monday), month or year, in UTC. Unused codes stay valid and count towards the number, so they never pile up. Only used while sign-up is by invitation.</small>
      <div className="ap-save"><button className="ct-button" type="submit" disabled={busy || !dirty || !valid}>{busy ? "Saving…" : "Save"}</button></div>
      <p className="ct-admin-meta">Members who already have an account are never affected. Saving asks you to confirm it’s you if you haven’t done so recently, and is recorded under your name.{!data.fromAdmin.inviteOnly ? " Until you save here, the server default applies." : data.updatedAt ? ` Last changed ${new Date(data.updatedAt).toLocaleString()}.` : ""}</p>
      {issue && <Problem message={issue} />}
      {done && <p className="ct-success-text" role="status">{done}</p>}
    </form>
  </section>;
}

type WaitlistEntry = { id: string; email: string; createdAt: string; code: string | null; joined: boolean; dueAt: string | null; sentAt: string | null; issue: string | null; stopped?: boolean };
type Sent = { sent: boolean; issue: string | null };

/** Waitlist status for staff, newest first (M-104). `held` says why no email leaves by itself right now (M-212). */
export function waitlistStatus(entry: WaitlistEntry, now = Date.now(), held: "" | "off" | "no-mail" = ""): string {
  if (entry.joined) return "Joined Matlao";
  if (entry.sentAt) return entry.issue ?? "Invite emailed " + new Date(entry.sentAt).toLocaleString();
  if (entry.stopped) return "Not sent. Matlao stopped after 5 tries: " + (entry.issue ?? "no reason given");
  if (entry.issue) return "Not sent yet: " + entry.issue;
  if (entry.dueAt && held) return held === "off" ? "Waiting: automatic emails are off" : "Waiting: email isn’t set up";
  if (entry.dueAt) return Date.parse(entry.dueAt) <= now ? "Sending now" : "Invite due " + new Date(entry.dueAt).toLocaleString();
  return entry.code ? "Code made; send it yourself" : "No time set";
}

function Waitlist({ settings }: { settings: Settings | null | undefined }) {
  const { session } = useSession();
  const held = !settings ? "" : !settings.mailReady ? "no-mail" : settings.waitlist.autoInvite ? "" : "off";
  const result = useResource<{ entries: WaitlistEntry[] }>("/api/admin/waitlist", viewerScope(session));
  // Saved settings can give people a time or hold them back, so the list is read again.
  const { reload } = result;
  const savedAt = settings?.updatedAt;
  const shownFor = useRef(savedAt);
  useEffect(() => {
    if (savedAt === undefined || savedAt === shownFor.current) return;
    if (shownFor.current !== undefined) reload();
    shownFor.current = savedAt;
  }, [savedAt, reload]);
  const [busy, setBusy] = useState("");
  const [issue, setIssue] = useState("");
  const [done, setDone] = useState("");
  const [codes, setCodes] = useState<Record<string, string>>({});
  async function test() {
    if (!session || busy) return;
    setBusy("test"); setIssue(""); setDone("");
    try {
      const result = await api<Sent & { to: string }>("/api/admin/waitlist/test-email", { method: "POST", csrfToken: session.csrfToken });
      if (result.sent) setDone(`The email provider took the test for ${result.to}. Open that inbox, and its spam folder, to see that it arrived.`);
      else setIssue("The test was not confirmed as sent: " + result.issue);
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(""); }
  }
  async function act(entry: WaitlistEntry, action: "send-now" | "invite") {
    if (!session || busy) return;
    setBusy(entry.id + action); setIssue(""); setDone("");
    try {
      const made = await api<{ code?: string } & Partial<Sent>>(`/api/admin/waitlist/${entry.id}/${action}`, { method: "POST", csrfToken: session.csrfToken });
      if (made.code) setCodes(current => ({ ...current, [entry.id]: made.code! }));
      if (made.sent) setDone("The email provider took the invite for " + entry.email + ".");
      else if (made.issue) setIssue(`The invite to ${entry.email} was not confirmed as sent: ${made.issue}`);
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(""); result.reload(); }
  }
  const entries = result.data?.entries ?? [];
  const waiting = entries.filter(e => !e.sentAt && !e.joined).length;
  return <section className="ap-section" aria-labelledby="iv-waitlist"><h2 id="iv-waitlist">Waitlist</h2>
    <p className="ct-muted">Before you count on these emails, send yourself one and look for it in your inbox.</p>
    <div className="ap-save"><button className="ct-button ct-button-soft" type="button" disabled={!!busy} onClick={() => void test()}>{busy === "test" ? "Sending…" : "Send me a test email"}</button></div>
    {done && <p className="ct-success-text" role="status">{done}</p>}
    {issue && <Problem message={issue} />}
    {result.error ? <Problem message={result.error} retry={result.reload} /> : !result.data ? <Loading text="Opening the waitlist…" /> : entries.length === 0 ? <p className="ct-muted">Nobody is on the waitlist yet.</p> : <>
      <p className="ct-muted">{entries.length} on the list, {waiting} still waiting for an invite.</p>
      <div className="ct-admin-table-wrap"><table className="ct-admin-table">
        <thead><tr><th scope="col">Email</th><th scope="col">Joined the list</th><th scope="col">Invite</th><th scope="col"><span className="ct-invite-sr">Actions</span></th></tr></thead>
        <tbody>{entries.map(e => <tr key={e.id}><td>{e.email}</td><td>{new Date(e.createdAt).toLocaleString()}</td><td>{waitlistStatus(e, Date.now(), held)}{(codes[e.id] ?? e.code) && !e.joined ? <> · <code>{codes[e.id] ?? e.code}</code></> : null}</td>
          <td className="ct-invite-actions">{!e.sentAt && !e.joined && <>
            <button className="ct-button ct-button-soft ct-invite-act" type="button" disabled={!!busy} onClick={() => void act(e, "send-now")}>{busy === e.id + "send-now" ? "Sending…" : "Send now"}</button>
            {!(codes[e.id] ?? e.code) && <button className="ct-button ct-button-soft ct-invite-act" type="button" disabled={!!busy} onClick={() => void act(e, "invite")}>Make code</button>}
          </>}</td></tr>)}</tbody>
      </table></div>
      {entries.length >= 500 && <small className="ap-hint">Showing the newest 500.</small>}
    </>}
  </section>;
}

type StaffCode = { code: string; sent?: boolean; sentTo?: string | null; createdAt: string; usedAt: string | null; member: { accountId: string; displayName: string } | null; deleted: boolean; posted: boolean };

/** Codes staff send to people they choose, such as the first makers (M-212). No email address is needed. */
function StaffCodes({ settings }: { settings: Settings | null | undefined }) {
  const { session } = useSession();
  const result = useResource<{ made: number; joined: number; posted: number; codes: StaffCode[] }>("/api/admin/invite-codes", viewerScope(session));
  const [count, setCount] = useState("1");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [done, setDone] = useState("");
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(location.origin), []);
  const { copied, manual, copy } = useCopy();
  const [sending, setSending] = useState("");
  const [sentNow, setSentNow] = useState<Record<string, string>>({});
  const opener = useRef<HTMLButtonElement | null>(null);
  function closeForm() { setSending(""); requestAnimationFrame(() => opener.current?.focus()); }
  const valid = /^\d{1,2}$/.test(count) && Number(count) >= 1 && Number(count) <= 20;
  const codes = result.data?.codes ?? [];
  const { made = 0, joined = 0, posted = 0 } = result.data ?? {};
  async function make(event: FormEvent) {
    event.preventDefault();
    if (!session || busy || !valid) return;
    setBusy(true); setIssue(""); setDone("");
    try {
      const made = await api<{ codes: string[] }>("/api/admin/invite-codes", { method: "POST", csrfToken: session.csrfToken, body: { count: Number(count) } });
      setDone(made.codes.length === 1 ? "Your code is first in the list." : `Your ${made.codes.length} codes are first in the list.`); setCount("1"); result.reload();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <section className="ap-section" aria-labelledby="iv-codes"><h2 id="iv-codes">Invite people yourself</h2>
    <p className="ct-muted">Make a code for each person you want to bring in, then send it on WhatsApp or copy the link. Each code lets one person join, so one you sent on WhatsApp by name and number shows that name to you. It doesn’t use up anyone’s own invites, and the Join page doesn’t name you.</p>
    {settings && !settings.inviteOnly && <p className="ct-muted">Sign-up is open now, so people can join without a code, and theirs then stays “Not used yet” here.</p>}
    <form className="ct-invite-hours" onSubmit={event => void make(event)}>
      <label className="ct-field">How many codes, 1 to 20<NumberBox min={1} max={20} value={count} onText={value => setCount(value)} aria-invalid={!valid} /></label>
      <button className="ct-button" type="submit" disabled={busy || !valid}>{busy ? "Making…" : count === "1" ? "Make a code" : "Make codes"}</button>
    </form>
    {done && <p className="ct-success-text" role="status">{done}</p>}
    {issue && <Problem message={issue} />}
    {result.error ? <Problem message={result.error} retry={result.reload} /> : !result.data ? <Loading text="Opening the codes…" /> : codes.length > 0 && <>
      <p className="ct-muted">{made} {made === 1 ? "code" : "codes"} made, {joined} joined, {posted} {posted === 1 ? "has" : "have"} posted.</p>
      <ul className="ct-invite-codes" aria-label="Codes made by staff">{codes.map(item => {
        const link = joinLink(origin, { code: item.code });
        const sentTo = sentNow[item.code] ?? item.sentTo;
        return <li key={item.code} data-status={item.usedAt ? "used" : "available"}>
          <code>{item.code}</code>
          <span className="ct-invite-status">{!item.usedAt ? unusedCodeText({ sent: item.sent, sentTo }) : item.member ? <><Link href={"/profile/?id=" + item.member.accountId}>{item.member.displayName}</Link> {item.posted ? "joined and has posted" : "joined, no post yet"}</> : item.deleted ? "Joined, then deleted the account" : "Joined"}</span>
          {!item.usedAt && origin && <span className="ct-invite-row-actions">
            <button type="button" className="ct-text-button" aria-expanded={sending === item.code} onClick={event => { opener.current = event.currentTarget; setSending(item.code); }}>WhatsApp<span className="ct-invite-sr"> invite {item.code}</span></button>
            <button type="button" className="ct-text-button" onClick={() => void copy(link)}>{copied === link ? "Copied" : "Copy link"}<span className="ct-invite-sr"> for {item.code}</span></button>
          </span>}
          {sending === item.code && <WhatsAppInviteForm key={item.code} draft={{ link, code: item.code }} onSent={name => setSentNow(current => ({ ...current, [item.code]: name }))} onClose={closeForm} />}
        </li>;
      })}</ul>
      {made > codes.length && <small className="ap-hint">Showing {codes.length} codes, unused ones first.</small>}
    </>}
    {manual && <label className="ct-field ct-invite-manual">Copying is blocked here. Select the link to copy it<input readOnly value={manual} onFocus={event => event.target.select()} /></label>}
  </section>;
}

function AdminInvitesContent() {
  const { session } = useSession();
  const allowed = session?.capabilities.platformSettings === true;
  const [days, setDays] = useState(30);
  const result = useResource<Report>(allowed ? "/api/admin/referrals?days=" + days : null, viewerScope(session));
  // Read once here, so the sections below follow a change as soon as it is saved.
  const settings = useResource<Settings>(allowed ? "/api/admin/invite-settings" : null, viewerScope(session));
  if (!session) return <div className="ct-page"><Loading text="Checking your account…" /></div>;
  if (!allowed) return <div className="ct-page"><div className="ct-empty"><h1>This page isn’t available for your account.</h1><Link className="ct-button" href="/">Return to the feed</Link></div></div>;
  const view = result.data;
  const total = view ? view.totals.invite + view.totals.memberLink + view.totals.campaign + view.totals.direct : 0;
  return <div className="ct-page ct-settings-page ap-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Admin</span><h1>Invites and referrals</h1>
      <p>Where new members came from: an invite code, a member’s shared link, a tagged campaign link, or none of these. Nothing is paid or granted for invites yet.</p></div>
      <div className="ap-save"><label className="ct-field">Period<select value={days} onChange={event => setDays(Number(event.target.value))}>{RANGES.map(d => <option key={d} value={d}>Last {d} days</option>)}</select></label>
        <button className="ct-button ct-button-soft" type="button" onClick={result.reload} disabled={result.loading}>Refresh</button></div></header>
    <InviteSettings result={settings} />
    <StaffCodes settings={settings.data} />
    <Waitlist settings={settings.data} />
    {result.error ? <Problem message={result.error} retry={result.reload} /> : !view ? <Loading text="Counting new members…" /> : <>
      <section className="ap-section" aria-labelledby="iv-totals"><h2 id="iv-totals">{total} new {total === 1 ? "member" : "members"} in the last {view.days} days</h2>
        <dl className="ct-invite-stats ct-invite-stats-admin">
          <div><dt>Invite code</dt><dd>{view.totals.invite}</dd></div>
          <div><dt>Member’s link</dt><dd>{view.totals.memberLink}</dd></div>
          <div><dt>Tagged campaign</dt><dd>{view.totals.campaign}</dd></div>
          <div><dt>No tag</dt><dd>{view.totals.direct}</dd></div>
        </dl>
        <small className="ap-hint">Members who joined before this was added have no source.</small>
      </section>
      <section className="ap-section" aria-labelledby="iv-inviters"><h2 id="iv-inviters">Who brought people in</h2>
        {view.inviters.length === 0 ? <p className="ct-muted">No invites sent or used yet.</p> : <div className="ct-admin-table-wrap"><table className="ct-admin-table">
          <thead><tr><th scope="col">Member</th><th scope="col">Codes</th><th scope="col">Codes used</th><th scope="col">Joined from them</th><th scope="col">Of which by shared link</th><th scope="col">Have posted</th></tr></thead>
          <tbody>{view.inviters.map(r => <tr key={r.accountId}><th scope="row"><Link href={"/profile/?id=" + r.accountId}>{r.displayName}</Link></th><td>{r.codes}</td><td>{r.codesUsed}</td><td><strong>{r.brought}</strong></td><td>{r.viaLink}</td><td>{r.posted}</td></tr>)}</tbody>
        </table></div>}
        <small className="ap-hint">Codes are counted for all time; joins and posts for the chosen period.</small>
      </section>
      <section className="ap-section" aria-labelledby="iv-campaigns"><h2 id="iv-campaigns">Tagged campaigns</h2>
        {view.campaigns.length === 0 ? <p className="ct-muted">No sign-ups from tagged links in this period.</p> : <div className="ct-admin-table-wrap"><table className="ct-admin-table">
          <thead><tr><th scope="col">Source</th><th scope="col">Medium</th><th scope="col">Campaign</th><th scope="col">Joined</th><th scope="col">Have posted</th></tr></thead>
          <tbody>{view.campaigns.map(c => <tr key={c.source + c.medium + c.campaign}><td>{c.source}</td><td>{c.medium ?? "—"}</td><td>{c.campaign ?? "—"}</td><td>{c.joined}</td><td>{c.posted}</td></tr>)}</tbody>
        </table></div>}
      </section>
      <LinkBuilder />
      <section className="ap-section" aria-labelledby="iv-recent"><h2 id="iv-recent">Latest new members</h2>
        {view.recent.length === 0 ? <p className="ct-muted">Nobody joined in this period.</p> : <div className="ct-admin-table-wrap"><table className="ct-admin-table">
          <thead><tr><th scope="col">Joined</th><th scope="col">Member</th><th scope="col">How</th><th scope="col">Brought by</th><th scope="col">Campaign</th><th scope="col">First page</th></tr></thead>
          <tbody>{view.recent.map((r, i) => <tr key={r.createdAt + i}><td>{new Date(r.createdAt).toLocaleString()}</td><td>{r.displayName}</td><td>{VIA[r.via] ?? r.via}</td><td>{r.referrer ?? "—"}</td><td>{[r.source, r.campaign].filter(Boolean).join(" · ") || "—"}</td><td>{r.landingPath ?? "—"}</td></tr>)}</tbody>
        </table></div>}
      </section>
    </>}
  </div>;
}
