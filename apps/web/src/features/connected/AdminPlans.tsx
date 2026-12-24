"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { viewerScope } from "./social-scope";
import { Loading, Problem } from "./Shell";

// Admin > Plans (M-052): prices, allowances and renewal rules, the payment connection,
// current memberships and payments that need a person. Changes need a recent password,
// are audited, and apply to new invoices only; an open invoice keeps its price.
type Interval = "monthly" | "quarterly" | "annual";
const INTERVALS: Interval[] = ["monthly", "quarterly", "annual"];
const PLANS = ["Free", "Basic", "Plus", "Pro", "Max", "Ultra"] as const;
type PlanEntry = { prices: Record<Interval, number>; summary: string; allowances: Record<string, number> };
type PlanSettings = { currency: string; termsVersion: number; plans: Record<string, PlanEntry>; localPrices?: Record<string, Record<string, Record<Interval, number>>> };
type Provider = "woocommerce" | "paystack" | "medusa";
type Billing = { reminderDays: number[]; graceDays: number; cleanupDays: number; intervals: Record<Interval, boolean>; checkoutEnabled: boolean };
// M-131: monthly Promote credit per plan and the extra-seat price, in pesewas.
type Business = { currency: string; promoteCreditMinor: Record<"Pro" | "Max" | "Ultra", number>; extraSeatMinor: number; extraSeatsOnSale: boolean };
const CREDIT_PLANS = ["Pro", "Max", "Ultra"] as const;
const cedis = (minor: number) => String(minor / 100);
const pesewas = (value: string) => Math.round(Number(value) * 100);
type View = {
  business?: Business; businessUpdated?: { by: string | null; at: string } | null;
  plans: PlanSettings; billing: Billing; updated: Record<"plans" | "billing", { by: string | null; at: string } | null>;
  allowances: { key: string; label: string; enforced: boolean }[];
  server: { mode: "off" | "simulate" | "test" | "live"; woocommerce: string | null; checkoutOpen: boolean; reason: string | null;
    // M-119: which service takes new plan payments; Paystack keys as set or not, never their values.
    provider?: Provider;
    medusa?: { ready: boolean; problem: string | null; webhookPath: string; returnPath: string };
    paystack?: { secretKeySet: boolean; publicKeySet: boolean; ready: boolean; problem: string | null; webhookPath: string; callbackPath: string } };
  subscriptions: { accountId: string; displayName: string; handle: string | null; plan: string; accountPlan: string; interval: Interval; status: string; paidThrough: string; scheduledPlan: string | null; cleanupDueAt: string | null }[];
  invoices: { id: string; accountId: string; displayName: string; plan: string; interval: Interval; amount: number; currency: string; status: string; wooOrderId: number | null; paymentMethod: string | null; createdAt: string; note: string | null; provider?: string; paystackReference?: string | null; medusaOrder?: number | null }[];
};
const day = (value: string) => new Date(value).toLocaleDateString();
const PROVIDER: Record<Provider, string> = { woocommerce: "WooCommerce", paystack: "Paystack", medusa: "Medusa, on Paystack’s page" };
/** Where an invoice's money is, for staff to look it up: the WooCommerce order or the Paystack reference. */
const orderOf = (invoice: View["invoices"][number]) => invoice.provider === "medusa" ? (invoice.medusaOrder ? `Medusa order ${invoice.medusaOrder}` : `Paystack ${invoice.paystackReference ?? "reference missing"}, no Medusa order yet`) : invoice.provider === "paystack" ? `Paystack ${invoice.paystackReference ?? "reference missing"}` : invoice.provider === "wallet" ? "Matlao wallet" : invoice.provider === "simulated" ? "Simulated (staging)" : `WooCommerce order ${invoice.wooOrderId ?? "none"}`;
const yesNo = (value: boolean | undefined) => value ? "Set" : "Not set";
const MODE: Record<View["server"]["mode"], string> = { off: "Off", simulate: "Simulated payments (staging only)", test: "Test payments", live: "Live payments" };

export default function AdminPlans() {
  return <AccountRequired><AdminPlansContent /></AccountRequired>;
}

