"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api, errorText } from "./api";
import { signInPath } from "./mode";
import { GuestCreate } from "./guest-prompt";
import { useResource } from "./resource";
import { useSession } from "./session";
import PlanReviewDialog, { type LoadedReview, type ReviewResult } from "./PlanReview";
import type { Agreed, Reviewed } from "./plan-review";
import { viewerScope } from "./social-scope";
import { Loading, Problem } from "./Shell";
import "./intelligence.css";
import { QuickQuestion } from "./QuickQuestion";
import { ReportShelf } from "./IntelligenceReport";

// Data & Intelligence plans (M-135): a separate, self-serve range for marketers, researchers,
// sales teams, consultants and investors. Anyone can read the plans; the account owner buys a
// prepaid term on Paystack's hosted checkout (card or Mobile Money) and gets a numbered
// invoice. Nothing renews by itself. The server sets every price and checks every payment.
export type IntelPlan = "reports" | "pro" | "enterprise";
type Term = 1 | 3 | 12;
type PlanEntry = { plan: IntelPlan; name: string; prices: { monthly: number; quarterly: number; annual: number }; fromPrice: boolean; summary: string; audience: string; features: string[]; seats: number };
type Catalog = {
  currency: string; testPrices: boolean; terms: Term[]; plans: PlanEntry[];
  checkout: { available: boolean; reason: string | null; simulated: boolean; testPayments: boolean };
  rules: { minimumGroup: number; statement: string };
};
type BillTo = { name: string; organisation: string; address: string; taxId: string; email: string };
type InvoiceSummary = { id: string; number: string; plan: IntelPlan; name: string; months: number; amount: number; currency: string; periodStart: string; periodEnd: string; status: string; simulated: boolean; paymentUrl: string | null; paymentMethod: string | null; createdAt: string; paidAt: string | null };
type Mine = Catalog & {
  subscription: null | { plan: IntelPlan; name: string; status: "active" | "lapsed"; startedAt: string; paidThrough: string };
  canBuy: boolean; buyReason: string | null; billTo: BillTo; invoices: InvoiceSummary[];
};
type Quote = ({ action: "pay"; kind: "new" | "renewal" | "upgrade"; amount: number; currency: string; periodStart: string; periodEnd: string; carriedDays: number } & LoadedReview) | { action: "none"; message: string };

