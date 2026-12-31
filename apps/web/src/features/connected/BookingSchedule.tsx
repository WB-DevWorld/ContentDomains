"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { NumberBox } from "./number-box";
import { api, errorText } from "./api";
import { WEEKDAYS, MONDAY_FIRST, planList, lengthText, clientsTogether, hoursLines, dayText, daysText, type CapacityInfo, type CapacityDraft, type DayView, type ScheduleInfo } from "./booking-words";
import { useSession } from "./session";
import "./bookings.css";

// How many clients a seller takes at once (M-169, Pro and above) and when they take bookings
// (M-170, Plus and above). The default is explained to every seller; the plans that open each
// setting come from the server, so the words follow Admin > Bookings.

/** The default explained, then the seller's own numbers where their plan has them. */
export function CapacityFields({ info, draft, onChange, minutes }: { info: CapacityInfo; draft: CapacityDraft; onChange(draft: CapacityDraft): void; minutes: number | null }) {
  const together = clientsTogether(draft);
  const number = (key: keyof CapacityDraft, label: string, hint: string) => <label className="ct-field">{label}
    <NumberBox min={1} max={info.maximum} required value={draft[key]} onText={value => onChange({ ...draft, [key]: value })} />
    <small className="bk-amount">{hint}</small></label>;
  return <div className="bk-capacity">
    <p className="ct-field-note">{minutes ? `Each booking holds ${lengthText(minutes)}, the time you set for this service.` : `Each booking holds ${lengthText(info.defaultMinutes)}, because this service has no time set.`} {info.allowed
      ? "To start with, one client can book at a time, and the time is closed for all your services. If you have staff or helpers, change the numbers below."
      : "One client can book at a time. Until that booking ends, nobody else can book any of your services."}</p>
    {info.allowed ? <>
      <div className="ap-grid">
        {number("teamSize", "People serving clients", "Count yourself. Used for all your services.")}
        {number("clientsAtOnce", "Clients at the same time", "The most for this service.")}
        {number("peoplePerClient", "People each client needs", "For example 2 when two braiders share one head.")}
      </div>
      {together !== null && <p className="bk-note" role="status">{together < 1 ? "Each client needs more people than you have. Lower that number or add people."
        : <>Up to <strong>{together} {together === 1 ? "client" : "clients"}</strong> can book this service for the same time, if your other bookings leave enough people free. When it is full, the time closes.</>}</p>}
    </> : <p className="bk-note">Do you have staff or helpers? On {planList(info.plans)} you can take several clients at the same time. <Link className="ct-text-link" href="/plans/?for=businesses">See plans</Link></p>}
  </div>;
}

type DayDraft = { open: boolean; opens: string; closes: string; breakFrom: string; breakTo: string };
/** A day ends at "24:00" on the server; a time field shows it as 00:00. */
const timeField = (value: string) => value === "24:00" ? "00:00" : value;
function draftDays(days: ScheduleInfo["days"]): DayDraft[] {
  return WEEKDAYS.map((_, weekday) => {
    const day = days?.[weekday];
    if (days) return { open: Boolean(day), opens: day?.opens ?? "08:00", closes: timeField(day?.closes ?? "18:00"), breakFrom: day?.breakFrom ?? "", breakTo: day?.breakTo ?? "" };
    return { open: weekday !== 0, opens: "08:00", closes: "18:00", breakFrom: "", breakTo: "" };
  });
}

function deviceTimeZone() {
  // A device set to plain UTC names no place; Accra keeps the same time.
  try { const zone = Intl.DateTimeFormat().resolvedOptions().timeZone; return zone && zone !== "UTC" ? zone : "Africa/Accra"; } catch { return "Africa/Accra"; }
}

