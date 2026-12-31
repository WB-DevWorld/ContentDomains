"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, errorText } from "./api";
import { SavedNote } from "./saved-note";
import { NumberBox, numbersReady } from "./number-box";
import { useResource } from "./resource";
import { hasDuty } from "./admin-sections";
import { AccountRequired, useSession } from "./session";
import { viewerScope } from "./social-scope";
import { Loading, Problem } from "./Shell";
import { postPath, profilePath } from "./mode";
import { viewsText } from "./promote-plan";
import { formatMicros, formatMinor, microsInput, parseMicros, typedMinor } from "./promotion-rules";

// Admin > Promotions (M-058): campaign prices and rules, the review queue, suspensions,
// settlement, refund obligations, per-campaign ledgers, invalid traffic and campaign
// revenue. Refunds are made by staff in WooCommerce; this page shows what is owed.
type Settings = {
  enabled: boolean; currency: string; baseImpressionMicros: number; basePriceApproved: boolean; clickMultiplier: number; enquiryMultiplier: number;
  minimumBudgetMinor: number; maximumBudgetMinor: number; deliveryDays: number; attributionHours: number; settleWithinHours: number;
  viewabilityPercent: number; viewabilityMs: number; extensionsAllowed: number; maxSponsoredSlots: number; feedRailSlots?: number; requireMeasuredAudience: boolean;
  minimumWeeklyViewers: number; fallbackCountry: string; countries: Record<string, string>;
};
type Campaign = {
  id: string; status: string; statusLabel: string; simulated: boolean; payer: { id: string; displayName: string };
  post: { id: string; title: string; creator: { id: string; displayName: string } }; country: string; place: { name: string } | null;
  beneficiary: { displayName: string; offeringName: string } | null; currency: string; budgetMinor: number; baseImpressionMicros: number; maxMultiple: number;
  audienceViewers: number | null; audienceMeasured: boolean; endsAt: string | null; settlesAt: string | null; decisionReason: string | null; note: string | null; wooOrderId: number | null;
  delivery: { impressions: number; clicks: number; enquiries: number; spentMicros: number; reservedMicros: number; availableMicros: number; bookings: number | null };
  settlement: null | { refundMinor: number | null; refundReason: string | null; refundStatus: string };
  invalidTraffic: Record<string, number>;
};
type Revenue = { currency: string; simulated: boolean; campaigns: number; paidMinor: number; refundedMinor: number; refundDueMinor: number; netMinor: number };
type View = {
  settings: Settings; updated: { by: string | null; at: string } | null;
  payments: { mode: string; simulated: boolean; woocommerce: string | null; checkoutClosed: string | null; tokenSecretConfigured: boolean };
  campaigns: Campaign[]; revenue: Revenue[];
};
type Ledger = { entries: { id: string; kind: string; amountMicros: number; at: string }[]; invalidTraffic: { day: string; reason: string; count: number }[] };

const NUMBERS: [keyof Settings, string, string?][] = [
  ["clickMultiplier", "Click total (× b)", "4 means an impression with a click costs 4b in all"],
  ["enquiryMultiplier", "Enquiry total (× b)", "6 means an impression with an enquiry costs 6b in all"],
  ["deliveryDays", "Delivery days"], ["attributionHours", "Attribution window (hours)"], ["settleWithinHours", "Settle within (hours after the window)"],
  ["viewabilityPercent", "Visible share for an impression (%)"], ["viewabilityMs", "Visible time for an impression (ms)"],
  ["extensionsAllowed", "Extensions per campaign (0–104)"], ["maxSponsoredSlots", "Sponsored slots per search (0–3)"], ["feedRailSlots", "Sponsored cards in the Feed column (0–2)"], ["minimumWeeklyViewers", "Minimum searchers in 7 days"],
];

export default function AdminPromotions() {
  return <AccountRequired><AdminPromotionsContent /></AccountRequired>;
}