const TERM_KEY: Record<Term, keyof PlanEntry["prices"]> = { 1: "monthly", 3: "quarterly", 12: "annual" };
const TERM_LABEL: Record<Term, string> = { 1: "1 month", 3: "3 months", 12: "12 months" };
export const intelMoney = (currency: string, amount: number) => `${currency} ${amount.toLocaleString(undefined, { minimumFractionDigits: amount % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
export const intelDate = (value: string) => new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
const STATUS: Record<string, string> = { paid: "Paid", awaiting_payment: "Waiting for payment", needs_review: "Being checked by staff", void: "Cancelled", open: "Starting" };
export const intelStatus = (status: string) => STATUS[status] ?? status;

/** Saving of a longer term against paying month by month. */
function saving(entry: PlanEntry, term: Term) {
  if (term === 1) return 0;
  return Math.max(0, Math.floor((1 - entry.prices[TERM_KEY[term]] / (entry.prices.monthly * term)) * 100));
}

export default function Intelligence() {
  const { session, status } = useSession();
  const signedIn = Boolean(session);
  const path = status === "loading" ? null : signedIn ? "/api/intelligence/me" : "/api/intelligence/plans";
  const view = useResource<Mine | Catalog>(path, viewerScope(session));
  const [term, setTerm] = useState<Term>(1);
  const [chosen, setChosen] = useState<IntelPlan>("pro");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const state = new URLSearchParams(window.location.search).get("payment");
    if (!state) return;
    setNotice(state === "paid" ? "Payment received. Your plan is active, and its invoice is below." : state === "review" ? "Payment received, but it needs a check by Matlao staff before your plan starts. We will let you know." : "We have not had confirmation of this payment yet. This page updates once it is confirmed.");
    window.history.replaceState(null, "", window.location.pathname);
  }, []);
  if (view.error) return <div className="ct-page"><Problem message={view.error} retry={view.reload} /></div>;
  if (!view.data) return <div className="ct-page"><Loading text="Opening Data & Intelligence…" /></div>;
  const data = view.data;
  const mine = "canBuy" in data ? data : null;

  return <div className="ct-page di-page">
    <header className="ct-heading di-hero"><div>
      <span className="ct-eyebrow">Data & Intelligence</span>
      <h1>Know what Ghana wants to look like next.</h1>
      <p>Researched reports and live market intelligence on hair and beauty: what people search, save and rank, prices by area, and which brands lead. For marketers, researchers, sales teams, consultants and investors.</p>
    </div></header>
    {data.testPrices && <p className="mb-test" role="note">Introductory prices. They may change before general launch; anything you buy keeps its price for its term.</p>}
    {data.checkout.simulated && <p className="mb-test" role="note">Staging preview: payments here are simulated and recorded on the server. No money moves.</p>}
    {data.checkout.testPayments && <p className="mb-test" role="note">Test payments: this server uses Paystack’s test mode. No real money moves.</p>}
    {notice && <p className="mb-notice" role="status">{notice}</p>}

    {mine?.subscription && <section className="mb-card di-current" aria-labelledby="di-current">
      <h2 id="di-current">Your plan</h2>
      {mine.subscription.status === "active"
        ? <p><strong>{mine.subscription.name}</strong> is paid through <strong>{intelDate(mine.subscription.paidThrough)}</strong>. It does not renew by itself; buy another term below to keep it. Reports appear below as they are published.</p>
        : <p>Your <strong>{mine.subscription.name}</strong> plan ended on {intelDate(mine.subscription.paidThrough)}. Buy a new term below whenever you need it.</p>}
    </section>}

    <ReportShelf canRead={mine?.subscription?.status === "active"} />

    <section aria-labelledby="di-plans">
      <div className="di-plans-head">
        <h2 id="di-plans">Plans</h2>
        <div className="mb-intervals" role="group" aria-label="Prepaid term">
          {data.terms.map(value => <button key={value} type="button" aria-pressed={term === value} onClick={() => setTerm(value)}>{TERM_LABEL[value]}</button>)}
        </div>
      </div>
      <div className="di-plans">
        {data.plans.map(entry => <article key={entry.plan} className={`di-plan${entry.plan === "pro" ? " di-plan-lead" : ""}`} aria-labelledby={`di-${entry.plan}`}>
          {entry.plan === "pro" && <span className="di-badge">Most chosen</span>}
          <h3 id={`di-${entry.plan}`}>{entry.name}</h3>
          <p className="di-price">{entry.fromPrice && <small>from </small>}{intelMoney(data.currency, entry.prices[TERM_KEY[term]])}<small> / {TERM_LABEL[term]}</small></p>
          {term !== 1 && <p className="di-per-month">{intelMoney(data.currency, Math.round(entry.prices[TERM_KEY[term]] / term))} a month{saving(entry, term) > 0 ? ` · save ${saving(entry, term)}%` : ""}</p>}
          <p>{entry.summary}</p>
          {entry.audience && <p className="di-audience">{entry.audience}</p>}
          <ul className="di-features">{entry.features.map(feature => <li key={feature}>{feature}</li>)}</ul>
          {mine ? <button type="button" className={`ct-button${entry.plan === chosen ? "" : " ct-button-soft"}`} aria-pressed={entry.plan === chosen} onClick={() => { setChosen(entry.plan); document.getElementById("di-buy")?.scrollIntoView({ behavior: "smooth", block: "start" }); }}>
            {mine.subscription?.status === "active" && mine.subscription.plan === entry.plan ? "Add more time" : `Choose ${entry.name}`}
          </button> : <a className="ct-button ct-button-soft" href={signInPath("/intelligence/")}>Sign in to buy</a>}
        </article>)}
      </div>
      {status === "guest" && <GuestCreate to="/intelligence/" />}
    </section>

    {mine && <Checkout data={mine} plan={chosen} term={term} setTerm={setTerm} reload={view.reload} setNotice={setNotice} />}

    <QuickQuestion placement="data" />

    <section className="mb-card di-rules" aria-labelledby="di-rules">
      <h2 id="di-rules">How Matlao’s data is sold</h2>
      <ul>
        <li><strong>Aggregated only.</strong> No figure covers fewer than {data.rules.minimumGroup} people. No names, handles, contacts or individual activity are ever sold.</li>
        <li><strong>Sources are labelled.</strong> Every figure says whether it comes from research (public market data, trade figures, price checks, surveys and interviews) or from Matlao’s own aggregated data.</li>
        <li><strong>Separate from Rankings.</strong> Buying insights gives no influence over Matlao Rankings, which can’t be bought.</li>
        <li><strong>Prepaid, no surprises.</strong> Pay for 1, 3 or 12 months by card or Mobile Money. Nothing renews by itself, and every payment has an invoice.</li>
      </ul>
    </section>

    {mine && mine.invoices.length > 0 && <section className="mb-card" aria-labelledby="di-invoices">
      <h2 id="di-invoices">Invoices</h2>
      <ul className="mb-history">{mine.invoices.map(invoice => <li key={invoice.id}>
        <span><Link className="ct-text-link" href={`/intelligence/invoice/?id=${encodeURIComponent(invoice.id)}`}>{invoice.number}</Link> · {invoice.name}, {TERM_LABEL[invoice.months as Term] ?? `${invoice.months} months`}</span>
        <span>{intelMoney(invoice.currency, invoice.amount)} · {intelStatus(invoice.status)}{invoice.simulated ? " (simulated)" : ""}</span>
      </li>)}</ul>
    </section>}
  </div>;
}

function Checkout({ data, plan, term, setTerm, reload, setNotice }: { data: Mine; plan: IntelPlan; term: Term; setTerm: (term: Term) => void; reload: () => void; setNotice: (text: string) => void }) {
  const { session } = useSession();
  const [billTo, setBillTo] = useState<BillTo>(data.billTo);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteIssue, setQuoteIssue] = useState("");
  const [reviewing, setReviewing] = useState<LoadedReview | null>(null);
  /** A confirmation is on its way: nothing may take its answer from the screen. */
  const sending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const entry = data.plans.find(item => item.plan === plan) ?? data.plans[0]!;
  const waiting = data.invoices.find(invoice => invoice.status === "awaiting_payment") ?? null;

  useEffect(() => {
    if (!session || !data.canBuy) return;
    let live = true;
    setQuote(null); setQuoteIssue("");
    api<Quote>("/api/intelligence/quote", { method: "POST", csrfToken: session.csrfToken, body: { plan, months: term } })
      .then(result => { if (live) setQuote(result.action === "none" ? result : { ...result, at: Date.now() }); })
      .catch(error => { if (live) setQuoteIssue(errorText(error)); });
    return () => { live = false; };
  }, [session, plan, term, data.canBuy, data.subscription?.paidThrough, waiting?.id]);

  // While a payment is open, ask the server every 15 seconds.
  useEffect(() => {
    if (!waiting || !session) return;
    const timer = window.setInterval(() => {
      api<InvoiceSummary>(`/api/intelligence/invoices/${encodeURIComponent(waiting.id)}`).then(invoice => {
        if (invoice.status !== "awaiting_payment") { if (invoice.status === "paid" && !sending.current) setReviewing(null); reload(); if (invoice.status === "paid") setNotice("Payment received. Your plan is active, and its invoice is below."); }
      }).catch(() => undefined);
    }, 15000);
    return () => window.clearInterval(timer);
  }, [waiting?.id, session, reload, setNotice]);

  const valid = billTo.name.trim().length > 0 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(billTo.email.trim());
  const set = (key: keyof BillTo) => (event: { target: { value: string } }) => setBillTo({ ...billTo, [key]: event.target.value });

  // Confirmed from the review, like every plan change (M-190).
  async function pay(agreed: Agreed): Promise<ReviewResult> {
    setIssue(""); setNotice("");
    const result = await api<{ action: string; paymentUrl?: string | null; simulated?: boolean; number: string }>("/api/intelligence/checkout", { method: "POST", csrfToken: session!.csrfToken, body: { plan, months: term, billTo, agreed } });
    reload();
    if (result.action === "paid") return { kind: "done", message: `Invoice ${result.number} is paid and ${entry.name} is active.` };
    return { kind: "pay", paymentUrl: result.paymentUrl, message: `Invoice ${result.number} is ready. ${entry.name} starts once ${result.simulated ? "the simulated payment on this page is made" : "your payment is confirmed. You pay by card or Mobile Money on Paystack, and this page updates by itself"}.` };
  }
  async function reviewAgain(): Promise<Reviewed | { message: string }> {
    const fresh = await api<Quote>("/api/intelligence/quote", { method: "POST", csrfToken: session!.csrfToken, body: { plan, months: term } });
    setQuote(fresh.action === "none" ? fresh : { ...fresh, at: Date.now() });
    return fresh;
  }
  async function simulate(invoice: InvoiceSummary) {
    if (!session) return;
    setBusy(true); setIssue("");
    try { await api(`/api/intelligence/invoices/${encodeURIComponent(invoice.id)}/simulate`, { method: "POST", csrfToken: session.csrfToken }); setNotice("Simulated payment recorded. Your plan is active on staging. No money moved."); reload(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  async function cancel(invoice: InvoiceSummary) {
    if (!session) return;
    setBusy(true); setIssue("");
    try { await api(`/api/intelligence/invoices/${encodeURIComponent(invoice.id)}`, { method: "DELETE", csrfToken: session.csrfToken }); setNotice("Payment cancelled. Nothing was charged."); reload(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }

  return <section className="mb-card di-buy" id="di-buy" aria-labelledby="di-buy-title">
    <h2 id="di-buy-title">Buy {entry.name}</h2>
    {waiting && <div className="mb-waiting" aria-live="polite">
      <p><strong>{waiting.simulated ? "Simulated payment" : "Waiting for payment"}:</strong> invoice {waiting.number}, {waiting.name}, {intelMoney(waiting.currency, waiting.amount)}.</p>
      <div className="mb-actions">
        {waiting.simulated && <button type="button" className="ct-button" disabled={busy} onClick={() => void simulate(waiting)}>Simulate payment of {intelMoney(waiting.currency, waiting.amount)}</button>}
        {waiting.paymentUrl && <a className="ct-button" href={waiting.paymentUrl} target="_blank" rel="noopener">Open checkout</a>}
        <button type="button" className="ct-button ct-button-soft" disabled={busy} onClick={() => void cancel(waiting)}>Cancel this payment</button>
      </div>
    </div>}
    {!data.canBuy ? <p className="ct-muted">{data.buyReason}</p> : <>
      <div className="mb-intervals" role="group" aria-label="Prepaid term">
        {data.terms.map(value => <button key={value} type="button" aria-pressed={term === value} onClick={() => setTerm(value)}>{TERM_LABEL[value]}</button>)}
      </div>
      {quote?.action === "pay" ? <p>{intelMoney(quote.currency, quote.amount)} for {TERM_LABEL[term]}, {quote.kind === "renewal" ? `from ${intelDate(quote.periodStart)}, when your current term ends,` : "starting as soon as the payment is confirmed,"} through <strong>{intelDate(quote.periodEnd)}</strong>.{quote.kind === "upgrade" && quote.carriedDays > 0 ? ` The time left on your current plan adds ${quote.carriedDays} days.` : ""}</p>
        : quote?.action === "none" ? <p className="ct-muted">{quote.message}</p>
        : quoteIssue ? <p className="ct-error-text" role="alert">{quoteIssue}</p>
        : <p className="ct-muted">Checking the price…</p>}
      {quote?.action === "pay" && <>
        <fieldset className="di-billto"><legend>Invoice to</legend>
          <label className="ct-field">Name<input value={billTo.name} onChange={set("name")} maxLength={120} autoComplete="name" required /></label>
          <label className="ct-field">Organisation<input value={billTo.organisation} onChange={set("organisation")} maxLength={160} autoComplete="organization" placeholder="Optional" /></label>
          <label className="ct-field di-wide">Address<input value={billTo.address} onChange={set("address")} maxLength={300} autoComplete="street-address" placeholder="Optional" /></label>
          <label className="ct-field">Tax number (TIN or VAT)<input value={billTo.taxId} onChange={set("taxId")} maxLength={60} placeholder="Optional" /></label>
          <label className="ct-field">Email for the invoice and receipt<input type="email" value={billTo.email} onChange={set("email")} maxLength={200} autoComplete="email" required /></label>
        </fieldset>
        {!data.checkout.available ? <p className="ct-muted">{data.checkout.reason}</p>
          : <button type="button" className="ct-button" disabled={busy || !valid} aria-haspopup="dialog" onClick={() => setReviewing(quote)}>Check and pay {intelMoney(quote.currency, quote.amount)}</button>}
        <small className="mb-fine">{data.checkout.simulated ? "On staging the next step simulates the payment." : "You pay on Paystack’s secure page by card or Mobile Money. Your invoice is issued at once and marked paid when the payment is confirmed."}</small>
      </>}
    </>}
    {issue && <p className="ct-error-text" role="alert">{issue}</p>}
    {reviewing && <PlanReviewDialog initial={reviewing} load={reviewAgain} send={async agreed => { sending.current = true; try { return await pay(agreed); } finally { sending.current = false; } }} onClose={() => setReviewing(null)} payNote={data.checkout.simulated ? "On staging the next step simulates the payment. No money moves." : "Next, you pay on Paystack’s secure page by card or Mobile Money."} />}
  </section>;
}