/** Opening hours on Bookings › Take bookings. */
export function HoursCard({ info, canEdit, longest, onChanged }: { info: ScheduleInfo; canEdit: boolean; longest: { name: string; minutes: number } | null; onChanged(): void }) {
  const { session } = useSession();
  const [editing, setEditing] = useState(false);
  const [days, setDays] = useState(() => draftDays(info.days));
  const [finishByClose, setFinishByClose] = useState(info.finishByClose);
  const [closedOnHolidays, setClosedOnHolidays] = useState(info.closedOnHolidays);
  const [timeZone, setTimeZone] = useState(info.timeZone);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [receipt, setReceipt] = useState("");
  const device = deviceTimeZone();
  const change = (weekday: number, patch: Partial<DayDraft>) => setDays(all => all.map((day, i) => i === weekday ? { ...day, ...patch } : day));
  function open() {
    setDays(draftDays(info.days)); setFinishByClose(info.finishByClose); setClosedOnHolidays(info.closedOnHolidays);
    setTimeZone(info.set ? info.timeZone : device); setIssue(""); setReceipt(""); setEditing(true);
  }
  async function run(remove: boolean) {
    if (!session || busy) return;
    setBusy(true); setIssue(""); setReceipt("");
    try {
      await api("/api/bookings/schedule", remove ? { method: "DELETE", csrfToken: session.csrfToken } : { method: "PUT", csrfToken: session.csrfToken, body: {
        timeZone, finishByClose, closedOnHolidays, days: days.map(day => day.open ? { opens: day.opens, closes: day.closes, breakFrom: day.breakFrom || null, breakTo: day.breakTo || null } : null),
      } });
      setReceipt(remove ? "Hours removed. Clients can ask for any time." : "Hours saved. Bookings you already have stay as they are.");
      setEditing(false); onChanged();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  const length = (day: DayView) => { const at = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3)); return at(day.closes) - at(day.opens); };
  const longestDay = info.days ? Math.max(...info.days.map(day => day ? length(day) : 0)) : null;
  const neverFits = info.finishByClose && longest && longestDay !== null && longest.minutes > longestDay ? longest : null;
  return <section className="mb-card" id="bk-hours" aria-labelledby="bk-hours-title"><h2 id="bk-hours-title">Opening hours</h2>
    {!editing && (info.days
      ? <><ul className="bk-hours-list">{hoursLines(info.days).map(line => <li key={line}>{line}</li>)}</ul>
        <p className="ct-muted">{info.timeZone.replace(/_/g, " ")} time. {info.finishByClose ? "Bookings must end by closing time." : "Bookings must start before closing time and may end after it."} {info.closedOnHolidays ? "Closed on public holidays." : "Open on public holidays."}</p></>
      : <p className="ct-muted">No hours set, so clients can ask for any time and you confirm or decline.</p>)}
    {!editing && neverFits && <p className="mb-test" role="note">{neverFits.name} takes {lengthText(neverFits.minutes)}, longer than your longest day, so nobody can book it. Let bookings end after closing time, or change your hours.</p>}
    {!info.allowed && <p className="bk-note">{info.set ? `Your saved hours still apply. To change them you need ${planList(info.plans)}.` : `On ${planList(info.plans)} you can set opening hours and breaks, so clients only book when you are open.`} <Link className="ct-text-link" href="/plans/?for=businesses">See plans</Link></p>}
    {canEdit && !editing && <div className="mb-actions">
      {info.allowed && <button type="button" className="ct-button ct-button-soft" onClick={open}>{info.set ? "Change hours" : "Set your hours"}</button>}
      {info.set && <button type="button" className="ct-text-button" disabled={busy} onClick={() => void run(true)}>Remove hours</button>}
    </div>}
    {editing && <form className="bk-form" onSubmit={event => { event.preventDefault(); void run(false); }}>
      <ul className="bk-week">{MONDAY_FIRST.map(weekday => { const day = days[weekday]; const name = WEEKDAYS[weekday]; return <li key={weekday}>
        <label className="ct-check"><input type="checkbox" checked={day.open} onChange={event => change(weekday, { open: event.target.checked })} /><span>{name}</span></label>
        {!day.open ? <span className="ct-muted">Closed</span> : <div className="bk-day">
          <label>Opens<input type="time" required aria-label={`${name} opens`} value={day.opens} onChange={event => change(weekday, { opens: event.target.value })} /></label>
          <label>Closes<input type="time" required aria-label={`${name} closes`} value={day.closes} onChange={event => change(weekday, { closes: event.target.value })} /></label>
          {day.breakFrom || day.breakTo ? <>
            <label>Break from<input type="time" required aria-label={`${name} break from`} value={day.breakFrom} onChange={event => change(weekday, { breakFrom: event.target.value })} /></label>
            <label>Break to<input type="time" required aria-label={`${name} break to`} value={day.breakTo} onChange={event => change(weekday, { breakTo: event.target.value })} /></label>
            <button type="button" className="ct-text-button" aria-label={`Remove ${name} break`} onClick={() => change(weekday, { breakFrom: "", breakTo: "" })}>Remove break</button>
          </> : <button type="button" className="ct-text-button" aria-label={`Add a break on ${name}`} onClick={() => change(weekday, { breakFrom: "13:00", breakTo: "14:00" })}>Add a break</button>}
        </div>}
      </li>; })}</ul>
      {days[1].open && <button type="button" className="ct-text-button bk-copy" onClick={() => setDays(all => all.map(day => day.open ? { ...all[1] } : day))}>Use Monday’s hours on every open day</button>}
      <p className="ct-field-note">Nobody can start during a break. A longer booking may carry on through it.</p>
      <label className="ct-check"><input type="checkbox" checked={finishByClose} onChange={event => setFinishByClose(event.target.checked)} /><span>Bookings must end by closing time</span></label>
      <label className="ct-check"><input type="checkbox" checked={closedOnHolidays} onChange={event => setClosedOnHolidays(event.target.checked)} /><span>Close on public holidays in Ghana</span></label>
      {closedOnHolidays && info.holidays.length > 0 && <details className="bk-holidays"><summary>See the days</summary><ul>{info.holidays.map(h => <li key={h.date + h.name}>{dayText(h.date)} · {h.name}</li>)}</ul><p className="ct-field-note">Eid days and days the government moves are added when they are announced. To open on one of these days, turn this off and add your days off yourself.</p></details>}
      <p className="ct-field-note">Times are in {timeZone.replace(/_/g, " ")} time.{timeZone !== device && <> <button type="button" className="ct-text-button" onClick={() => setTimeZone(device)}>Use {device.replace(/_/g, " ")}</button></>}</p>
      <div className="mb-actions"><button type="submit" className="ct-button" disabled={busy}>{busy ? "Saving…" : "Save hours"}</button><button type="button" className="ct-button ct-button-soft" disabled={busy} onClick={() => { setEditing(false); setIssue(""); }}>Cancel</button></div>
    </form>}
    {issue && <p className="ct-error-text" role="alert">{issue}</p>}{receipt && <p className="mb-notice" role="status">{receipt}</p>}
  </section>;
}