function AdminPromotionsContent() {
  const { session } = useSession();
  const allowed = hasDuty(session, "promotions.view");
  const reviews = hasDuty(session, "promotions.review");
  const settles = hasDuty(session, "promotions.settle");
  const admin = session?.capabilities.platformSettings === true;
  const result = useResource<View>(allowed ? "/api/admin/promotions" : null, viewerScope(session));
  const [draft, setDraft] = useState<Record<string, string | boolean> | null>(null);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [ledgers, setLedgers] = useState<Record<string, Ledger>>({});
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [receipt, setReceipt] = useState("");
  useEffect(() => {
    const s = result.data?.settings;
    if (!s) return;
    setDraft({
      ...Object.fromEntries(NUMBERS.map(([key]) => [key, String(s[key] ?? "")])), enabled: s.enabled, currency: s.currency, basePriceApproved: s.basePriceApproved,
      requireMeasuredAudience: s.requireMeasuredAudience, base: microsInput(s.baseImpressionMicros), minimumBudget: formatMinor("", s.minimumBudgetMinor).trim(),
      maximumBudget: formatMinor("", s.maximumBudgetMinor).trim().replace(/,/g, ""), fallbackCountry: s.fallbackCountry,
      countries: Object.entries(s.countries).map(([code, name]) => `${code}=${name}`).join("\n"),
    });
  }, [result.data]);

  if (!session) return <div className="ct-page"><Loading text="Checking your account…" /></div>;
  if (!allowed) return <div className="ct-page"><div className="ct-empty"><h1>This page isn’t available for your account.</h1><Link className="ct-button" href="/">Return to the feed</Link></div></div>;
  if (result.error) return <div className="ct-page"><Problem message={result.error} retry={result.reload} /></div>;
  const view = result.data;
  if (!view || !draft) return <div className="ct-page"><Loading text="Opening promotions…" /></div>;

  async function run(path: string, method: "PUT" | "POST", body: unknown, done: string) {
    if (!session) return;
    setBusy(true); setIssue(""); setReceipt("");
    try { await api(path, { method, csrfToken: session.csrfToken, body }); setReceipt(done); result.reload(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  function save() {
    if (!numbersReady()) return;
    const d = draft!;
    const base = parseMicros(String(d.base));
    const minimum = typedMinor(String(d.minimumBudget), "");
    const maximum = typedMinor(String(d.maximumBudget), "");
    if (base === null || minimum === null || maximum === null) { setIssue("Enter prices like 0.015 and 15.00. A comma may only separate thousands, as in 1,250."); return; }
    const countries = Object.fromEntries(String(d.countries).split("\n").map(line => line.split("=")).filter(parts => parts.length === 2).map(([code, name]) => [code.trim().toUpperCase(), name.trim()]));
    void run("/api/admin/promotions/settings", "PUT", {
      enabled: d.enabled, currency: String(d.currency).trim().toUpperCase(), baseImpressionMicros: base, basePriceApproved: d.basePriceApproved,
      minimumBudgetMinor: minimum, maximumBudgetMinor: maximum, requireMeasuredAudience: d.requireMeasuredAudience,
      fallbackCountry: String(d.fallbackCountry).trim().toUpperCase(), countries,
      ...Object.fromEntries(NUMBERS.map(([key]) => [key, Number(d[key])])),
    }, "Promotion settings saved.");
  }
  const step = (c: Campaign, action: string, done: string) => run(`/api/admin/promotions/${encodeURIComponent(c.id)}/steps`, "POST", { action, reason: reasons[c.id] ?? "" }, done);
  async function openLedger(c: Campaign) {
    try { const ledger = await api<Ledger>(`/api/admin/promotions/${encodeURIComponent(c.id)}/ledger`); setLedgers({ ...ledgers, [c.id]: ledger }); }
    catch (error) { setIssue(errorText(error)); }
  }
  const field = (key: string, label: string, hint?: string) => <label className="ct-field" key={key}>{label}<input value={String(draft[key])} onChange={event => setDraft({ ...draft, [key]: event.target.value })} />{hint && <small className="ap-hint">{hint}</small>}</label>;
  const toggle = (key: string, label: string) => <label className="ap-switch"><input type="checkbox" checked={draft[key] === true} onChange={event => setDraft({ ...draft, [key]: event.target.checked })} /> {label}</label>;
  const queue = view.campaigns.filter(c => ["in_review", "needs_review"].includes(c.status));
  const refunds = view.campaigns.filter(c => c.settlement?.refundStatus === "due");
  const reason = (c: Campaign, label: string) => <input aria-label={label} placeholder="Reason" value={reasons[c.id] ?? ""} onChange={event => setReasons({ ...reasons, [c.id]: event.target.value })} />;
  const money = (c: Campaign) => formatMinor(c.currency, c.budgetMinor);

  return <div className="ct-page ct-settings-page ap-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Admin settings</span><h1>Promotions</h1>
      <p>Paid post promotion. Review campaigns before delivery, suspend suspicious ones and settle. Nothing is refunded as cash: a declined campaign is credited to the payer’s wallet; settings changes need the admin role, ask you to confirm it’s you and are recorded under your name.</p></div>
      <button className="ct-button ct-button-soft" type="button" onClick={result.reload} disabled={result.loading}>Refresh</button></header>
    <SavedNote issue={issue} receipt={receipt} />

    <section className="ap-section"><h2>Payments and revenue</h2>
      <dl className="ap-facts">
        <div><dt>Payments</dt><dd>{view.payments.simulated ? "Simulated (staging only)" : view.payments.mode === "off" ? "Off" : view.payments.mode}</dd></div>
        <div><dt>WooCommerce</dt><dd>{view.payments.woocommerce ?? "Not connected"}</dd></div>
        <div><dt>Member checkout</dt><dd>{view.payments.checkoutClosed ?? "Open"}</dd></div>
        <div><dt>Impression token secret</dt><dd>{view.payments.tokenSecretConfigured ? "Set" : "Generated at start-up (set PROMOTION_TOKEN_SECRET)"}</dd></div>
      </dl>
      {view.revenue.length === 0 ? <p className="ct-muted">No paid campaigns yet.</p> : <div className="ct-admin-table-wrap"><table className="ct-admin-table">
        <thead><tr><th scope="col">Payments</th><th scope="col">Paid campaigns</th><th scope="col">Received</th><th scope="col">Refunded</th><th scope="col">Refunds owed</th><th scope="col">Net</th></tr></thead>
        <tbody>{view.revenue.map(r => <tr key={r.currency + r.simulated}><td>{r.simulated ? `${r.currency} · simulated, no money` : `${r.currency} · verified in WooCommerce`}</td><td>{r.campaigns}</td><td>{formatMinor(r.currency, r.paidMinor)}</td><td>{formatMinor(r.currency, r.refundedMinor)}</td><td>{formatMinor(r.currency, r.refundDueMinor)}</td><td>{formatMinor(r.currency, r.netMinor)}</td></tr>)}</tbody>
      </table></div>}
    </section>

    <section className="ap-section" aria-labelledby="apr-queue"><h2 id="apr-queue">Review queue ({queue.length})</h2>
      {queue.length === 0 ? <p className="ct-muted">Nothing waiting.</p> : <div className="ct-admin-table-wrap"><table className="ct-admin-table">
        <thead><tr><th scope="col">Campaign</th><th scope="col">Audience</th><th scope="col">Decision</th></tr></thead>
        <tbody>{queue.map(c => <tr key={c.id}>
          <td><Link href={postPath(c.post.id)}><strong>{c.post.title}</strong></Link><small>By {c.post.creator.displayName}{c.payer.id !== c.post.creator.id ? ` · promoted by ${c.payer.displayName}` : ""} · {money(c)}{c.simulated ? " · simulated" : ""}{c.wooOrderId ? ` · WooCommerce ${c.wooOrderId}` : ""}</small>{c.note && <small>{c.note}</small>}</td>
          <td>{c.place?.name ?? c.country}<small>Buys {viewsText(c.budgetMinor, c.baseImpressionMicros, c.maxMultiple)}{c.audienceMeasured ? ` · ${c.audienceViewers ?? 0} searchers last week` : " · audience not measured"}{c.beneficiary ? ` · enquiries for ${c.beneficiary.displayName}` : ""}</small></td>
          <td>{!reviews ? <small>Someone who reviews campaigns decides this.</small> : <div className="ct-admin-plan-form">
            {reason(c, "Reason shown to the member")}
            {c.status === "in_review" && <button className="ct-button" type="button" disabled={busy} onClick={() => void step(c, "approve", "Campaign approved; delivery has started.")}>Approve</button>}
            <button className="ct-button ct-button-soft" type="button" disabled={busy} onClick={() => void step(c, "decline", "Declined. The full amount is back in the payer’s wallet.")}>Decline and pay back to wallet</button>
          </div>}</td>
        </tr>)}</tbody>
      </table></div>}
    </section>

    <section className="ap-section" aria-labelledby="apr-refunds"><h2 id="apr-refunds">Refunds to make in WooCommerce ({refunds.length})</h2>
      {refunds.length === 0 ? <p className="ct-muted">No refunds owed.</p> : <ul className="ap-list">{refunds.map(c => <li key={c.id}>
        <strong>{c.payer.displayName}</strong> · {c.settlement?.refundMinor === null ? "what WooCommerce received" : formatMinor(c.currency, c.settlement?.refundMinor ?? 0)} · {c.settlement?.refundReason?.replace(/_/g, " ")}{c.wooOrderId ? ` · order ${c.wooOrderId}` : ""}
        {settles && c.wooOrderId && <button className="ct-text-button" type="button" disabled={busy} onClick={() => void step(c, "check-refund", "Checked with WooCommerce.")}>Check WooCommerce</button>}
      </li>)}</ul>}
      <small className="ap-hint">Make the refund on the WooCommerce order. It is marked refunded here once WooCommerce reports it.</small>
    </section>

    <section className="ap-section" aria-labelledby="apr-all"><h2 id="apr-all">Campaigns</h2>
      {view.campaigns.length === 0 ? <p className="ct-muted">No campaigns yet.</p> : <div className="ct-admin-table-wrap"><table className="ct-admin-table">
        <thead><tr><th scope="col">Campaign</th><th scope="col">Status</th><th scope="col">Delivery</th><th scope="col">Invalid traffic</th><th scope="col">Step</th></tr></thead>
        <tbody>{view.campaigns.map(c => <tr key={c.id}>
          <td><Link href={postPath(c.post.id)}>{c.post.title}</Link><small><Link href={profilePath(c.payer.id)}>{c.payer.displayName}</Link> · {money(c)} · {c.place?.name ?? c.country}</small></td>
          <td><span className="ct-admin-badge">{c.statusLabel}{c.simulated ? " · simulated" : ""}</span>{c.decisionReason && <small>{c.decisionReason}</small>}{c.settlement && <small>Refund {c.settlement.refundMinor === null ? "owed" : formatMinor(c.currency, c.settlement.refundMinor)} · {c.settlement.refundStatus}</small>}</td>
          <td>{c.delivery.impressions.toLocaleString("en-GB")} impressions<small>Can buy {viewsText(c.budgetMinor, c.baseImpressionMicros, c.maxMultiple)} · {c.delivery.clicks} clicks · {c.delivery.enquiries} enquiries{c.delivery.bookings != null ? ` · ${c.delivery.bookings} bookings` : ""} · spent {formatMicros(c.currency, c.delivery.spentMicros)} · reserved {formatMicros(c.currency, c.delivery.reservedMicros)}</small></td>
          <td>{Object.keys(c.invalidTraffic).length ? Object.entries(c.invalidTraffic).map(([k, n]) => `${k.replace(/_/g, " ")} ${n}`).join(", ") : "None"}</td>
          <td><div className="ct-admin-plan-form">
            {reviews && c.status === "active" && <>{reason(c, "Reason for suspending")}<button className="ct-button ct-button-soft" type="button" disabled={busy} onClick={() => void step(c, "suspend", "Campaign suspended.")}>Suspend</button></>}
            {settles && ["ended", "suspended"].includes(c.status) && <button className="ct-button" type="button" disabled={busy} onClick={() => void step(c, "settle", "Campaign settled.")}>Settle now</button>}
            <button className="ct-text-button" type="button" onClick={() => void openLedger(c)}>Ledger</button>
          </div>
          {ledgers[c.id] && <details open><summary>Ledger ({ledgers[c.id].entries.length})</summary><ul className="ap-list">{ledgers[c.id].entries.slice(0, 100).map(e => <li key={e.id}>{new Date(e.at).toLocaleString("en-GB")} · {e.kind} · {formatMicros(c.currency, e.amountMicros)}</li>)}</ul></details>}
          </td>
        </tr>)}</tbody>
      </table></div>}
    </section>

    {admin && <section className="ap-section"><h2>Prices and rules</h2>
      {toggle("enabled", "Promotions open")}
      {toggle("basePriceApproved", "The owner approved this base price (opens real checkout)")}
      <div className="ap-rules">
        {field("currency", "Currency")}
        {field("base", "Base impression price b", "In the currency, up to six decimals, for example 0.015")}
        {field("minimumBudget", "Minimum budget")}
        {field("maximumBudget", "Maximum budget")}
        {NUMBERS.map(([key, label, hint]) => <label className="ct-field" key={key}>{label}<NumberBox value={String(draft[key])} onText={value => setDraft({ ...draft, [key]: value })} />{hint && <small className="ap-hint">{hint}</small>}</label>)}
        {field("fallbackCountry", "Country when unknown", "Used when neither the network edge nor the searched place gives a country; empty for none")}
      </div>
      {toggle("requireMeasuredAudience", "Refuse campaigns for a place where fewer people searched in 7 days than the minimum above")}
      <label className="ct-field">Audience countries (one per line, CODE=Name)<textarea rows={3} value={String(draft.countries)} onChange={event => setDraft({ ...draft, countries: event.target.value })} /></label>
      <div className="ap-save"><button className="ct-button" type="button" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save promotion settings"}</button>
        <small>{view.updated ? `Last changed ${new Date(view.updated.at).toLocaleDateString()}` : "Defaults from migration 0037; the base price is a placeholder"}</small></div>
    </section>}
  </div>;
}
