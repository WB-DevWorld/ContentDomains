"use client";
import { arrowKeys } from "./arrow-keys";
import { WhatsappNumberForm } from "./WhatsappNumber";
import { bookingMessage, whatsappLink } from "./whatsapp";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { viewerScope } from "./social-scope";
import { Loading, Problem } from "./Shell";
import { BookingPercentFields, bookingMoney, bookingPercent, percentText, type BookingPage } from "./bookings-shared";
import { profileBookingPath } from "./page-paths";
import { CapacityFields, DaysOffCard, HoursCard } from "./BookingSchedule";
import { capacityBody, setupState, setupSteps, type CapacityInfo, type ScheduleInfo, type SetupState, planList, type BookingMoveInfo, sellerRefundWords } from "./booking-words";
import { SuggestTime, WaitingMove } from "./BookingMove";
import { ReviewVisitLink } from "./VisitReview";
import "./v10-promote.css";
import { QuickQuestion } from "./QuickQuestion";
import "./bookings.css";

// Bookings (M-133): a member's bookings as a client and as a seller, and the seller's set-up
// (where booking money is paid, booking fees per service, their own booking link and how much
// of Matlao's free new-client allowance is left). Reads: /api/bookings/me and /api/bookings/seller,
// in parallel, one round. Take bookings also reads what clients see, to say truly if they can book.
type Booking = {
  id: string; role: "client" | "seller"; service: { name: string; price?: { minor: number; currency: string } | null; durationMinutes?: number | null }; mode: "salon" | "home"; startsAt: string; note: string;
  status: string; statusLabel: string; currency: string; feeMinor: number; simulated: boolean; refundStatus: string; cancelReason: string | null; actions: string[];
  paymentUrl?: string | null; sellerName?: string; clientName?: string; matlaoFeeMinor?: number; matlaoDueMinor?: number; debtRecoveredMinor?: number; feeBps?: number | null; feeReason?: string; sellerGetsMinor?: number;
  /** What a seller owes back if they decline or cancel now, and what a refund already added to their debt. */ owesIfRefundedMinor?: number; owedBackMinor?: number;
  /** M-178: the seller takes confirmations on WhatsApp for this booking. */ whatsapp?: boolean;
  /** M-200: a suggested new time, whether this side may suggest one, and the time before the last agreed change. */ move?: BookingMoveInfo | null; canMove?: boolean; moved?: { from: string; at: string } | null;
};
type Mine = { rules: string[]; asClient: Booking[]; asSeller: Booking[] };
type Service = { offeringId: string; name: string; price: { minor: number; currency: string } | null; bookingEnabled: boolean; salonFeeBps: number | null; homeFeeBps: number | null; salonFeeMinor: number | null; homeFeeMinor: number | null; durationMinutes: number | null; clientsAtOnce: number; peoplePerClient: number };
type Seller = {
  enabled: boolean; currency: string; canManage: boolean; canEdit: boolean;
  payout: { businessName: string; settlementKind: "bank" | "mobile_money"; bankName: string | null; bankCode: string; accountLast4: string; simulated: boolean; linkPath: string } | null;
  payoutSetup: { available: boolean; simulated: boolean; reason: string | null };
  fees: { minimumMinor: number; maximumMinor: number; minimumBps: number; maximumBps: number; homeMustExceedSalon: boolean };
  capacity: CapacityInfo; schedule: ScheduleInfo; /** Bookings can be moved by agreement (M-200). */ moving: boolean; whatsapp: { allowed: boolean; plans: string[] };
  owed: Owed;
  matlaoFee: { introFree: number; monthlyFree: number; rateBps: number; thresholdMinor: number; upperRateBps: number; minimumMinor: number; maximumMinor: number; introLeft: number; monthlyLeft: number };
  services: Service[];
};
type Owed = {
  currency: string; owedMinor: number; creditMinor: number; owedSince: string | null; heldMinor: number; paused: boolean; pauseReason: string | null; limitMinor: number; limitDays: number; sellerOwesRefunds: boolean;
  pendingPayment: { id: string; amountMinor: number; paymentUrl: string | null; simulated: boolean } | null;
};
type Banks = { simulated: boolean; bank: { code: string; name: string }[]; mobile_money: { code: string; name: string }[] };