/** Days off and holidays on Bookings › Take bookings. */
export function DaysOffCard({ info, canEdit, onChanged }: { info: ScheduleInfo; canEdit: boolean; onChanged(): void }) {
  const { session } = useSession();
  const [adding, setAdding] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [receipt, setReceipt] = useState("");
  async function run(path: string, method: "POST" | "DELETE", body: unknown, done: string) {
    if (!session || busy) return;
    setBusy(true); setIssue(""); setReceipt("");
    try {
      await api(path, { method, csrfToken: session.csrfToken, ...(body ? { body } : {}) });
      setReceipt(done); setAdding(false); setFrom(""); setTo(""); setNote(""); onChanged();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  function add(event: FormEvent) {
    event.preventDefault();
    void run("/api/bookings/days-off", "POST", { from, to: to || from, note }, "Added. Nobody can book you then.");
  }
  return <section className="mb-card" aria-labelledby="bk-off-title"><h2 id="bk-off-title">Days off and holidays</h2>
    {!info.daysOff.length ? <p className="ct-muted">No days off coming up.</p> : <ul className="bk-off">{info.daysOff.map(off => <li key={off.id}>
      <div><strong>{daysText(off.from, off.to)}</strong>{off.note && <small>{off.note}</small>}
        {off.bookings > 0 && <small className="bk-off-warning">{off.bookings === 1 ? "1 booking is" : `${off.bookings} bookings are`} already on {off.from === off.to ? "this day" : "these days"}. {off.bookings === 1 ? "It stays" : "They stay"} unless you cancel in Clients’ bookings, which gives the fee back.</small>}</div>
      {canEdit && <button type="button" className="ct-text-button" disabled={busy} aria-label={`Remove ${daysText(off.from, off.to)}`} onClick={() => void run("/api/bookings/days-off/" + encodeURIComponent(off.id), "DELETE", null, "Removed. Clients can book then again.")}>Remove</button>}
    </li>)}</ul>}
    {!info.allowed ? <p className="bk-note">On {planList(info.plans)} you can close for holidays, leave and single days off. <Link className="ct-text-link" href="/plans/?for=businesses">See plans</Link></p>
      : canEdit && !adding && <button type="button" className="ct-button ct-button-soft" onClick={() => { setAdding(true); setReceipt(""); setIssue(""); }}>Add days off</button>}
    {adding && <form className="bk-form" onSubmit={add}>
      <div className="ap-grid">
        <label className="ct-field">First day off<input type="date" required value={from} onChange={event => setFrom(event.target.value)} /></label>
        <label className="ct-field">Last day off<input type="date" min={from || undefined} value={to} onChange={event => setTo(event.target.value)} /><small className="bk-amount">Leave empty for one day.</small></label>
        <label className="ct-field">Note for yourself (optional)<input maxLength={120} value={note} onChange={event => setNote(event.target.value)} placeholder="e.g. Family wedding" /><small className="bk-amount">Clients don’t see it.</small></label>
      </div>
      <div className="mb-actions"><button type="submit" className="ct-button" disabled={busy || !from}>{busy ? "Saving…" : "Save days off"}</button><button type="button" className="ct-button ct-button-soft" disabled={busy} onClick={() => { setAdding(false); setIssue(""); }}>Cancel</button></div>
    </form>}
    {issue && <p className="ct-error-text" role="alert">{issue}</p>}{receipt && <p className="mb-notice" role="status">{receipt}</p>}
  </section>;
}
