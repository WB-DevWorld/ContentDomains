"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, errorText } from "./api";
import { SavedNote } from "./saved-note";
import { NumberBox, numbersReady } from "./number-box";
import { useResource } from "./resource";
import { useAdminSummary } from "./AdminNav";
import { hasDuty } from "./admin-sections";
import { AccountRequired, useSession } from "./session";
import { viewerScope } from "./social-scope";
import { Loading, Problem } from "./Shell";
import { bookingMoney } from "./bookings-shared";

// Admin > Bookings (M-133): every number of the bookings fee rules, totals, no-show reports
// to decide, and refunds that need a hand. Staff with a review role decide reports; settings
// and marking a refund done by hand need the admin role.
type Holiday = { date: string; name: string };
type Settings = Record<string, number | boolean | string | Holiday[]>;
const PLANS = ["Free", "Basic", "Plus", "Pro", "Max", "Ultra"];
const PLAN_KEYS = ["capacityFromPlan", "hoursFromPlan", "whatsappFromPlan"];
type Row = {
  id: string; service: { name: string }; mode: string; startsAt: string; status: string; statusLabel: string; currency: string; feeMinor: number; matlaoFeeMinor: number; feeReason: string;
  matlaoDueMinor?: number; debtRecoveredMinor?: number; feeBps?: number | null;
  simulated: boolean; refundStatus: string; refundNote: string | null; needsStaff: boolean; disputeNote: string | null; staffNote: string | null; clientName: string; sellerName: string; paystackReference: string | null; createdAt: string; moved: { from: string; at: string } | null;
};
type View = {
  settings: Settings; updated: { by: string | null; at: string } | null; paymentsClosed: string | null; simulated: boolean; sellers: number;
  totals: { currency: string; simulated: boolean; bookings: number; feesMinor: number; matlaoFeesMinor: number; refundedMinor: number; charged: number; free: number }[];
  bookings: Row[];
  owing: { sellerAccountId: string; sellerName: string; owedMinor: number; firstEntryAt: string | null }[];
};

const MONEY_KEYS = ["minimumFeeMinor", "maximumFeeMinor", "newClientTierThresholdMinor", "newClientMinimumMinor", "newClientMaximumMinor", "debtPauseMinor"];
const FIELDS: [string, string, string?][] = [
  ["currency", "Currency"],
  ["minimumFeeBps", "Lowest booking fee sellers may choose, basis points of the price", "500 = 5%."], ["maximumFeeBps", "Highest booking fee, basis points of the price", "10000 = the whole price."],
  ["minimumFeeMinor", "Booking fee at least (amount)", "Whatever the percentage gives."], ["maximumFeeMinor", "Booking fee at most (amount)", "0 = no cap."],
  ["introFreeNewClients", "First new clients free, per seller", "Owner rule: 50."], ["monthlyFreeNewClients", "Then free new clients each month", "Owner rule: 5."],
  ["newClientRateBps", "Matlao fee, basis points of the first booking", "1000 = 10% (owner rule)."],
  ["newClientTierThresholdMinor", "Lower rate starts above this booking amount", "Owner rule: 1,000 (where the fee reaches 100)."],
  ["newClientUpperRateBps", "Matlao fee above that amount, basis points", "500 = 5% (owner rule)."],
  ["newClientMinimumMinor", "Matlao fee at least"], ["newClientMaximumMinor", "Matlao fee at most", "0 = no cap (owner rule)."],
  ["debtPauseMinor", "Pause a seller's new bookings when they owe Matlao more than"], ["debtPauseDays", "…or have owed anything for more than this many days"],
  ["paystackChargeRoomBps", "When the seller pays Paystack's charge, leave them this share of the fee, basis points", "300 = 3%; the rest of Matlao's fee is owed."],
  ["paymentWindowMinutes", "Minutes to pay before a booking lapses"], ["maxDaysAhead", "Book up to this many days ahead"], ["minimumNoticeHours", "Shortest notice, hours"],
  ["sellerAnswerHours", "Hours a seller has to confirm (then declined and refunded)"], ["noShowReportHours", "Hours after the time a client may report a no-show"],
  ["movesPerSide", "Times each side may suggest another time for one booking", "0 = bookings can’t be moved."], ["moveAnswerHours", "Hours the other side has to answer a suggested time"],
  ["firstReminderHours", "Remind both sides this many hours before a booking", "48 = two days. 0 = no reminder."], ["lastReminderHours", "Remind them again this many hours before", "0 = no reminder."],
  ["reviewAskHours", "Ask the client for a review this many hours after a visit", "0 = not asked."], ["reviewLastedDays", "Ask how it lasted this many days after a visit", "14 = two weeks. 0 = not asked, and clients can’t add it."],
  ["maximumTeam", "Most people, and most clients at once, a seller may enter", "One client at a time stays the default."],
];

