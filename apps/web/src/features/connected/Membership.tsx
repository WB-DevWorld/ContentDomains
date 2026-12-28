"use client";
import Link from "next/link";
import { nextPlanUp, openingTerm, paymentChoice } from "./plan-default";
import { PLAN_GOAL, planPoints, splitPlans } from "./plan-goals";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import type { MonthlyUse } from "./monthly-use";
import { AccountRequired, useSession } from "./session";
import { viewerScope } from "./social-scope";
import { BillingNameField, useBillingName } from "./BillingName";
import PlanReviewDialog, { type LoadedReview, type ReviewResult } from "./PlanReview";
import { ALLOWANCE_LABEL, openLabel, planDate as date, planMoney as money, whenText, type Agreed, type Reviewed } from "./plan-review";
import { Loading, Problem } from "./Shell";
import PilotOffer, { usePilotOffer } from "./PilotOffer";
import "./v10-promote.css";
import { QuickQuestion } from "./QuickQuestion";

// Membership (M-052): the v10 plans page with real terms. Prices, allowances and
// renewal rules come from the server, where admins set them. Payment happens on the
// provider the server uses (M-119): Paystack's hosted checkout (card or Mobile Money) or
// Matlao's WooCommerce checkout (including manual MoMo, confirmed by staff), or Paystack's
// page again when CETECH's Medusa collects the payment (M-150). The plan
// changes here only once the server has verified the payment with that provider.
type Interval = "monthly" | "quarterly" | "annual";
type PlanName = "Free" | "Basic" | "Plus" | "Pro" | "Max" | "Ultra";
const PLAN_ORDER: PlanName[] = ["Free", "Basic", "Plus", "Pro", "Max", "Ultra"];
type PlanEntry = { plan: PlanName; prices: Record<Interval, number>; summary: string; allowances: Record<string, number> };
type Invoice = { id: string; kind: string; plan: PlanName; interval: Interval; amount: number; currency: string; shownAmount?: number | null; shownCurrency?: string | null; periodEnd: string; status: string; paymentUrl: string | null; paymentMethod: string | null; createdAt: string; paidAt: string | null; simulated?: boolean; confirming?: boolean };
type View = {
  currency: string; intervals: Interval[];
  /** M-129: prices as this member sees them; plans[].prices stay the cedis charged. */
  shownCurrency?: string; rate?: number; rateSource?: string | null; shownPrices?: Record<PlanName, Record<Interval, number>>; allowances: { key: string; label: string }[]; plans: PlanEntry[];
  features?: { key: string; label: string; from: PlanName | null }[];
  business?: { currency: string; promoteCreditMinor: Partial<Record<PlanName, number>>; extraSeatMinor: number; seatsCharged: boolean };
  reminderDays: number[]; graceDays: number; cleanupDays: number;
  checkout: { available: boolean; reason: string | null; testPayments: boolean; simulated?: boolean; provider?: "woocommerce" | "paystack" | "medusa" };
  plan: PlanName; canManage: boolean; manageReason: string | null;
  term: null | { plan: PlanName; interval: Interval; status: string; anchorAt: string; paidThrough: string; graceEndsAt: string; scheduledPlan: PlanName | null; scheduledInterval: Interval | null; cleanupDueAt: string | null };
  invoices: Invoice[]; use?: MonthlyUse | null;
};
type Quote = ({ action: "pay"; kind: string; amount: number; currency: string; periodEnd: string; shownAmount?: number; shownCurrency?: string } & LoadedReview) | ({ action: "schedule"; message: string } & LoadedReview) | { action: "none"; message: string };