function AdminPlansContent() {
  const { session } = useSession();
  const allowed = session?.capabilities.platformSettings === true;
  const result = useResource<View>(allowed ? "/api/admin/billing" : null, viewerScope(session));
  const [plans, setPlans] = useState<PlanSettings | null>(null);
  const [billing, setBilling] = useState<Billing | null>(null);
  const [reminders, setReminders] = useState("");
  const [busy, setBusy] = useState("");
  const [issue, setIssue] = useState("");
  const [receipt, setReceipt] = useState("");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [business, setBusiness] = useState<Business | null>(null);
  useEffect(() => {
    if (!result.data) return;
    setBusiness(result.data.business ? structuredClone(result.data.business) : null);
    setPlans(structuredClone(result.data.plans)); setBilling(structuredClone(result.data.billing)); setReminders(result.data.billing.reminderDays.join(", "));
  }, [result.data]);

  if (!session) return <div className="ct-page"><Loading text="Checking your account…" /></div>;
  if (!allowed) return <div className="ct-page"><div className="ct-empty"><h1>This page isn’t available for your account.</h1><Link className="ct-button" href="/">Return to the feed</Link></div></div>;
  if (result.error) return <div className="ct-page"><Problem message={result.error} retry={result.reload} /></div>;
  const view = result.data;
  if (!view || !plans || !billing) return <div className="ct-page"><Loading text="Opening plans…" /></div>;

  async function run(label: string, path: string, method: "PUT" | "POST", body: unknown, done: string) {
    if (!session) return;
    setBusy(label); setIssue(""); setReceipt("");
    try { await api(path, { method, csrfToken: session.csrfToken, body }); setReceipt(done); result.reload(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(""); }
  }
  const setPrice = (plan: string, interval: Interval, value: string) => setPlans(current => current && ({ ...current, plans: { ...current.plans, [plan]: { ...current.plans[plan], prices: { ...current.plans[plan].prices, [interval]: Number(value) } } } }));
  const setAllowance = (plan: string, key: string, value: string) => setPlans(current => current && ({ ...current, plans: { ...current.plans, [plan]: { ...current.plans[plan], allowances: { ...current.plans[plan].allowances, [key]: Number(value) } } } }));
  const setSummary = (plan: string, value: string) => setPlans(current => current && ({ ...current, plans: { ...current.plans, [plan]: { ...current.plans[plan], summary: value } } }));
  const setLocal = (currency: string, plan: string, interval: Interval, value: string) => setPlans(current => current && ({ ...current, localPrices: { ...current.localPrices, [currency]: { ...current.localPrices?.[currency], [plan]: { ...current.localPrices?.[currency]?.[plan]!, [interval]: Number(value) } } } }));
  const plansDirty = JSON.stringify(plans.plans) !== JSON.stringify(view.plans.plans) || JSON.stringify(plans.localPrices ?? {}) !== JSON.stringify(view.plans.localPrices ?? {});
  const parsedReminders = reminders.split(/[\s,]+/).filter(Boolean).map(Number);
  const billingDraft = { ...billing, reminderDays: parsedReminders };
  const billingDirty = JSON.stringify(billingDraft) !== JSON.stringify(view.billing);
  const businessDirty = Boolean(business && view.business) && JSON.stringify(business) !== JSON.stringify(view.business);
  const review = view.invoices.filter(invoice => invoice.status === "needs_review");

  return <div className="ct-page ct-settings-page ap-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Admin settings</span><h1>Plans and billing</h1>
      <p>Prices, allowances and renewal rules. Changes need a recent password, are recorded under your name and apply to new payments; a payment already started keeps its price. Featured members has its own settings.</p></div>
      <button className="ct-button ct-button-soft" type="button" onClick={result.reload} disabled={result.loading}>Refresh</button></header>
    {issue && <p className="ct-error-text" role="alert">{issue}</p>}
    {receipt && <p className="mb-notice" role="status">{receipt}</p>}

    <section className="ap-section" aria-labelledby="ap-payments">
      <h2 id="ap-payments">Payments</h2>
      <dl className="ap-facts">
        <div><dt>Server</dt><dd>{MODE[view.server.mode]}</dd></div>
        <div><dt>Plan payments by</dt><dd>{PROVIDER[view.server.provider ?? "woocommerce"]}</dd></div>
        <div><dt>WooCommerce</dt><dd>{view.server.woocommerce ?? "Not connected"}</dd></div>
        {view.server.paystack && <>
          <div><dt>Paystack secret key</dt><dd>{yesNo(view.server.paystack.secretKeySet)}</dd></div>
          <div><dt>Paystack public key</dt><dd>{yesNo(view.server.paystack.publicKeySet)}</dd></div>
          <div><dt>Paystack</dt><dd>{view.server.paystack.ready ? "Ready" : view.server.paystack.problem ?? "Not connected"}</dd></div>
        </>}
        {view.server.medusa && <div><dt>Medusa plan payments</dt><dd>{view.server.medusa.ready ? "Ready" : view.server.medusa.problem ?? "Not connected"}</dd></div>}
        <div><dt>Member checkout</dt><dd>{view.server.checkoutOpen ? "Open" : view.server.reason}</dd></div>
      </dl>
      <label className="ap-switch"><input type="checkbox" checked={billing.checkoutEnabled} onChange={event => setBilling({ ...billing, checkoutEnabled: event.target.checked })} /> Let members buy plans{view.server.mode === "off" || !(view.server.provider === "medusa" ? view.server.medusa?.ready : view.server.provider === "paystack" ? view.server.paystack?.ready : view.server.woocommerce) ? " (also needs the server settings above)" : ""}</label>
      {view.server.provider === "medusa"
        ? <small className="ap-hint">Members pay on Paystack’s page by card or Mobile Money. Medusa takes the money and keeps the order, and the plan starts here once Matlao has read the exact payment back from Medusa. Refund a plan in Medusa Admin; it then appears under Payments that need a person, so you can review the member’s plan.</small>
        : view.server.provider === "paystack"
        ? <small className="ap-hint">Members pay on Paystack’s page by card or Mobile Money; the plan starts here once Matlao has checked the payment with Paystack. Keys are set on the server, never here. In the Paystack dashboard, set the webhook URL to this site’s address followed by {view.server.paystack?.webhookPath}. Refunds are made in Paystack; a MoMo transfer sent by hand is applied by staff giving the plan on Users.</small>
        : <small className="ap-hint">Payment methods, including manual MoMo, are set in WooCommerce. A manual MoMo order waits on hold; when staff mark it Processing or Completed in WooCommerce, the plan starts here.</small>}
    </section>

    <section className="ap-section" aria-labelledby="ap-prices">
      <h2 id="ap-prices">Prices ({plans.currency})</h2>
      <div className="ct-admin-table-wrap"><table className="ct-admin-table ap-grid">
        <thead><tr><th scope="col">Plan</th>{INTERVALS.map(interval => <th key={interval} scope="col">{interval}</th>)}<th scope="col">Summary members see</th></tr></thead>
        <tbody>{PLANS.map(plan => <tr key={plan}><th scope="row">{plan}</th>
          {INTERVALS.map(interval => <td key={interval}><input type="number" min={0} step="0.01" aria-label={`${plan} ${interval} price`} value={plans.plans[plan].prices[interval]} disabled={plan === "Free"} onChange={event => setPrice(plan, interval, event.target.value)} /></td>)}
          <td><input className="ap-wide" aria-label={`${plan} summary`} value={plans.plans[plan].summary} maxLength={300} onChange={event => setSummary(plan, event.target.value)} /></td>
        </tr>)}</tbody>
      </table></div>
    </section>

    {Object.keys(plans.localPrices ?? {}).map(currency => <section key={currency} className="ap-section" aria-labelledby={"ap-prices-" + currency}>
      <h2 id={"ap-prices-" + currency}>Prices for members who see {currency}</h2>
      <p className="ct-muted">Hand-set prices, not a conversion (M-129). Members see these when their currency is {currency} and it has a rate on the <Link className="ct-text-link" href="/admin/countries/">Countries</Link> page; Paystack charges the cedi equivalent at that rate. Saved with the prices above.</p>
      <div className="ct-admin-table-wrap"><table className="ct-admin-table ap-grid">
        <thead><tr><th scope="col">Plan</th>{INTERVALS.map(interval => <th key={interval} scope="col">{interval}</th>)}</tr></thead>
        <tbody>{PLANS.filter(plan => plan !== "Free").map(plan => <tr key={plan}><th scope="row">{plan}</th>
          {INTERVALS.map(interval => <td key={interval}><input type="number" min={0} step="0.01" aria-label={`${plan} ${interval} price in ${currency}`} value={plans.localPrices?.[currency]?.[plan]?.[interval] ?? ""} onChange={event => setLocal(currency, plan, interval, event.target.value)} /></td>)}
        </tr>)}</tbody>
      </table></div>
    </section>)}

    <section className="ap-section" aria-labelledby="ap-allowances">
      <h2 id="ap-allowances">Allowances</h2>
      <div className="ct-admin-table-wrap"><table className="ct-admin-table ap-grid">
        <thead><tr><th scope="col">Allowance</th>{PLANS.map(plan => <th key={plan} scope="col">{plan}</th>)}</tr></thead>
        <tbody>{view.allowances.map(row => <tr key={row.key}><th scope="row">{row.label}{!row.enforced && <small>Shown to members, not yet enforced</small>}</th>
          {PLANS.map(plan => <td key={plan}><input type="number" min={0} step={1} aria-label={`${plan} ${row.label}`} value={plans.plans[plan].allowances[row.key]} onChange={event => setAllowance(plan, row.key, event.target.value)} /></td>)}
        </tr>)}</tbody>
      </table></div>
      <div className="ap-save">
        <button className="ct-button" type="button" disabled={!plansDirty || busy !== ""} onClick={() => void run("plans", "/api/admin/billing/plans", "PUT", { plans: plans.plans, localPrices: plans.localPrices }, "Prices and allowances saved.")}>{busy === "plans" ? "Saving…" : "Save prices and allowances"}</button>
        {plansDirty && <button className="ct-button ct-button-soft" type="button" onClick={() => setPlans(structuredClone(view.plans))}>Undo changes</button>}
        <small>Terms version {view.plans.termsVersion}{view.updated.plans ? ` · last changed ${day(view.updated.plans.at)}` : " · owner-approved defaults (12 December 2026)"}</small>
      </div>
    </section>

    {business && <section className="ap-section" aria-labelledby="ap-business">
      <h2 id="ap-business">Business extras ({business.currency})</h2>
      <p className="ap-hint">Monthly Promote credit comes with a paid Pro, Max or Ultra plan. It pays for Promote only, is not wallet money, and ends with each calendar month. A plan given by staff without payment gets none.</p>
      <div className="ap-rules">
        {CREDIT_PLANS.map(plan => <label key={plan} className="ct-field">{plan} Promote credit a month<input type="number" min={0} step="0.01" value={cedis(business.promoteCreditMinor[plan])} onChange={event => setBusiness({ ...business, promoteCreditMinor: { ...business.promoteCreditMinor, [plan]: pesewas(event.target.value) } })} /></label>)}
        <label className="ct-field">Extra team seat a month<input type="number" min={0} step="0.01" value={cedis(business.extraSeatMinor)} onChange={event => setBusiness({ ...business, extraSeatMinor: pesewas(event.target.value) })} /></label>
      </div>
      <label className="ap-switch"><input type="checkbox" checked={business.extraSeatsOnSale} onChange={event => setBusiness({ ...business, extraSeatsOnSale: event.target.checked })} /> Sell extra team seats</label>
      <small className="ap-hint">The seat price is shown on the plans page. While this is on, an organisation’s owner can buy seats for 1, 3 or 12 months from the organisation’s wallet, in Account. Turning it off stops new purchases; seats already paid for stay until they end.</small>
      <div className="ap-save">
        <button className="ct-button" type="button" disabled={!businessDirty || busy !== ""} onClick={() => void run("business", "/api/admin/billing/business", "PUT", business, "Business extras saved.")}>{busy === "business" ? "Saving…" : "Save business extras"}</button>
        {businessDirty && <button className="ct-button ct-button-soft" type="button" onClick={() => setBusiness(structuredClone(view.business!))}>Undo changes</button>}
        <small>{view.businessUpdated ? `Last changed ${day(view.businessUpdated.at)}` : "Owner-approved defaults (21 December 2026)"}</small>
      </div>
    </section>}

    <section className="ap-section" aria-labelledby="ap-rules">
      <h2 id="ap-rules">Renewal rules</h2>
      <div className="ap-rules">
        <label className="ct-field">Reminder days (negative before, positive after)<input value={reminders} onChange={event => setReminders(event.target.value)} /></label>
        <label className="ct-field">Grace days<input type="number" min={0} max={60} value={billing.graceDays} onChange={event => setBilling({ ...billing, graceDays: Number(event.target.value) })} /></label>
        <label className="ct-field">Cleanup after (days)<input type="number" min={1} max={365} value={billing.cleanupDays} onChange={event => setBilling({ ...billing, cleanupDays: Number(event.target.value) })} /></label>
        <fieldset className="ap-intervals"><legend>Intervals offered</legend>{INTERVALS.map(interval => <label key={interval}><input type="checkbox" checked={billing.intervals[interval]} onChange={event => setBilling({ ...billing, intervals: { ...billing.intervals, [interval]: event.target.checked } })} /> {interval}</label>)}</fieldset>
      </div>
      <small className="ap-hint">Cleanup is recorded when due; nothing is deleted automatically yet.</small>
      <div className="ap-save">
        <button className="ct-button" type="button" disabled={!billingDirty || busy !== ""} onClick={() => void run("billing", "/api/admin/billing/settings", "PUT", billingDraft, "Renewal rules saved.")}>{busy === "billing" ? "Saving…" : "Save rules and checkout switch"}</button>
      </div>
    </section>

    {review.length > 0 && <section className="ap-section" aria-labelledby="ap-review">
      <h2 id="ap-review">Payments that need a person ({review.length})</h2>
      <div className="ct-admin-table-wrap"><table className="ct-admin-table">
        <thead><tr><th scope="col">Member</th><th scope="col">Payment</th><th scope="col">Why</th><th scope="col">Done</th></tr></thead>
        <tbody>{review.map(invoice => <tr key={invoice.id}>
          <td><strong>{invoice.displayName}</strong><small>{day(invoice.createdAt)}</small></td>
          <td>{invoice.currency} {invoice.amount} · {invoice.plan}, {invoice.interval}<small>{orderOf(invoice)}{invoice.paymentMethod ? " · " + invoice.paymentMethod : ""}</small></td>
          <td>{invoice.note}</td>
          <td><div className="ct-admin-plan-form">
            <input aria-label="What was done" placeholder="Refunded, or plan given by hand" value={notes[invoice.id] ?? ""} onChange={event => setNotes({ ...notes, [invoice.id]: event.target.value })} />
            <button className="ct-button" type="button" disabled={!notes[invoice.id]?.trim() || busy !== ""} onClick={() => void run("resolve", `/api/admin/billing/invoices/${encodeURIComponent(invoice.id)}/resolve`, "POST", { note: notes[invoice.id] }, "Marked as handled.")}>Mark handled</button>
          </div></td>
        </tr>)}</tbody>
      </table></div>
    </section>}

    <section className="ap-section" aria-labelledby="ap-members">
      <h2 id="ap-members">Paid memberships ({view.subscriptions.length})</h2>
      {view.subscriptions.length === 0 ? <p className="ct-muted">No paid memberships yet. Plans given by staff are on <Link href="/admin/users/">Users</Link>.</p> :
        <div className="ct-admin-table-wrap"><table className="ct-admin-table">
          <thead><tr><th scope="col">Member</th><th scope="col">Plan</th><th scope="col">Status</th><th scope="col">Paid through</th><th scope="col">Next</th></tr></thead>
          <tbody>{view.subscriptions.map(row => <tr key={row.accountId}>
            <td><strong>{row.displayName}</strong>{row.handle && <small>@{row.handle}</small>}</td>
            <td>{row.plan}, {row.interval}{row.accountPlan !== row.plan && <small>Account now on {row.accountPlan}</small>}</td>
            <td><span className="ct-admin-badge">{row.status}</span></td>
            <td>{day(row.paidThrough)}</td>
            <td>{row.scheduledPlan ? `${row.scheduledPlan} at period end` : row.cleanupDueAt ? `Cleanup due ${day(row.cleanupDueAt)}` : "Renews"}</td>
          </tr>)}</tbody>
        </table></div>}
    </section>

    <section className="ap-section" aria-labelledby="ap-invoices">
      <h2 id="ap-invoices">Recent payments</h2>
      {view.invoices.length === 0 ? <p className="ct-muted">No payments yet.</p> :
        <div className="ct-admin-table-wrap"><table className="ct-admin-table">
          <thead><tr><th scope="col">When</th><th scope="col">Member</th><th scope="col">Plan</th><th scope="col">Amount</th><th scope="col">Status</th><th scope="col">Order</th></tr></thead>
          <tbody>{view.invoices.map(invoice => <tr key={invoice.id}>
            <td>{day(invoice.createdAt)}</td><td>{invoice.displayName}</td><td>{invoice.plan}, {invoice.interval}</td>
            <td>{invoice.currency} {invoice.amount}</td><td>{invoice.status.replace("_", " ")}{invoice.paymentMethod && <small>{invoice.paymentMethod}</small>}</td>
            <td>{invoice.provider === "medusa" ? <small>{orderOf(invoice)}</small> : invoice.provider === "paystack" ? <small>{invoice.paystackReference ?? "—"}</small> : invoice.wooOrderId ?? "—"}{invoice.status === "awaiting_payment" && <button className="ct-button ct-button-soft ap-check" type="button" disabled={busy !== ""} onClick={() => void run("check", `/api/admin/billing/invoices/${encodeURIComponent(invoice.id)}/check`, "POST", {}, invoice.provider === "medusa" ? "Checked with Medusa." : invoice.provider === "paystack" ? "Checked with Paystack." : "Checked with WooCommerce.")}>Check now</button>}</td>
          </tr>)}</tbody>
        </table></div>}
    </section>
  </div>;
}