export default function AdminBookings() {
  return <AccountRequired><Content /></AccountRequired>;
}

function Content() {
  const { session } = useSession();
  const allowed = hasDuty(session, "bookings.view");
  const decides = hasDuty(session, "bookings.decide");
  const marksRefunds = hasDuty(session, "bookings.mark-refunded");
  const admin = session?.capabilities.platformSettings === true;
  const { reload: recount } = useAdminSummary();
  const result = useResource<View>(allowed ? "/api/admin/bookings" : null, viewerScope(session));
  const [draft, setDraft] = useState<Record<string, string | boolean> | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [receipt, setReceipt] = useState("");
  useEffect(() => {
    const s = result.data?.settings;
    if (!s) return;
    const d: Record<string, string | boolean> = {};
    for (const [k, v] of Object.entries(s)) d[k] = Array.isArray(v) ? v.map(day => `${day.date} ${day.name}`).join("\n") : typeof v === "boolean" ? v : MONEY_KEYS.includes(k) ? (Number(v) / 100).toFixed(2) : String(v);
    setDraft(d);
  }, [result.data]);

  if (!session) return <div className="ct-page"><Loading text="Checking your account…" /></div>;
  if (!allowed) return <div className="ct-page"><div className="ct-empty"><h1>This page isn’t available for your account.</h1><Link className="ct-button" href="/">Return to the feed</Link></div></div>;
  if (result.error) return <div className="ct-page"><Problem message={result.error} retry={result.reload} /></div>;
  const view = result.data;
  if (!view || !draft) return <div className="ct-page"><Loading text="Opening bookings…" /></div>;

  async function run(path: string, method: "PUT" | "POST", body: unknown, done: string) {
    if (!session) return;
    setBusy(true); setIssue(""); setReceipt("");
    try { await api(path, { method, csrfToken: session.csrfToken, body }); setReceipt(done); result.reload(); recount(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  function save() {
    if (!numbersReady()) return;
    const body: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(draft!)) {
      if (typeof v === "boolean") body[k] = v;
      else if (k === "currency" || k === "paystackFeeBearer" || PLAN_KEYS.includes(k)) body[k] = v.trim();
      else if (k === "publicHolidays") body[k] = v.split("\n").map(line => line.trim()).filter(Boolean).map(line => ({ date: line.slice(0, 10), name: line.slice(10).trim() }));
      else if (MONEY_KEYS.includes(k)) body[k] = Math.round(Number(v) * 100);
      else body[k] = Number(v);
    }
    void run("/api/admin/bookings/settings", "PUT", body, "Booking settings saved.");
  }
  const act = (id: string, action: string, done: string) => run(`/api/admin/bookings/${encodeURIComponent(id)}/steps`, "POST", { action, note: notes[id] ?? "" }, done);
  const attention = view.bookings.filter(b => b.needsStaff);

  return <div className="ct-page ct-settings-page ap-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Admin</span><h1>Bookings</h1>
      <p>Clients prepay each seller’s booking fee through Paystack, straight to the seller’s subaccount. Matlao’s new-client fee is taken in the same payment. Refunded only when the seller declines, cancels, doesn’t answer in time or doesn’t show, or when a payment came too late.</p></div>
      <button className="ct-button ct-button-soft" type="button" onClick={result.reload} disabled={result.loading}>Refresh</button></header>
    <SavedNote issue={issue} receipt={receipt} />
    <section className="ap-section"><h2>Summary</h2>
      <dl className="ap-facts"><div><dt>Payments</dt><dd>{view.simulated ? "Simulated (staging only)" : view.paymentsClosed ?? "Open"}</dd></div><div><dt>Sellers with a payout account</dt><dd>{view.sellers}</dd></div></dl>
      {view.totals.length === 0 ? <p className="ct-muted">No paid bookings yet.</p> : <div className="ct-admin-table-wrap"><table className="ct-admin-table">
        <thead><tr><th scope="col">Money</th><th scope="col">Bookings</th><th scope="col">Booking fees</th><th scope="col">Matlao fees</th><th scope="col">Refunded</th><th scope="col">Charged / free new clients</th></tr></thead>
        <tbody>{view.totals.map(t => <tr key={t.currency + t.simulated}><td>{t.simulated ? `${t.currency} · simulated` : t.currency}</td><td>{t.bookings}</td><td>{bookingMoney(t.currency, t.feesMinor)}</td><td>{bookingMoney(t.currency, t.matlaoFeesMinor)}</td><td>{bookingMoney(t.currency, t.refundedMinor)}</td><td>{t.charged} / {t.free}</td></tr>)}</tbody>
      </table></div>}
    </section>

    <section className="ap-section"><h2>Needs a decision</h2>
      {!attention.length ? <p className="ct-muted">Nothing waiting.</p> : <ul className="ap-list">{attention.map(b => <li key={b.id}>
        <strong>{b.service.name}</strong> · {b.clientName} with {b.sellerName} · {new Date(b.startsAt).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" })} · {bookingMoney(b.currency, b.feeMinor)} · {b.statusLabel}{b.refundStatus !== "none" ? ` · refund ${b.refundStatus}` : ""}
        {b.moved && <small> Moved by agreement on {new Date(b.moved.at).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" })}; before that it was {new Date(b.moved.from).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" })}.</small>}
        {b.disputeNote && <small> Client: {b.disputeNote}</small>}{b.staffNote && <small> {b.staffNote}</small>}{b.refundNote && <small> {b.refundNote}</small>}{b.paystackReference && <small> Paystack {b.paystackReference}</small>}
        <label className="ct-field">Note<input value={notes[b.id] ?? ""} onChange={e => setNotes({ ...notes, [b.id]: e.target.value })} /></label>
        <div className="mb-actions">
          {b.status === "disputed" && !decides && <small>A moderator or admin decides this report.</small>}
          {b.status === "disputed" && decides && <><button type="button" className="ct-button" disabled={busy} onClick={() => void act(b.id, "seller_no_show", "Refund sent.")}>Seller didn’t show: refund</button><button type="button" className="ct-button ct-button-soft" disabled={busy} onClick={() => void act(b.id, "client_kept", "Report closed. Fee stays with the seller.")}>Keep fee with seller</button></>}
          {["requested", "requesting"].includes(b.refundStatus) && <button type="button" className="ct-button ct-button-soft" disabled={busy} onClick={() => void act(b.id, "check_payment", "Refund checked with Paystack.")}>Check refund with Paystack</button>}
          {b.refundStatus === "failed" && <button type="button" className="ct-button ct-button-soft" disabled={busy} onClick={() => void act(b.id, "retry_refund", "Refund sent again.")}>Try refund again</button>}
          {marksRefunds && (["due", "failed", "requested"].includes(b.refundStatus) || (b.status === "needs_review" && b.refundStatus === "none")) && <button type="button" className="ct-button ct-button-soft" disabled={busy} onClick={() => void act(b.id, "mark_refunded", "Marked as refunded.")}>Refunded by hand (say how in the note)</button>}
        </div>
      </li>)}</ul>}
    </section>

    <section className="ap-section"><h2>Owed to Matlao</h2>
      <p className="ct-muted">Matlao’s new-client fee that a seller’s booking fee didn’t cover, and the seller’s share of booking fees refunded to clients. It is taken from the seller’s next bookings automatically, or they pay it from Bookings. A negative amount is credit Matlao owes the seller.</p>
      {!view.owing.length ? <p className="ct-muted">No seller owes anything.</p> : <ul className="ap-list">{view.owing.map(o => <li key={o.sellerAccountId}>
        <strong>{o.sellerName}</strong> · {bookingMoney(String(view.settings.currency ?? "GHS"), Math.abs(o.owedMinor))}{o.owedMinor < 0 ? " credit" : " owed"}
        {admin && <OwedAdjust sellerId={o.sellerAccountId} busy={busy} onSave={(amountMinor, note) => run(`/api/admin/bookings/sellers/${encodeURIComponent(o.sellerAccountId)}/owed`, "POST", { amountMinor, note }, "Balance changed.")} />}
      </li>)}</ul>}
    </section>

    <section className="ap-section"><h2>Settings</h2>
      {!admin ? <p className="ct-muted">Only admins change these.</p> : <>
        <label className="ap-switch"><input type="checkbox" checked={draft.enabled === true} onChange={e => setDraft({ ...draft, enabled: e.target.checked })} /> Bookings on</label>
        <label className="ap-switch"><input type="checkbox" checked={draft.homeMustExceedSalon === true} onChange={e => setDraft({ ...draft, homeMustExceedSalon: e.target.checked })} /> Home service fee must be higher than the salon fee (owner rule)</label>
        <label className="ap-switch"><input type="checkbox" checked={draft.sellerOwesRefunds === true} onChange={e => setDraft({ ...draft, sellerOwesRefunds: e.target.checked })} /> When a paid booking is refunded, the seller owes Matlao their share, also when the client paid too late (owner rule). Turn it off only if Paystack already takes that share from the seller.</label>
        <div className="ap-grid">
          {FIELDS.map(([key, label, hint]) => <label className="ct-field" key={key}>{label}{key === "currency" ? <input value={String(draft[key] ?? "")} onChange={e => setDraft({ ...draft, [key]: e.target.value })} />
            : <NumberBox decimals={MONEY_KEYS.includes(key) ? 2 : 0} value={String(draft[key] ?? "")} onText={value => setDraft({ ...draft, [key]: value })} />}{hint && <small className="ap-hint">{hint}</small>}</label>)}
          <label className="ct-field">Who pays Paystack’s charge<select value={String(draft.paystackFeeBearer)} onChange={e => setDraft({ ...draft, paystackFeeBearer: e.target.value })}><option value="subaccount">The seller</option><option value="account">Matlao</option></select></label>
          <label className="ct-field">Several clients at once, from plan<select value={String(draft.capacityFromPlan)} onChange={e => setDraft({ ...draft, capacityFromPlan: e.target.value })}>{PLANS.map(plan => <option key={plan}>{plan}</option>)}</select><small className="ap-hint">Owner rule: above Plus, so Pro.</small></label>
          <label className="ct-field">Opening hours and days off, from plan<select value={String(draft.hoursFromPlan)} onChange={e => setDraft({ ...draft, hoursFromPlan: e.target.value })}>{PLANS.map(plan => <option key={plan}>{plan}</option>)}</select><small className="ap-hint">Owner rule: Plus.</small></label>
          <label className="ct-field">Confirmation on WhatsApp, from plan<select value={String(draft.whatsappFromPlan)} onChange={e => setDraft({ ...draft, whatsappFromPlan: e.target.value })}>{PLANS.map(plan => <option key={plan}>{plan}</option>)}</select><small className="ap-hint">Owner rule: Max.</small></label>
          <label className="ct-field">Public holidays sellers can close on<textarea rows={8} value={String(draft.publicHolidays ?? "")} onChange={e => setDraft({ ...draft, publicHolidays: e.target.value })} /><small className="ap-hint">One a line, such as “2027-03-06 Independence Day”. Add the Eid days and any day the government moves when they are announced.</small></label>
        </div>
        {view.updated && <p className="ct-muted">Last changed {new Date(view.updated.at).toLocaleString("en-GB")}.</p>}
        <button type="button" className="ct-button" disabled={busy} onClick={save}>Save booking settings</button>
      </>}
    </section>

    <section className="ap-section"><h2>Latest bookings</h2>
      {!view.bookings.length ? <p className="ct-muted">Nothing yet.</p> : <div className="ct-admin-table-wrap"><table className="ct-admin-table">
        <thead><tr><th scope="col">Booked for</th><th scope="col">Service</th><th scope="col">Client / seller</th><th scope="col">Fee</th><th scope="col">Matlao</th><th scope="col">Status</th></tr></thead>
        <tbody>{view.bookings.slice(0, 100).map(b => <tr key={b.id}><td>{new Date(b.startsAt).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" })}</td><td>{b.service.name} · {b.mode}</td><td>{b.clientName} / {b.sellerName}</td><td>{bookingMoney(b.currency, b.feeMinor)}{b.simulated ? <small> simulated</small> : null}</td><td>{bookingMoney(b.currency, b.matlaoFeeMinor)}<small> {b.feeReason}{b.matlaoDueMinor && b.matlaoDueMinor > b.matlaoFeeMinor - (b.debtRecoveredMinor ?? 0) ? `, ${bookingMoney(b.currency, b.matlaoDueMinor - (b.matlaoFeeMinor - (b.debtRecoveredMinor ?? 0)))} owed` : ""}{b.debtRecoveredMinor ? `, ${bookingMoney(b.currency, b.debtRecoveredMinor)} debt recovered` : ""}</small></td><td>{b.statusLabel}</td></tr>)}</tbody>
      </table></div>}
    </section>
  </div>;
}

/** Staff change a seller's balance: a write-off or correction, always with a reason (admins only, recent password). */
function OwedAdjust({ sellerId, busy, onSave }: { sellerId: string; busy: boolean; onSave(amountMinor: number, note: string): Promise<void> | void }) {
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [issue, setIssue] = useState("");
  function submit() {
    const m = /^(-)?(\d{1,7})(?:\.(\d{1,2}))?$/.exec(amount.trim());
    if (!m || !note.trim()) { setIssue("Enter an amount such as -20 or 15.50, and a reason."); return; }
    const minor = (Number(m[2]) * 100 + Number((m[3] ?? "").padEnd(2, "0"))) * (m[1] ? -1 : 1);
    if (!minor) { setIssue("The change can’t be zero."); return; }
    setIssue(""); void onSave(minor, note.trim());
  }
  return <div className="ap-grid" key={sellerId}>
    <label className="ct-field">Change (minus reduces what they owe)<input inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} placeholder="-20.00" /></label>
    <label className="ct-field">Reason<input maxLength={500} value={note} onChange={e => setNote(e.target.value)} /></label>
    <div className="mb-actions"><button type="button" className="ct-button ct-button-soft" disabled={busy} onClick={submit}>Change balance</button></div>
    {issue && <p className="ct-error-text" role="alert">{issue}</p>}
  </div>;
}