const INTERVAL_LABEL: Record<Interval, string> = { monthly: "Monthly", quarterly: "Quarterly", annual: "Annual" };
const INTERVAL_UNIT: Record<Interval, string> = { monthly: "month", quarterly: "quarter", annual: "year" };
const MONTHS: Record<Interval, number> = { monthly: 1, quarterly: 3, annual: 12 };
/** Whole-percent saving of a longer interval against paying monthly, from the admin prices (M-098). */
export function intervalSaving(prices: Record<Interval, number>, interval: Interval): number {
  const monthly = prices.monthly * MONTHS[interval];
  if (interval === "monthly" || !monthly || !prices[interval]) return 0;
  return Math.max(0, Math.floor((1 - prices[interval] / monthly) * 100));
}
// M-131: the plans page switch. One ladder; each view shows the rows that matter to that audience.
type Audience = "creators" | "businesses";
const AUDIENCE_ROWS: Record<Audience, Set<string>> = {
  creators: new Set(["storageGb", "articleGenerations", "narrationMinutes", "videoPublications", "bioCharacters", "profileLinks", "privatePosts", "chosenPeople", "privateLink", "privateNarration", "shortNarration", "featured", "insights", "insightsTrends"]),
  businesses: new Set(["activeServices", "activeProducts", "attachmentsOnOthers", "organizationSeats", "storageGb", "attachOthers", "attachSameArea", "controlAttachments", "offeringVideo", "profileLinks", "bookingHours", "bookingCapacity", "bookingWhatsapp", "featured", "insights", "insightsTrends", "insightsAudience", "insightsHistory"]),
};
const AUDIENCE_TEXT: Record<Audience, string> = {
  creators: "Post, narrate, write articles and grow an audience.",
  businesses: "List services and products, get enquiries, see who is interested and promote your work.",
};

/** The money has arrived but the order is not finished (M-150): the one thing to prevent is paying twice. */
const CONFIRMING = "Your payment has arrived and we are confirming it. Please do not pay again. This page updates by itself.";

export default function Membership() {
  return <AccountRequired><MembershipContent /></AccountRequired>;
}

