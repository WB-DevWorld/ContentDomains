"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { viewerScope } from "./social-scope";
import { Loading, Problem } from "./Shell";
import { bookingMoney } from "./bookings-shared";

// Admin > Bookings (M-133): every number of the bookings fee rules, totals, no-show reports
// to decide, and refunds that need a hand. Staff with a review role decide reports; settings
// and marking a refund done by hand need the admin role.
type Settings = Record<string, number | boolean | string>;
type Row = {
  id: string; service: { name: string }; mode: string; startsAt: string; status: string; statusLabel: string; currency: string; feeMinor: number; matlaoFeeMinor: number; feeReason: string;
  simulated: boolean; refundStatus: string; refundNote: string | null; disputeNote: string | null; staffNote: string | null; clientName: string; sellerName: string; paystackReference: string | null; createdAt: string;
};
type View = {
  settings: Settings; updated: { by: string | null; at: string } | null; paymentsClosed: string | null; simulated: boolean; sellers: number;
  totals: { currency: string; simulated: boolean; bookings: number; feesMinor: number; matlaoFeesMinor: number; refundedMinor: number; charged: number; free: number }[];
  bookings: Row[];
};

const MONEY_KEYS = ["minimumFeeMinor", "maximumFeeMinor", "newClientTierThresholdMinor", "newClientMinimumMinor", "newClientMaximumMinor"];
const FIELDS: [string, string, string?][] = [
  ["currency", "Currency"],
  ["minimumFeeMinor", "Lowest booking fee a seller may set"], ["maximumFeeMinor", "Highest booking fee a seller may set"],
  ["introFreeNewClients", "First new clients free, per seller", "Owner rule: 50."], ["monthlyFreeNewClients", "Then free new clients each month", "Owner rule: 5."],
  ["newClientRateBps", "Matlao fee, basis points of the first booking", "1000 = 10% (owner rule)."],
  ["newClientTierThresholdMinor", "Lower rate starts above this booking amount", "Owner rule: 1,000 (where the fee reaches 100)."],
  ["newClientUpperRateBps", "Matlao fee above that amount, basis points", "500 = 5% (owner rule)."],
  ["newClientMinimumMinor", "Matlao fee at least"], ["newClientMaximumMinor", "Matlao fee at most", "0 = no cap (owner rule)."],
  ["paymentWindowMinutes", "Minutes to pay before a booking lapses"], ["maxDaysAhead", "Book up to this many days ahead"], ["minimumNoticeHours", "Shortest notice, hours"],
  ["sellerAnswerHours", "Hours a seller has to confirm (then declined and refunded)"], ["noShowReportHours", "Hours after the time a client may report a no-show"],
];

export default function AdminBookings() {
  return <AccountRequired><Content /></AccountRequired>;
}