const ACTION_LABEL: Record<string, string> = {
  confirm: "Confirm", decline: "Decline", cancel: "Cancel booking", complete: "Mark done", client_no_show: "Client didn’t come", report_no_show: "Seller didn’t show", simulate: "Simulate payment",
};
/** How far a refund has got, in the member's words (EA-051). */
const REFUND_LABEL: Record<string, string> = {
  due: "on its way", requesting: "sent to Paystack", requested: "sent to Paystack, it can take a few working days", refunded: "refunded",
  failed: "delayed, Matlao staff are on it", simulated: "simulated",
};
const REASON_LABEL: Record<string, string> = {
  returning: "This client has booked with you before, so there is no Matlao fee.", seller_link: "This client came through your link, so there is no Matlao fee.",
  intro_free: "This is one of your first new clients, and those are free of Matlao’s fee.", monthly_free: "This is a new client without a Matlao fee this month.", charged: "This is a new client from Matlao.",
};
const NEEDS_REASON = new Set(["decline", "report_no_show"]);
const when = (iso: string, timeZone?: string) => new Date(iso).toLocaleString("en-GB", { timeZone, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export default function Bookings() {
  return <AccountRequired><BookingsContent /></AccountRequired>;
}

function BookingsContent() {
  const { session } = useSession();
  const params = useSearchParams();
  const scope = viewerScope(session);
  const mine = useResource<Mine>(session ? "/api/bookings/me" : null, scope);
  // After a change the answers on screen are old until the server has answered again (a failed refresh keeps them).
  const [old, setOld] = useState({ seller: false, page: false });
  const seller = useResource<Seller>(session ? "/api/bookings/seller" : null, scope, { onLoad: () => setOld(now => ({ ...now, seller: false })) });
  const [tab, setTab] = useState<"client" | "seller" | "setup">("client");
  const shown = useResource<BookingPage>(session && tab === "setup" ? profileBookingPath(session.account.id) : null, scope, { onLoad: () => setOld(now => ({ ...now, page: false })) });
  const payment = params.get("payment");
  useEffect(() => { const tab = params.get("tab"); if (tab === "setup" || tab === "seller") setTab(tab); }, [params]);
  if (mine.error || seller.error) return <div className="ct-page"><Problem message={mine.error || seller.error} retry={() => { mine.reload(); seller.reload(); }} /></div>;
  if (!mine.data || !seller.data || !session) return <div className="ct-page"><Loading text="Opening your bookings…" /></div>;
  const askSetup = () => { setOld({ seller: true, page: true }); seller.reload(); shown.reload(); };
  const reload = () => { mine.reload(); askSetup(); };
  const answer = seller.loading || shown.loading ? "checking" : shown.error || old.seller || old.page ? "unknown" : "known";
  const waiting = mine.data.asSeller.filter(b => b.status === "requested" || (b.move && !b.move.mine)).length;
  const suggested = mine.data.asClient.filter(b => b.move && !b.move.mine).length;
  return <div className="ct-page mb-page bk-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Activity</span><h1>Bookings</h1><p>Book services with a prepaid booking fee, and take bookings for your own services.</p></div></header>
    {payment === "paid" && <p className="mb-notice" role="status">Payment received. The seller will confirm your booking soon.</p>}
    {payment === "taken" && <p className="mb-test" role="status">That time was booked again before your payment arrived. Your whole booking fee is being refunded. You can book another time.</p>}
    {payment === "pending" && <p className="mb-test" role="status">We haven’t seen your payment yet. If you paid, it will show here within a few minutes.</p>}
    {payment === "review" && <p className="mb-test" role="status">Matlao staff are checking this payment. Nothing more is needed from you.</p>}
    {params.get("owed") === "paid" && <p className="mb-notice" role="status">Thank you. Your payment to Matlao is received.</p>}
    {params.get("owed") === "pending" && <p className="mb-test" role="status">We haven’t seen your payment to Matlao yet. If you paid, it will show here within a few minutes.</p>}
    {params.get("owed") === "review" && <p className="mb-test" role="status">Matlao staff are checking your payment. Nothing more is needed from you.</p>}
    <div className="bk-tabs" role="tablist" aria-label="Bookings" onKeyDown={arrowKeys}>
      <button role="tab" type="button" id="bk-tab-client" aria-controls="bk-panel" tabIndex={tab === "client" ? 0 : -1} aria-selected={tab === "client"} onClick={() => setTab("client")}>My bookings{suggested ? ` (${suggested})` : ""}</button>
      <button role="tab" type="button" id="bk-tab-seller" aria-controls="bk-panel" tabIndex={tab === "seller" ? 0 : -1} aria-selected={tab === "seller"} onClick={() => setTab("seller")}>Clients’ bookings{waiting ? ` (${waiting})` : ""}</button>
      <button role="tab" type="button" id="bk-tab-setup" aria-controls="bk-panel" tabIndex={tab === "setup" ? 0 : -1} aria-selected={tab === "setup"} onClick={() => setTab("setup")}>Take bookings</button>
    </div>
    <div role="tabpanel" id="bk-panel" aria-labelledby={"bk-tab-" + tab}>
    {tab === "client" && <BookingList items={mine.data.asClient} empty={<>No bookings yet. Look for <strong>Book</strong> on services in posts and profiles.</>} onChanged={reload} />}
    {tab === "client" && (() => { const booked = mine.data.asClient.find(b => b.status === "confirmed" || b.status === "completed"); return booked ? <QuickQuestion placement="after_booking" subject={booked.id} /> : null; })()}
    {tab === "seller" && <BookingList items={mine.data.asSeller} owed={seller.data.owed} empty={seller.data.payout ? <>No bookings yet. Share your booking link from <button type="button" className="ct-text-button" onClick={() => setTab("setup")}>Take bookings</button>.</> : <>Set up <button type="button" className="ct-text-button" onClick={() => setTab("setup")}>Take bookings</button> first.</>} onChanged={reload} />}
    {tab === "setup" && <Setup view={seller.data} state={setupState(seller.data, shown.data, answer)} onAsk={askSetup} onChanged={reload} />}
    </div>
  </div>;
}

function BookingList({ items, empty, owed, onChanged }: { items: Booking[]; empty: React.ReactNode; owed?: Owed; onChanged(): void }) {
  if (!items.length) return <section className="mb-card"><p className="ct-muted">{empty}</p></section>;
  return <ul className="bk-list">{items.map(b => <li key={b.id}><BookingCard booking={b} owed={owed} onChanged={onChanged} /></li>)}</ul>;
}

function BookingCard({ booking: b, owed, onChanged }: { booking: Booking; owed?: Owed; onChanged(): void }) {
  const { session } = useSession();
  const [asking, setAsking] = useState("");
  const [moving, setMoving] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  // The pressed button goes away with its question, so focus returns to the booking's card.
  const card = useRef<HTMLElement>(null);
  const back = () => card.current?.focus();
  const question = useRef<HTMLDivElement>(null);
  // The client's fee stays with the seller when they cancel, so that is said before it happens.
  const losesFee = b.role === "client" && b.status !== "awaiting_payment";
  useEffect(() => { if (asking === "cancel") question.current?.focus(); }, [asking]);
  async function step(action: string) {
    if (!session) return;
    setMoving(false);
    if (action === "cancel" && losesFee && asking !== action) { setAsking(action); setReason(""); return; }
    if (NEEDS_REASON.has(action) || (action === "cancel" && b.role === "seller")) { if (asking !== action) { setAsking(action); setReason(""); return; } if (!reason.trim()) { setIssue("Add a few words first."); return; } }
    setBusy(true); setIssue("");
    try {
      await api(action === "simulate" ? `/api/bookings/${encodeURIComponent(b.id)}/simulate` : `/api/bookings/${encodeURIComponent(b.id)}/steps`, { method: "POST", csrfToken: session.csrfToken, body: action === "simulate" ? undefined : { action, reason: reason.trim() } });
      setAsking(""); onChanged();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  async function confirmOnWhatsapp() {
    if (!session || busy) return;
    setBusy(true); setIssue("");
    try {
      const { url, timeZone } = await api<{ url: string; timeZone: string }>(`/api/bookings/${encodeURIComponent(b.id)}/whatsapp`, { method: "POST", csrfToken: session.csrfToken });
      window.location.assign(whatsappLink(url, bookingMessage({ ...b, paid: bookingMoney(b.currency, b.feeMinor) }, when(b.startsAt, timeZone), window.location.origin + "/bookings/?tab=seller")));
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  const other = (b.role === "client" ? b.sellerName : b.clientName) ?? (b.role === "client" ? "The seller" : "The client");
  const refundWarning = b.role === "seller" && (asking === "decline" || asking === "cancel") ? sellerRefundWords(b, owed, bookingMoney) : null;
  // A seller answers a suggested time first; "Confirm" beside it would leave two meanings.
  const actions = b.actions.filter(a => !(a === "confirm" && b.move && !b.move.mine));
  return <article className="mb-card bk-card" ref={card} tabIndex={-1} aria-label={`${b.service.name}, ${when(b.startsAt)}`}>
    <div className="bk-card-head"><div><strong>{b.service.name}</strong><small>{b.mode === "home" ? "Home service" : "Salon visit"} · {when(b.startsAt)} · {b.role === "client" ? "with" : "for"} {other}</small></div><span className={"bk-status bk-" + b.status}>{b.statusLabel}</span></div>
    <p className="bk-money">Booking fee {bookingMoney(b.currency, b.feeMinor)}{b.simulated ? " · simulated" : ""}
      {b.feeBps ? ` (${bookingPercent(b.feeBps)} of the price)` : ""}
      {b.role === "seller" && b.refundStatus === "none" && b.sellerGetsMinor !== undefined && <> · You get {b.sellerGetsMinor === b.feeMinor ? "the full " : ""}{bookingMoney(b.currency, b.sellerGetsMinor)}.{b.feeReason ? <small> {REASON_LABEL[b.feeReason] ?? b.feeReason}</small> : null}</>}
      {b.role === "seller" && b.refundStatus === "none" && <MatlaoShare b={b} />}
      {b.refundStatus !== "none" && <small> Refund: {REFUND_LABEL[b.refundStatus] ?? b.refundStatus}</small>}
      {!!b.owedBackMinor && <small className="bk-share">Your share of the refund, {bookingMoney(b.currency, b.owedBackMinor)}, was added to what you owe Matlao.</small>}</p>
    {b.note && <p className="ct-preserve-text bk-note">{b.note}</p>}
    {b.cancelReason && <p className="ct-muted">Reason: {b.cancelReason}</p>}
    {b.moved && <p className="ct-muted">Moved by agreement. It was booked for {when(b.moved.from)}.</p>}
    <WaitingMove booking={b} other={other} when={when} onChanged={() => { back(); onChanged(); }} />
    {moving && b.canMove && <SuggestTime booking={b} other={other} when={when} onSent={() => { setMoving(false); back(); onChanged(); }} onClose={() => { setMoving(false); back(); }} />}
    {asking === "cancel" && losesFee && <div className="mb-test bk-cancel" role="alert" ref={question} tabIndex={-1}><p>If you cancel, you don’t get the {bookingMoney(b.currency, b.feeMinor)} booking fee back.{b.canMove ? " If only the time doesn’t suit you, suggest another one instead." : ""}</p>
      <div className="mb-actions"><button type="button" className="ct-button" onClick={() => { setAsking(""); back(); }}>Keep my booking</button></div></div>}
    {asking && !(asking === "cancel" && losesFee) && <label className="ct-field">{asking === "report_no_show" ? "What happened?" : "Tell the client why"}<input autoFocus maxLength={500} value={reason} aria-describedby={refundWarning ? `bk-owes-${b.id}` : undefined} onChange={e => setReason(e.target.value)} /></label>}
    {refundWarning && <p className="bk-owes" id={`bk-owes-${b.id}`}>{refundWarning}</p>}
    {b.whatsapp && <p className="ct-muted">You can also tell {other} on WhatsApp. They will see your number.</p>}
    {(actions.length > 0 || b.canMove || b.paymentUrl || b.whatsapp) && <div className="mb-actions">
      {b.paymentUrl && <a className="ct-button" href={b.paymentUrl}>Pay booking fee</a>}
      {b.whatsapp && <button type="button" className="ct-button" disabled={busy} onClick={() => void confirmOnWhatsapp()}>Send confirmation on WhatsApp</button>}
      {b.canMove && !moving && <button type="button" className="ct-button ct-button-soft" disabled={busy} onClick={() => { setAsking(""); setMoving(true); }}>Suggest another time</button>}
      {/* Asking and sending are two buttons, so that a held Enter cannot do both (M-213). */}
      {actions.map(a => <button key={asking === a ? a + "-send" : a} type="button" className={"ct-button" + (["confirm", "complete", "simulate"].includes(a) ? "" : " ct-button-soft")} disabled={busy} onClick={() => void step(a)}>{asking === a ? (a === "cancel" && losesFee ? "Cancel and lose the fee" : `Send: ${ACTION_LABEL[a]}`) : ACTION_LABEL[a] ?? a}</button>)}
    </div>}
    <ReviewVisitLink booking={b} />
    {issue && <p className="ct-error-text" role="alert">{issue}</p>}
  </article>;
}

/** On a seller's booking: Matlao's fee, how much the payment covered, and any earlier debt it paid off. */
function MatlaoShare({ b }: { b: Booking }) {
  const due = b.matlaoDueMinor ?? 0; const recovered = b.debtRecoveredMinor ?? 0;
  const covered = Math.max(0, (b.matlaoFeeMinor ?? 0) - recovered);
  if (!due && !recovered) return null;
  return <small className="bk-share">
    {due > 0 && <>Matlao fee {bookingMoney(b.currency, due)}{due > covered ? `: ${bookingMoney(b.currency, covered)} taken from this payment, ${bookingMoney(b.currency, due - covered)} added to what you owe Matlao` : ", taken from this payment"}. </>}
    {recovered > 0 && <>{bookingMoney(b.currency, recovered)} of what you owed Matlao was taken from this payment.</>}
  </small>;
}

/** What the seller owes Matlao: the balance, why bookings may be paused, and a way to pay it off. */
function OwedCard({ owed, canPay, onChanged }: { owed: Owed; canPay: boolean; onChanged(): void }) {
  const { session } = useSession();
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  if (owed.owedMinor <= 0 && owed.creditMinor <= 0) return null;
  async function pay() {
    if (!session) return;
    setBusy(true); setIssue("");
    try {
      const result = await api<Owed & { paymentUrl: string | null }>("/api/bookings/owed/pay", { method: "POST", csrfToken: session.csrfToken });
      if (result.paymentUrl) { window.location.assign(result.paymentUrl); return; }
      onChanged();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  if (owed.owedMinor <= 0) return <section className="mb-card"><h2>Your balance with Matlao</h2><p>Matlao owes you {bookingMoney(owed.currency, owed.creditMinor)}. It is used up against Matlao’s next fees.</p></section>;
  return <section className={"mb-card" + (owed.paused ? " bk-owed-paused" : "")} aria-labelledby="bk-owed">
    <h2 id="bk-owed">You owe Matlao {bookingMoney(owed.currency, owed.owedMinor)}</h2>
    {owed.paused ? <p className="ct-error-text" role="alert">New bookings are paused. {owed.pauseReason} Pay it off to take bookings again.</p>
      : <p>This is Matlao’s fee that your booking fees didn’t cover, and your share of booking fees refunded to clients. It is taken from your next bookings automatically, or you can pay it now. New bookings pause if it goes over {bookingMoney(owed.currency, owed.limitMinor)} or stays unpaid for {owed.limitDays} days.</p>}
    {owed.owedSince && <small className="ap-hint">Owed since {new Date(owed.owedSince).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}.</small>}
    {canPay ? <div className="mb-actions"><button type="button" className="ct-button" disabled={busy} onClick={() => void pay()}>{busy ? "Opening payment…" : `Pay ${bookingMoney(owed.currency, owed.owedMinor)} now`}</button></div>
      : <p className="ct-muted">Only the account owner can pay Matlao.</p>}
    {owed.pendingPayment?.simulated === false && <small className="ap-hint">A payment of {bookingMoney(owed.currency, owed.pendingPayment.amountMinor)} is waiting to be finished.</small>}
    {issue && <p className="ct-error-text" role="alert">{issue}</p>}
  </section>;
}

/** The state first, then the three things clients need, each leading to its part of the page. */
function SetupStart({ view, state, onAsk }: { view: Seller; state: SetupState; onAsk(): void }) {
  const steps = setupSteps(view);
  const { payout } = view;
  const withFee = view.services.filter(s => s.bookingEnabled && s.price).length;
  const [title, text] = state.kind === "on" ? ["Taking bookings: On", `Clients can book ${state.services === 1 ? "1 service" : `${state.services} services`}.${state.noTimes ? " Nothing is free in the coming days." : ""}`]
    : state.kind === "steps" ? [state.left === 1 ? "1 step left" : `${state.left} steps left`, view.schedule.allowed && !steps.hours ? "Clients can book you once you’ve set where you get paid and a service has a booking fee. Opening hours show them your free times." : "Clients can book you once this is done."]
    : state.kind === "paused" ? ["Taking bookings: Paused", "Matlao has paused bookings for everyone. What you set up is kept."]
    : state.kind === "owed" ? ["Taking bookings: Paused", "Clients can’t book until you pay what you owe Matlao."]
    : state.kind === "closed" ? ["Taking bookings: Off", "Matlao can’t take booking payments right now. What you set up is kept."]
    : state.kind === "hidden" ? ["Taking bookings: Off", "Your plan shows clients only some of your services, and none of those has a booking fee."]
    : state.kind === "unknown" ? ["We couldn’t check your bookings", "We don’t know if clients can book you right now."]
    : ["Checking if clients can book you…", "This takes a moment."];
  const items = [
    { href: "#bk-payout", name: "Where you get paid", done: steps.payout, label: steps.payout ? "Done" : "To do",
      text: payout ? steps.payout ? `${payout.settlementKind === "mobile_money" ? "Mobile Money" : "Bank"} ending ${payout.accountLast4}` : "This is a test account. Add your own." : "Your Mobile Money or bank account" },
    { href: "#bk-hours", name: "Opening hours", done: steps.hours, label: steps.hours ? "Done" : state.kind === "steps" && view.schedule.allowed ? "To do" : "Optional",
      text: steps.hours ? "Clients book only when you are open" : `Until you set them, clients can ask for any time${view.schedule.allowed ? "" : `. Comes with ${planList(view.schedule.plans)}`}` },
    { href: "#bk-fees", name: "Booking fee on a service", done: steps.fee, label: steps.fee ? "Done" : "To do",
      text: steps.fee ? `Set on ${withFee === 1 ? "1 service" : `${withFee} services`}` : view.services.length ? "What clients pay to hold a time" : "Add a service first" },
  ];
  return <section className="mb-card bk-start" aria-label="Your set-up">
    <div role="status"><h2 className={state.kind === "on" ? "bk-on" : undefined}>{title}</h2><p>{text}</p></div>
    {state.kind === "unknown" && <div className="mb-actions"><button type="button" className="ct-button" onClick={onAsk}>Try again</button></div>}
    {state.kind === "hidden" && <p><Link className="ct-text-link" href="/plans/">See plans</Link></p>}
    <ul className="bk-steps">{items.map(item => <li key={item.href}><a href={item.href}>
      <span><strong>{item.name}</strong><small>{item.text}</small></span>
      <span className={"bk-status" + (item.done ? " bk-completed" : item.label === "To do" ? " bk-requested" : "")}>{item.label}</span>
    </a></li>)}</ul>
    <p><a className="ct-text-link" href="#bk-how">How it works and what it costs</a></p>
  </section>;
}

function Setup({ view, state, onAsk, onChanged }: { view: Seller; state: SetupState; onAsk(): void; onChanged(): void }) {
  const { session } = useSession();
  const [editingPayout, setEditingPayout] = useState(!view.payout);
  const f = view.matlaoFee;
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const [copied, setCopied] = useState(false);
  const longest = view.services.filter(s => s.bookingEnabled).map(s => ({ name: s.name, minutes: s.durationMinutes ?? view.capacity.defaultMinutes })).sort((a, b) => b.minutes - a.minutes)[0] ?? null;
  return <>
    <SetupStart view={view} state={state} onAsk={onAsk} />
    <OwedCard owed={view.owed} canPay={view.canManage} onChanged={onChanged} />
    <section className="mb-card" id="bk-payout"><h2>Where you get paid</h2>
      {view.payout && !editingPayout ? <>
        <p>{view.payout.businessName} · {view.payout.settlementKind === "mobile_money" ? "Mobile Money" : "Bank"} {view.payout.bankName ?? view.payout.bankCode} ending {view.payout.accountLast4}{view.payout.simulated ? " · staging test account" : ""}</p>
        {view.canManage && <button type="button" className="ct-button ct-button-soft" onClick={() => setEditingPayout(true)}>Change</button>}
        <div className="bk-link"><span className="ct-eyebrow">Your booking link</span><code>{origin + view.payout.linkPath}</code>
          <button type="button" className="ct-button ct-button-soft" onClick={() => { void navigator.clipboard?.writeText(origin + view.payout!.linkPath).then(() => setCopied(true), () => undefined); }}>{copied ? "Copied" : "Copy link"}</button>
          <small>Share it on WhatsApp, Instagram or your shop. Clients who book through it never cost you a Matlao fee.</small></div>
      </> : !view.canManage ? <p className="ct-muted">Only the account owner can set where booking money is paid.</p>
        : !view.payoutSetup.available ? <p className="ct-muted">{view.payoutSetup.reason}</p>
        : session && <PayoutForm onSaved={() => { setEditingPayout(false); onChanged(); }} onCancel={view.payout ? () => setEditingPayout(false) : undefined} simulated={view.payoutSetup.simulated} />}
    </section>

    <HoursCard info={view.schedule} canEdit={view.canEdit} longest={longest} onChanged={onChanged} />
    <DaysOffCard info={view.schedule} canEdit={view.canEdit} onChanged={onChanged} />

    <section className="mb-card" id="bk-fees"><h2>Booking fees and clients at once</h2>
      {!view.services.length ? <p className="ct-muted">Add a service first. <Link className="ct-text-link" href="/listings/">Add a service</Link></p>
        : <ul className="bk-services">{view.services.map(s => <li key={s.offeringId}><FeeEditor service={s} view={view} onSaved={onChanged} /></li>)}</ul>}
      {!view.payout && view.services.length > 0 && <p className="ct-muted">Clients can book once you’ve set where you get paid.</p>}
    </section>

    <section className="mb-card al-settings"><h2>Booking confirmations on WhatsApp</h2>
      {view.whatsapp.allowed ? <><p>A client who has paid your booking fee can send you the booking on WhatsApp. Only they get your number, and it is never on your posts or profile.</p>
        {view.canEdit ? <WhatsappNumberForm /> : <p className="ct-muted">Only an owner or editor can set the number.</p>}</>
        : <p>With {planList(view.whatsapp.plans)}, a client who has paid your booking fee can send you the booking on WhatsApp. <Link className="ct-text-link" href="/plans/">See plans</Link></p>}
    </section>

    <section className="mb-card" id="bk-how"><h2>How it works</h2>
      <ul className="bk-how">
        <li>For each service you choose a booking fee as a share of its price, for example 20%. Clients see the amount before they book and pay it by card or Mobile Money, straight to your account through Paystack. It comes off the price, so they pay you the rest at the appointment.</li>
        <li>The fee is not refundable if the client cancels or doesn’t come. If you decline, cancel, don’t answer in time or don’t show, the client gets all of it back{view.owed.sellerOwesRefunds ? ", and the share you were paid is added to what you owe Matlao and taken from your next bookings. The same goes when a client pays too late and the booking can’t happen" : ""}.</li>
        {view.moving && <li>If a time doesn’t suit one of you, either side can suggest another. The booking moves only when the other accepts, and the fee stays the same.</li>}
        <li>Matlao’s fee: your first {f.introFree} new clients from Matlao are free, then {f.monthlyFree} more free every month. After that, {f.rateBps / 100}% of the service price on the first booking with each new client{f.upperRateBps !== f.rateBps ? ` (${f.upperRateBps / 100}% on the part above ${bookingMoney(view.currency, f.thresholdMinor)})` : ""}, at least {bookingMoney(view.currency, f.minimumMinor)}{f.maximumMinor > 0 ? ` and at most ${bookingMoney(view.currency, f.maximumMinor)}` : ""}. It is taken from that booking fee. If the booking fee is smaller, the rest is added to what you owe Matlao and taken from your next bookings.</li>
        <li>A booking holds your time for as long as the service takes. One client can book at a time{view.capacity.allowed ? ", unless you set above that you can take more" : ""}. A second client is refused before paying, and a payment that arrives after the time has gone is refunded in full.</li>
        <li>Returning clients, and clients who book through your own link, never cost you a Matlao fee.</li>
      </ul>
      <p className="bk-allowance"><strong>{f.introLeft}</strong> of {f.introFree} first free new clients left · <strong>{f.monthlyLeft}</strong> of {f.monthlyFree} free this month</p>
    </section>
  </>;
}

function PayoutForm({ onSaved, onCancel, simulated }: { onSaved(): void; onCancel?: () => void; simulated: boolean }) {
  const { session } = useSession();
  const banks = useResource<Banks>("/api/bookings/payout/banks", viewerScope(session));
  const [kind, setKind] = useState<"mobile_money" | "bank">("mobile_money");
  const [bankCode, setBankCode] = useState("");
  const [number, setNumber] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  if (banks.error) return <Problem message={banks.error} retry={banks.reload} />;
  if (!banks.data) return <Loading text="Opening banks and networks…" />;
  const list = kind === "bank" ? banks.data.bank : banks.data.mobile_money;
  async function save() {
    if (!session) return;
    setBusy(true); setIssue("");
    try { await api("/api/bookings/payout", { method: "PUT", csrfToken: session.csrfToken, body: { settlementKind: kind, bankCode, accountNumber: number, businessName: name } }); onSaved(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <form className="bk-form" onSubmit={e => { e.preventDefault(); void save(); }}>
    {simulated && <p className="mb-test" role="note">Staging preview: this payout account is a test record. No Paystack account is made and no money moves.</p>}
    <fieldset className="bk-modes"><legend>Paid to</legend>
      <label className={"bk-mode" + (kind === "mobile_money" ? " is-active" : "")}><input type="radio" checked={kind === "mobile_money"} onChange={() => { setKind("mobile_money"); setBankCode(""); }} /> Mobile Money</label>
      <label className={"bk-mode" + (kind === "bank" ? " is-active" : "")}><input type="radio" checked={kind === "bank"} onChange={() => { setKind("bank"); setBankCode(""); }} /> Bank account</label>
    </fieldset>
    <div className="ap-grid">
      <label className="ct-field">{kind === "bank" ? "Bank" : "Network"}<select required value={bankCode} onChange={e => setBankCode(e.target.value)}><option value="">Choose</option>{list.map(b => <option key={b.code} value={b.code}>{b.name}</option>)}</select></label>
      <label className="ct-field">{kind === "bank" ? "Account number" : "Mobile Money number"}<input required inputMode="numeric" value={number} onChange={e => setNumber(e.target.value)} /></label>
      <label className="ct-field">Name on the account<input required maxLength={100} value={name} onChange={e => setName(e.target.value)} /></label>
    </div>
    <small className="ap-hint">Paystack pays booking fees into this account. Matlao keeps only the last four digits. You may be asked to confirm it’s you first.</small>
    <div className="mb-actions"><button type="submit" className="ct-button" disabled={busy}>{busy ? "Saving…" : "Save payout account"}</button>{onCancel && <button type="button" className="ct-button ct-button-soft" onClick={onCancel}>Cancel</button>}</div>
    {issue && <p className="ct-error-text" role="alert">{issue}</p>}
  </form>;
}

function FeeEditor({ service, view, onSaved }: { service: Service; view: Seller; onSaved(): void }) {
  const { session } = useSession();
  const [salon, setSalon] = useState(percentText(service.salonFeeBps));
  const [home, setHome] = useState(percentText(service.homeFeeBps));
  const [capacity, setCapacity] = useState({ teamSize: String(view.capacity.teamSize), clientsAtOnce: String(service.clientsAtOnce), peoplePerClient: String(service.peoplePerClient) });
  // The number of people is one for the whole account: another service's form may have changed it.
  useEffect(() => { setCapacity(now => ({ ...now, teamSize: String(view.capacity.teamSize) })); }, [view.capacity.teamSize]);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [saved, setSaved] = useState("");
  async function run(remove: boolean) {
    if (!session) return;
    setBusy(true); setIssue(""); setSaved("");
    try {
      await api("/api/bookings/services/" + encodeURIComponent(service.offeringId), remove ? { method: "DELETE", csrfToken: session.csrfToken } : { method: "PUT", csrfToken: session.csrfToken, body: { salonPercent: salon.trim() || null, homePercent: home.trim() || null, ...(view.capacity.allowed ? { capacity: capacityBody(capacity) } : {}) } });
      setSaved(remove ? "Bookings off for this service." : "Saved."); onSaved();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <form className="bk-fee" onSubmit={e => { e.preventDefault(); void run(false); }}>
    <div><strong>{service.name}</strong><small>{service.bookingEnabled ? "Taking bookings" : "Not taking bookings"}{service.price ? ` · price ${bookingMoney(service.price.currency, service.price.minor)}` : ""}</small></div>
    {!service.price ? <p className="mb-notice" role="status">Add a price to this service first. Services without a price can’t be booked.</p> : <>
      <BookingPercentFields price={service.price} salon={salon} home={home} onSalon={setSalon} onHome={setHome} range={{ minimumBps: view.fees.minimumBps, maximumBps: view.fees.maximumBps, minimumMinor: view.fees.minimumMinor }} homeMustExceedSalon={view.fees.homeMustExceedSalon} />
      <CapacityFields info={view.capacity} draft={capacity} onChange={setCapacity} minutes={service.durationMinutes} />
      <div className="mb-actions"><button type="submit" className="ct-button" disabled={busy}>{service.bookingEnabled ? "Save" : "Take bookings"}</button>{service.bookingEnabled && <button type="button" className="ct-button ct-button-soft" disabled={busy} onClick={() => void run(true)}>Stop bookings</button>}</div>
    </>}
    {issue && <p className="ct-error-text" role="alert">{issue}</p>}{saved && <p className="mb-notice" role="status">{saved}</p>}
  </form>;
}