function MembershipContent() {
  const { session, refresh } = useSession();
  const view = useResource<View>(session ? "/api/billing/me" : null, viewerScope(session));
  const pilot = usePilotOffer();
  const [chosenInterval, setChosenInterval] = useState<Interval | null>(null);
  const [paymentSeen, setPaymentSeen] = useState(false);
  const [audience, setAudience] = useState<Audience>(session?.account.kind === "organization" ? "businesses" : "creators");
  const [selection, setSelection] = useState<PlanName | "">("");
  const [othersOpen, setOthersOpen] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteIssue, setQuoteIssue] = useState("");
  const [quoteTry, setQuoteTry] = useState(0);
  /** The change being looked at, held still while the page behind it reloads. */
  const [reviewing, setReviewing] = useState<{ first: LoadedReview | null } | null>(null);
  /** A confirmation is on its way: nothing may take its answer from the screen. */
  const sending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [notice, setNotice] = useState("");
  const billing = useBillingName();
  const data = view.data;
  // Members pay on Paystack's page whether Matlao or Medusa (M-150) starts the payment.
  const onPaystack = data?.checkout.provider === "paystack" || data?.checkout.provider === "medusa";
  // M-100: the Matlao wallet can pay for a plan, with no payment service needed.
  const wallet = useResource<{ currency: string; balanceMinor: number; payPlans: boolean; canSpend: boolean }>(session ? "/api/wallet" : null, viewerScope(session));
  const waiting = data?.invoices.find(invoice => invoice.status === "awaiting_payment") ?? null;
  // Staff are checking this payment. The member is warned, never locked out: they may choose again (M-150).
  const checking = data?.invoices.find(invoice => invoice.status === "needs_review") ?? null;

  // "See plans" on a selling page opens the selling view. Read after the page has opened: a link
  // changes the address only once the new page is on screen.
  useEffect(() => { if (new URLSearchParams(window.location.search).get("for") === "businesses") { setAudience("businesses"); setComparing(true); } }, []);
  // An open payment holds the page on its plan, also after it settles.
  useEffect(() => { if (waiting) setPaymentSeen(true); }, [waiting]);
  // Back from Paystack (M-119): the server has already checked the payment; say what it found.
  useEffect(() => {
    const state = new URLSearchParams(window.location.search).get("payment");
    if (!state) return;
    setPaymentSeen(true);
    setNotice(state === "paid" ? "Payment received. Your plan is active." : state === "review" ? "Payment received, but it needs a check by Matlao staff before your plan changes. We will let you know." : state === "confirming" ? CONFIRMING : "We have not had confirmation of this payment yet. This page updates once it is confirmed.");
    window.history.replaceState(null, "", window.location.pathname);
  }, []);
  // Owner, 21 Dec 2026: a Free member sees only the plans they can upgrade to; a paid member
  // also sees Free, so they can step down. Both the choices and the comparison table follow this.
  const choices = data ? data.plans.filter(entry => entry.plan !== "Free" || data.plan !== "Free") : [];
  // M-203: three plans first, by what a person wants to do. The rest stay on sale under them.
  const { first, others } = splitPlans(choices.map(entry => entry.plan), data?.plan ?? "Free");
  const leadsAbove = first.filter(name => PLAN_ORDER.indexOf(name) > PLAN_ORDER.indexOf(data?.plan ?? "Free"));
  const opening = paymentChoice(data?.invoices ?? [], paymentSeen) ?? openingTerm(data?.term, data?.reminderDays ?? [], Date.now());
  const interval: Interval = chosenInterval ?? opening?.interval ?? data?.term?.interval ?? "monthly";
  const plan = choices.find(entry => entry.plan === selection)?.plan
    ?? choices.find(entry => entry.plan === opening?.plan)?.plan
    ?? (data ? nextPlanUp(PLAN_ORDER, leadsAbove.length ? leadsAbove : choices.map(entry => entry.plan), data.plan) : undefined);
  // The chosen plan is never hidden, wherever it was chosen: a payment, a planned change or the table.
  const chosenBelow = plan !== undefined && others.includes(plan);
  useEffect(() => { if (chosenBelow) setOthersOpen(true); }, [chosenBelow, plan]);

  useEffect(() => {
    if (!session || !plan || !data?.canManage) { setQuote(null); setQuoteIssue(""); return; }
    let live = true;
    setQuote(null); setQuoteIssue("");
    api<Quote>("/api/billing/quote", { method: "POST", csrfToken: session.csrfToken, body: { plan, interval } })
      .then(result => { if (live) setQuote(result.action === "none" ? result : { ...result, at: Date.now() }); })
      .catch(error => { if (live) { setQuote(null); setQuoteIssue(errorText(error)); } });
    return () => { live = false; };
  }, [session, plan, interval, data?.canManage, data?.term?.paidThrough, data?.term?.scheduledPlan, waiting?.id, quoteTry]);

  // While a payment is open, check with the server every 15 seconds.
  useEffect(() => {
    if (!waiting || !session) return;
    const timer = window.setInterval(() => {
      api<Invoice>(`/api/billing/invoices/${encodeURIComponent(waiting.id)}`).then(invoice => {
        if (invoice.status !== "awaiting_payment" || Boolean(invoice.confirming) !== Boolean(waiting.confirming)) { if (invoice.status === "paid" && !sending.current) setReviewing(null); view.reload(); refresh(); if (invoice.status === "paid") setNotice(`Payment received. ${invoice.plan} is active.`); }
      }).catch(() => undefined);
    }, 15000);
    return () => window.clearInterval(timer);
  }, [waiting?.id, waiting?.confirming, session, view.reload, refresh]);

  if (view.error) return <div className="ct-page"><Problem message={view.error} retry={view.reload} /></div>;
  if (!data || !session) return <div className="ct-page"><Loading text="Opening membership…" /></div>;
  if (!plan) return <div className="ct-page"><Problem message="No plans are offered right now. Please check again later." retry={view.reload} /></div>;
  const entry = data.plans.find(item => item.plan === plan)!;
  const intervals = data.intervals.length ? data.intervals : (["monthly"] as Interval[]);

  // The plan changes only from the review (M-190), which hands over the stamp of what it showed.
  async function choose(agreed: Agreed, paying: boolean): Promise<ReviewResult> {
    if (!session || !plan) throw new Error("Sign in again before changing your plan.");
    // Stay on this choice afterwards: the button must never turn into an offer to buy another one.
    setSelection(plan); setChosenInterval(interval);
    setIssue(""); setNotice("");
    if (paying && !data?.checkout.simulated && billing.valid) await billing.save();
    const result = await api<{ action: string; message?: string; paymentUrl?: string | null; simulated?: boolean }>("/api/billing/choose", { method: "POST", csrfToken: session.csrfToken, body: { plan, interval, agreed } });
    view.reload();
    if (result.action !== "pay") { refresh(); return { kind: result.action === "none" ? "none" : "done", message: result.message ?? "Saved." }; }
    // A new tab opened after a network wait is often blocked, so the member opens it.
    return { kind: "pay", paymentUrl: result.paymentUrl, message: result.simulated ? `Your plan has not changed yet. ${plan} starts once the simulated payment on this page is made.`
      : `Your plan has not changed yet. ${plan} starts once your payment is confirmed. ${onPaystack ? "You pay by card or Mobile Money on Paystack." : "Mobile money sent by hand is confirmed by staff, which can take a few hours."} This page updates by itself.` };
  }
  async function payFromWallet(agreed: Agreed): Promise<ReviewResult> {
    if (!session || !plan) throw new Error("Sign in again before changing your plan.");
    // Stay on this choice afterwards: the button must never turn into an offer to buy another one.
    setSelection(plan); setChosenInterval(interval);
    setIssue(""); setNotice("");
    const result = await api<{ action: string; message?: string }>("/api/billing/choose", { method: "POST", csrfToken: session.csrfToken, body: { plan, interval, agreed, payWith: "wallet" } });
    view.reload(); wallet.reload(); refresh();
    // Only the server's "paid" means the plan started.
    if (result.action !== "paid") return { kind: "none", message: result.message ?? "Nothing was taken from your wallet and your plan has not changed." };
    return { kind: "done", message: result.message ?? `${plan} is active.` };
  }
  async function reviewAgain(): Promise<Reviewed | { message: string }> {
    const fresh = await api<Quote>("/api/billing/quote", { method: "POST", csrfToken: session!.csrfToken, body: { plan, interval } });
    setQuote(fresh.action === "none" ? fresh : { ...fresh, at: Date.now() });
    view.reload();
    return fresh;
  }
  async function simulatePayment(invoice: Invoice) {
    if (!session) return;
    setBusy(true); setIssue("");
    try {
      const paid = await api<Invoice>(`/api/billing/invoices/${encodeURIComponent(invoice.id)}/simulate`, { method: "POST", csrfToken: session.csrfToken });
      setNotice(`Simulated payment recorded. ${paid.plan} is active on staging. No money moved.`); view.reload(); refresh();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  async function cancelPayment(invoice: Invoice) {
    if (!session) return;
    setBusy(true); setIssue("");
    try { await api(`/api/billing/invoices/${encodeURIComponent(invoice.id)}`, { method: "DELETE", csrfToken: session.csrfToken }); setNotice("Payment cancelled. Nothing was charged."); view.reload(); pilot.reload(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }

  const term = data.term;
  // M-129: a member abroad sees their own currency; Paystack charges the cedi amount.
  const shownCurrency = data.shownCurrency ?? data.currency;
  const foreign = shownCurrency !== data.currency;
  const shownPrice = (item: PlanEntry, value: Interval) => data.shownPrices?.[item.plan]?.[value] ?? item.prices[value];
  const quoted = (q: { amount: number; shownAmount?: number }) => foreign && q.shownAmount !== undefined ? `${money(shownCurrency, q.shownAmount)} (${money(data.currency, q.amount)})` : money(data.currency, q.amount);
  const walletPays = quote?.action === "pay" && wallet.data?.payPlans ? wallet.data : null;
  const walletCovers = Boolean(walletPays && quote?.action === "pay" && walletPays.balanceMinor >= Math.round(quote.amount * 100));

  // The payment in progress shows at the top and again right under "Choose a plan", where
  // the member has just pressed the button (owner, 19 Dec 2026). Only the top copy is a
  // live region, so screen readers announce it once.
  const waitingCard = (top: boolean) => waiting && <section className="mb-card mb-waiting" aria-live={top ? "polite" : undefined} aria-label={top ? undefined : "Payment in progress"}>
    <h2>{waiting.simulated ? "Simulated payment" : waiting.confirming ? "Confirming your payment" : "Waiting for payment"}</h2>
    <p>{waiting.plan}, {INTERVAL_LABEL[waiting.interval].toLowerCase()}: {waiting.shownCurrency ? `${money(waiting.shownCurrency, waiting.shownAmount ?? 0)}, charged as ${money(waiting.currency, waiting.amount)}` : money(waiting.currency, waiting.amount)}. Started {date(waiting.createdAt)}.</p>
    {waiting.confirming ? <p>{CONFIRMING}</p> : <div className="mb-actions">
      {waiting.simulated && <button type="button" className="ct-button" onClick={() => void simulatePayment(waiting)} disabled={busy}>Simulate payment of {money(waiting.currency, waiting.amount)}</button>}
      {waiting.paymentUrl && <a className="ct-button" href={waiting.paymentUrl} target="_blank" rel="noopener">Open checkout</a>}
      <button type="button" className="ct-button ct-button-soft" onClick={() => void cancelPayment(waiting)} disabled={busy}>Cancel this payment</button>
    </div>}
  </section>;

  // Arrow keys move the choice, as in any group of radio buttons. Folded plans are passed over.
  function movePlan(event: KeyboardEvent<HTMLDivElement>) {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
    const cards = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]')].filter(card => card.getClientRects().length > 0);
    const at = cards.indexOf(event.target as HTMLButtonElement);
    // With another key held down it is the browser's own shortcut, such as going back.
    if (!step || at < 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    const next = cards[(at + step + cards.length) % cards.length];
    next.focus(); next.click();
  }
  // The name stands first for people who hear the page, then the goal, the price and what it gives.
  const planCard = (name: PlanName) => {
    const item = data.plans.find(option => option.plan === name)!;
    return <button key={name} type="button" role="radio" aria-checked={name === plan} className="mb-plan mb-goal" onClick={() => setSelection(name)}>
      <span className="mb-goal-name">{name}{name === data.plan ? " · current" : name === "Free" ? " · downgrade" : ""}</span>{" "}
      <strong>{PLAN_GOAL[name]}</strong>{" "}
      <span className="mb-goal-price">{money(shownCurrency, shownPrice(item, interval))}<small> {name === "Free" ? "" : INTERVAL_LABEL[interval].toLowerCase()}</small></span>{" "}
      {intervalSaving(item.prices, interval) > 0 && <small className="mb-saving">Save {intervalSaving(item.prices, interval)}%</small>}
      <span className="mb-goal-points">{planPoints(PLAN_ORDER, data, name, session.account.kind === "organization").map(point => <span key={point}>{point}{" "}</span>)}</span>
    </button>;
  };

  return <div className="ct-page mb-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Membership</span><h1>{data.plan === "Free" ? "Upgrade" : "Manage membership"}</h1><p>Find a plan for the way you create. You are on <strong>{data.plan}</strong>.</p></div></header>
    <nav aria-label="Post tools" className="pr-links"><Link href="/plans/" aria-current="page">Membership</Link><Link href="/promote/">Promotions</Link><Link href="/wallet/">Wallet</Link><Link href="/account/">Account</Link></nav>
    <PilotOffer pilot={pilot} onClaimed={view.reload} />
    {data.checkout.simulated && <p className="mb-test" role="note">Staging preview: payments here are simulated and recorded on the server. No money moves, and production never offers this.</p>}
    {data.checkout.testPayments && <p className="mb-test" role="note">Test payments: this server uses {onPaystack ? "Paystack’s test mode" : "WooCommerce’s test settings"}. No real money moves.</p>}

    {term && <section className="mb-card" aria-labelledby="mb-term">
      <h2 id="mb-term">Billing period</h2>
      <p>{term.plan}, {INTERVAL_LABEL[term.interval].toLowerCase()}. {term.status === "active" ? <>Paid through <strong>{date(term.paidThrough)}</strong>.</> : term.status === "grace" ? <>Renewal was due {date(term.paidThrough)}. Benefits stay until <strong>{date(term.graceEndsAt)}</strong>.</> : <>Not renewed. Renew by <strong>{term.cleanupDueAt ? date(term.cleanupDueAt) : "soon"}</strong> to keep what the plan added.</>}</p>
      {term.scheduledPlan && <p>{term.scheduledPlan === "Free" ? "Your plan will not renew." : `${term.scheduledPlan} (${INTERVAL_LABEL[term.scheduledInterval ?? term.interval].toLowerCase()}) starts when this period ends.`}</p>}
      {data.canManage && !waiting?.confirming && term.status === "active" && data.plan === term.plan && <button type="button" className="ct-text-button" aria-haspopup="dialog" disabled={busy}
        onClick={() => { setSelection(term.scheduledPlan ? term.plan : "Free"); setChosenInterval(term.interval); setReviewing({ first: null }); }}>{term.scheduledPlan ? `Keep ${term.plan}` : "Cancel my plan"}</button>}
      <small className="mb-fine">{term.status === "active" ? <>Renews on {date(term.paidThrough)}, then every {INTERVAL_UNIT[term.interval]} on the same date. </> : null}A late payment covers the period that was due, so your renewal date never moves.</small>
    </section>}

    {data.use && <section className="mb-card" aria-labelledby="mb-use">
      <h2 id="mb-use">This month</h2>
      <dl className="mb-rows">{([["Narration minutes", data.use.narrationMinutes], ["AI-written articles", data.use.articles], ["Videos in posts", data.use.videos]] as const).map(([label, item]) => <div key={label}><dt>{label}</dt><dd>{item.used.toLocaleString()} of {item.limit.toLocaleString()}</dd></div>)}</dl>
      <small>Starts again on {date(data.use.resetsAt)}.</small>
    </section>}

    {waitingCard(true)}

    <section className="mb-card" aria-labelledby="mb-choose">
      <h2 id="mb-choose">Choose a plan</h2>
      <p>What do you want to do? Pick the closest one. You can change it later.</p>
      <div className="mb-intervals" role="group" aria-label="Billing interval">
        {intervals.map(value => <button key={value} type="button" aria-pressed={interval === value} onClick={() => setChosenInterval(value)}>{INTERVAL_LABEL[value]}</button>)}
      </div>
      <div role="radiogroup" aria-label="Plans" onKeyDown={movePlan}>
        <div className="mb-plans mb-goals">{first.map(planCard)}</div>
        {others.length > 0 && <details className="mb-others" open={othersOpen} onToggle={event => setOthersOpen(event.currentTarget.open)}>
          <summary>Other plans: {others.length > 1 ? `${others.slice(0, -1).join(", ")} and ${others.at(-1)}` : others[0]}</summary>
          <div className="mb-plans mb-goals">{others.map(planCard)}</div>
        </details>}
      </div>
      <h3>{plan} · {money(shownCurrency, shownPrice(entry, interval))} {plan === "Free" ? "" : INTERVAL_LABEL[interval].toLowerCase()}</h3>
      {foreign && plan !== "Free" && <p className="mb-fine">Prices are in {shownCurrency}. Payment is taken in Ghana cedis: {money(data.currency, entry.prices[interval])} for this plan{data.rate ? ` (${data.currency} ${data.rate} to ${shownCurrency} 1)` : ""}. Your bank converts it, so your statement may differ slightly.{data.rateSource ? <> <a className="ct-text-link" href="https://www.exchangerate-api.com" target="_blank" rel="noreferrer">{data.rateSource}</a></> : null}</p>}
      <p>{entry.summary}</p>
      <details><summary>View {plan} allowances</summary>
        <dl className="mb-rows">{data.allowances.map(row => <div key={row.key}><dt>{ALLOWANCE_LABEL[row.key] ?? row.label}</dt><dd>{(entry.allowances[row.key] ?? 0).toLocaleString()}</dd></div>)}</dl>
      </details>
      {data.canManage && !waiting?.confirming && checking && quote?.action === "pay" && <p className="mb-checking" role="note"><strong>Matlao staff are checking your {checking.plan} payment of {date(checking.createdAt)}.</strong> Please do not pay for it again. <Link href="/help/contact/">Ask about this payment</Link></p>}
      {!data.canManage ? <p className="ct-muted">{data.manageReason}</p>
        : waiting?.confirming ? <p className="ct-muted">You can change your plan once this payment is confirmed.</p>
        : quote?.action === "pay" && !data.checkout.available && !walletPays ? <p className="ct-muted">{data.checkout.reason}</p>
        : quote && quote.action !== "none" ? <>
          {quote.action === "pay" && <p><strong>{quoted(quote)}</strong> to pay{quote.kind === "upgrade" ? ", the difference for the rest of this period" : quote.kind === "reactivation" ? " for the rest of the current period. No missed periods are charged" : ""}.</p>}
          <p>{whenText(quote.review)}</p>
          <button type="button" className="ct-button" aria-haspopup="dialog" onClick={() => { setSelection(plan); setChosenInterval(interval); setReviewing({ first: quote }); }} disabled={busy}>{openLabel(quote.review)}</button>
          <small className="mb-fine">You see what changes first, and nothing happens until you confirm.</small>
        </> : quoteIssue ? <p className="ct-error-text" role="alert">{quoteIssue} <button type="button" className="ct-button ct-button-soft" onClick={() => setQuoteTry(value => value + 1)}>Try again</button></p>
        : <p className="ct-muted">{quote?.action === "none" ? quote.message : "Checking the price…"}</p>}
      {issue && <p className="ct-error-text" role="alert">{issue}</p>}
      {notice && !waiting?.confirming && <p className="mb-notice" role="status">{notice}</p>}
    </section>

    {reviewing && <PlanReviewDialog initial={reviewing.first} load={reviewAgain} send={async (agreed, fromWallet, paying) => { sending.current = true; try { return await (fromWallet ? payFromWallet(agreed) : choose(agreed, paying)); } finally { sending.current = false; } }} onClose={() => setReviewing(null)}
      wallet={walletPays ? { balance: `Balance ${money(walletPays.currency, walletPays.balanceMinor / 100)}`, enough: walletCovers } : null}
      cardClosed={data.checkout.available ? null : data.checkout.reason ?? "Payments are closed right now."}
      ready={data.checkout.simulated || billing.valid}
      warning={checking && quote?.action === "pay" ? <p className="mb-checking" role="note">Matlao staff are checking your {checking.plan} payment of {date(checking.createdAt)}. Please do not pay for it again.</p> : null}
      payNote={data.checkout.simulated ? "On staging the next step simulates the payment. No money moves." : onPaystack ? "Next, you pay on Paystack’s secure page by card or Mobile Money." : "Next, you pay on Matlao’s secure checkout by card or Mobile Money."}>
      {!data.checkout.simulated && <BillingNameField billing={billing} />}
    </PlanReviewDialog>}

    {waitingCard(false)}

    <details className="mb-card mb-compare" open={comparing} onToggle={event => setComparing(event.currentTarget.open)}>
      <summary><h2 id="mb-compare-title">Compare plans</h2><small>Every plan side by side, row by row.</small></summary>
      <div className="mb-audience" role="group" aria-label="Show plans for">
        {(["creators", "businesses"] as Audience[]).map(option => <button key={option} type="button" className={audience === option ? "ct-button" : "ct-button ct-button-soft"} aria-pressed={audience === option} onClick={() => setAudience(option)}>{option === "creators" ? "For creators" : "For businesses"}</button>)}
      </div>
      <p>{AUDIENCE_TEXT[audience]} Every plan includes both; this only changes which rows you see.</p>
      <p className="ct-muted">Prices are {INTERVAL_LABEL[interval].toLowerCase()}. Choose a column to see that plan above.<span className="mb-compare-swipe"> Swipe the table to see every plan.</span></p>
      <div className="ct-table-scroll"><table>
        <thead><tr><th scope="col"><span className="sf-sr">Allowance</span></th>{choices.map(item => <th key={item.plan} scope="col" aria-current={item.plan === data.plan ? "true" : undefined} className={item.plan === plan ? "mb-compare-selected" : undefined}>
          {item.plan === "Free" && data.plan !== "Free" ? item.plan : <button type="button" className="mb-compare-plan" onClick={() => { setSelection(item.plan); if (others.includes(item.plan)) setOthersOpen(true); }}>{item.plan}</button>}
          {item.plan === data.plan && <small>Your plan</small>}
        </th>)}</tr></thead>
        <tbody>
          <tr><th scope="row">Price</th>{choices.map(item => <td key={item.plan} className={item.plan === plan ? "mb-compare-selected" : undefined}>{money(shownCurrency, shownPrice(item, interval))}</td>)}</tr>
          {data.allowances.filter(row => AUDIENCE_ROWS[audience].has(row.key)).map(row => <tr key={row.key}><th scope="row">{ALLOWANCE_LABEL[row.key] ?? row.label}</th>{choices.map(item => <td key={item.plan} className={item.plan === plan ? "mb-compare-selected" : undefined}>{(item.allowances[row.key] ?? 0) === 0 ? <span aria-label="Not included">–</span> : (item.allowances[row.key] ?? 0).toLocaleString()}</td>)}</tr>)}
          {audience === "businesses" && data.business && <tr><th scope="row">Promote credit each month<small>For Promote only. Unused credit ends with the month.</small></th>{choices.map(item => { const credit = data.business!.promoteCreditMinor[item.plan] ?? 0; return <td key={item.plan} className={item.plan === plan ? "mb-compare-selected" : undefined}>{credit > 0 ? money(data.business!.currency, credit / 100) : <span aria-label="Not included">–</span>}</td>; })}</tr>}
          {(data.features ?? []).filter(row => AUDIENCE_ROWS[audience].has(row.key)).map(row => <tr key={row.key}><th scope="row">{row.label}</th>{choices.map(item => { const has = row.from !== null && PLAN_ORDER.indexOf(item.plan) >= PLAN_ORDER.indexOf(row.from); return <td key={item.plan} className={item.plan === plan ? "mb-compare-selected" : undefined}>{has ? <span aria-label="Included">✓</span> : <span aria-label="Not included">–</span>}</td>; })}</tr>)}
        </tbody>
      </table></div>
      {audience === "businesses" && data.business && <p className="mb-fine">Extra team seats {data.business.seatsCharged ? "cost" : "will cost"} {money(data.business.currency, data.business.extraSeatMinor / 100)} a month each{data.business.seatsCharged ? ". An organisation’s owner adds them in Account, under Team seats" : " once they can be bought. For now, a bigger plan gives more"}.</p>}
    </details>

    <details className="mb-card">
      <summary>Renewals and what happens if you don’t pay</summary>
      <p>Reminders come {data.reminderDays.filter(d => d < 0).map(d => Math.abs(d)).join(", ")} days before your renewal date, on the day, and {data.reminderDays.filter(d => d > 0).join(", ")} days after.</p>
      <p>Benefits stay for {data.graceDays} days after the renewal date. Then the account moves to Free. Your followers and public posts stay.</p>
      <p>After {data.cleanupDays} days without renewal, things only the paid plan allowed can be removed. You see the list and a date before anything goes, and renewing in time keeps it.</p>
      <p>Upgrades start as soon as payment is confirmed and cost only the difference for the rest of the period. Downgrades and interval changes start at the end of the paid period.</p>
    </details>

    {data.invoices.length > 0 && <section className="mb-card"><h2>Payments</h2>
      <ul className="mb-history">{data.invoices.map(invoice => <li key={invoice.id}>
        <span>{date(invoice.createdAt)} · {invoice.plan}, {INTERVAL_LABEL[invoice.interval].toLowerCase()}</span>
        <span>{invoice.shownCurrency ? `${money(invoice.shownCurrency, invoice.shownAmount ?? 0)} (${money(invoice.currency, invoice.amount)})` : money(invoice.currency, invoice.amount)} · {invoice.status === "paid" ? `paid${invoice.paymentMethod ? " by " + invoice.paymentMethod : ""}` : invoice.confirming ? "being confirmed" : invoice.status === "awaiting_payment" ? "waiting" : invoice.status === "needs_review" ? "being checked by staff" : "cancelled"}</span>
      </li>)}</ul>
    </section>}
    <QuickQuestion placement="plans" />
    <p className="ct-muted"><Link href="/account/">Account settings</Link></p>
  </div>;
}