function Content() {
  const { session } = useSession();
  const allowed = !!(session?.capabilities.platformSettings || session?.capabilities.editorialReview);
  const admin = session?.capabilities.platformSettings === true;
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
    for (const [k, v] of Object.entries(s)) d[k] = typeof v === "boolean" ? v : MONEY_KEYS.includes(k) ? (Number(v) / 100).toFixed(2) : String(v);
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
    try { await api(path, { method, csrfToken: session.csrfToken, body }); setReceipt(done); result.reload(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  function save() {
    const body: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(draft!)) {
      if (typeof v === "boolean") body[k] = v;
      else if (k === "currency" || k === "paystackFeeBearer") body[k] = v.trim();
      else if (MONEY_KEYS.includes(k)) { const m = /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(v.trim()); if (!m) { setIssue("Enter amounts as plain numbers, for example 5.00."); return; } body[k] = Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0")); }
      else body[k] = Number(v);
    }
    void run("/api/admin/bookings/settings", "PUT", body, "Booking settings saved.");
  }
  const act = (id: string, action: string, done: string) => run(`/api/admin/bookings/${encodeURIComponent(id)}/steps`, "POST", { action, note: notes[id] ?? "" }, done);
  const attention = view.bookings.filter(b => ["disputed", "needs_review"].includes(b.status) || ["due", "failed"].includes(b.refundStatus));

  return <div className="ct-page ct-settings-page ap-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Admin</span><h1>Bookings</h1>
      <p>Clients prepay each seller’s booking fee through Paystack, straight to the seller’s subaccount. Matlao’s new-client fee is taken in the same payment. Refunded only when the seller declines, cancels or doesn’t show (M-133).</p></div>
      <button className="ct-button ct-button-soft" type="button" onClick={result.reload} disabled={result.loading}>Refresh</button></header>
    {issue && <p className="ct-error-text" role="alert">{issue}</p>}
    {receipt && <p className="mb-notice" role="status">{receipt}</p>}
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
        {b.disputeNote && <small> Client: {b.disputeNote}</small>}{b.staffNote && <small> {b.staffNote}</small>}{b.refundNote && <small> {b.refundNote}</small>}{b.paystackReference && <small> Paystack {b.paystackReference}</small>}
        <label className="ct-field">Note<input value={notes[b.id] ?? ""} onChange={e => setNotes({ ...notes, [b.id]: e.target.value })} /></label>
        <div className="mb-actions">
          {b.status === "disputed" && <><button type="button" className="ct-button" disabled={busy} onClick={() => void act(b.id, "seller_no_show", "Refund sent.")}>Seller didn’t show: refund</button><button type="button" className="ct-button ct-button-soft" disabled={busy} onClick={() => void act(b.id, "client_kept", "Report closed. Fee stays with the seller.")}>Keep fee with seller</button></>}
          {b.status === "needs_review" && <button type="button" className="ct-button ct-button-soft" disabled={busy} onClick={() => void act(b.id, "check_payment", "Checked with Paystack.")}>Check with Paystack</button>}
          {b.refundStatus === "failed" && <button type="button" className="ct-button ct-button-soft" disabled={busy} onClick={() => void act(b.id, "retry_refund", "Refund sent again.")}>Try refund again</button>}
          {admin && ["due", "failed", "requested"].includes(b.refundStatus) && <button type="button" className="ct-button ct-button-soft" disabled={busy} onClick={() => void act(b.id, "mark_refunded", "Marked as refunded.")}>Refunded by hand (say how in the note)</button>}
        </div>
      </li>)}</ul>}
    </section>

    <section className="ap-section"><h2>Settings</h2>
      {!admin ? <p className="ct-muted">Only admins change these.</p> : <>
        <label className="ap-switch"><input type="checkbox" checked={draft.enabled === true} onChange={e => setDraft({ ...draft, enabled: e.target.checked })} /> Bookings on</label>
        <label className="ap-switch"><input type="checkbox" checked={draft.homeMustExceedSalon === true} onChange={e => setDraft({ ...draft, homeMustExceedSalon: e.target.checked })} /> Home service fee must be higher than the salon fee (owner rule)</label>
        <label className="ap-switch"><input type="checkbox" checked={draft.feeMustCoverMatlaoFee !== false} onChange={e => setDraft({ ...draft, feeMustCoverMatlaoFee: e.target.checked })} /> A booking fee must be at least Matlao’s new-client fee for that service’s price</label>
        <div className="ap-grid">
          {FIELDS.map(([key, label, hint]) => <label className="ct-field" key={key}>{label}<input value={String(draft[key] ?? "")} onChange={e => setDraft({ ...draft, [key]: e.target.value })} />{hint && <small className="ap-hint">{hint}</small>}</label>)}
          <label className="ct-field">Who pays Paystack’s charge<select value={String(draft.paystackFeeBearer)} onChange={e => setDraft({ ...draft, paystackFeeBearer: e.target.value })}><option value="subaccount">The seller</option><option value="account">Matlao</option></select></label>
        </div>
        {view.updated && <p className="ct-muted">Last changed {new Date(view.updated.at).toLocaleString("en-GB")}.</p>}
        <button type="button" className="ct-button" disabled={busy} onClick={save}>Save booking settings</button>
      </>}
    </section>

    <section className="ap-section"><h2>Latest bookings</h2>
      {!view.bookings.length ? <p className="ct-muted">Nothing yet.</p> : <div className="ct-admin-table-wrap"><table className="ct-admin-table">
        <thead><tr><th scope="col">Booked for</th><th scope="col">Service</th><th scope="col">Client / seller</th><th scope="col">Fee</th><th scope="col">Matlao</th><th scope="col">Status</th></tr></thead>
        <tbody>{view.bookings.slice(0, 100).map(b => <tr key={b.id}><td>{new Date(b.startsAt).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" })}</td><td>{b.service.name} · {b.mode}</td><td>{b.clientName} / {b.sellerName}</td><td>{bookingMoney(b.currency, b.feeMinor)}{b.simulated ? <small> simulated</small> : null}</td><td>{bookingMoney(b.currency, b.matlaoFeeMinor)}<small> {b.feeReason}</small></td><td>{b.statusLabel}</td></tr>)}</tbody>
      </table></div>}
    </section>
  </div>;
}
