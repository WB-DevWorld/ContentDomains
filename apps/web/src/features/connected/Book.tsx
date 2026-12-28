"use client";
import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { api, errorText } from "./api";
import type { Offering } from "./contracts";
import { useResource } from "./resource";
import { useSession } from "./session";
import { GuestActions } from "./guest-prompt";
import { Loading, Problem } from "./Shell";
import { bookingFeeText, bookingMoney, bookingOptionsPath, bookingPercent, type BookingOptionsView } from "./bookings-shared";
import { daysText, hoursLines, lengthText, type DayView } from "./booking-words";
import { viewerScope } from "./social-scope";
import { chosenTime } from "./maker-link";
import "./v10-promote.css";
import "./bookings.css";

// Book a service (M-133). /book/?offering=<id> from a service card, or the seller's own link
// /book/?seller=<id>&key=<key> (clients from it are never charged Matlao's fee). The client
// prepays the seller's booking fee by card or Mobile Money on Paystack's page; on staging the
// payment is a labelled simulation recorded on the server.
type LinkView = { seller: { accountId: string; displayName: string }; rules: string[]; services: { offeringId: string; name: string; description: string; durationMinutes: number | null; price: { minor: number; currency: string } | null; salonFeeBps: number | null; homeFeeBps: number | null; salonFeeMinor: number | null; homeFeeMinor: number | null; currency: string }[] };
type Availability = {
  hours: { timeZone: string; days: (DayView | null)[] | null; closed: { from: string; to: string }[] };
  time: { open: boolean; placesLeft: number; yours: boolean; reason: string | null; endsAt: string; nextOpenAt: string | null } | null;
};
type Created = { id: string; status: string; paymentUrl: string | null; simulated: boolean; feeMinor: number; currency: string };
type Choice = { offeringId: string; name: string; sellerName: string; price: { minor: number; currency: string } | null; durationMinutes: number | null; salonFeeBps: number | null; homeFeeBps: number | null; salonFeeMinor: number | null; homeFeeMinor: number | null; currency: string };

export default function Book() {
  const params = useSearchParams();
  const offeringId = params.get("offering") ?? "";
  const sellerId = params.get("seller") ?? "";
  const key = params.get("key") ?? "";
  const byLink = Boolean(sellerId && key);
  const link = useResource<LinkView>(byLink ? "/api/bookings/link/" + encodeURIComponent(sellerId) + "?key=" + encodeURIComponent(key) + (offeringId ? "&offering=" + encodeURIComponent(offeringId) : "") : null, "public");
  // A maker's page names the service too (M-202): when its link is no longer valid, the service is booked as usual.
  const viaLink = byLink && !(offeringId && /not valid/i.test(link.error));
  const offering = useResource<{ offering: Offering }>(!viaLink && offeringId ? "/api/offerings/" + encodeURIComponent(offeringId) : null, "public");
  const options = useResource<BookingOptionsView>(!viaLink && offeringId ? bookingOptionsPath([offeringId]) : null, "public");
  const [picked, setPicked] = useState(byLink ? offeringId : "");

  if (!viaLink && !offeringId) return <div className="ct-page"><div className="ct-empty"><h1>Choose a service to book.</h1><Link className="ct-button" href="/explore/">Explore</Link></div></div>;
  const error = (viaLink && link.error) || offering.error || options.error;
  if (error) return <div className="ct-page"><Problem message={error} retry={() => { link.reload(); offering.reload(); options.reload(); }} /></div>;
  let choices: Choice[] = []; let rules: string[] = []; let sellerName = "";
  if (viaLink) {
    if (!link.data) return <div className="ct-page"><Loading text="Opening booking…" /></div>;
    sellerName = link.data.seller.displayName; rules = link.data.rules;
    choices = link.data.services.map(s => ({ ...s, sellerName }));
  } else {
    if (!offering.data || !options.data) return <div className="ct-page"><Loading text="Opening booking…" /></div>;
    const o = offering.data.offering; const fees = options.data.services[o.id];
    sellerName = o.owner.displayName; rules = options.data.rules;
    if (fees) choices = [{ offeringId: o.id, name: o.name, sellerName, price: o.price ?? null, durationMinutes: o.durationMinutes ?? null, ...fees }];
  }
  const chosen = choices.find(c => c.offeringId === picked) ?? (choices.length === 1 && (!offeringId || choices[0].offeringId === offeringId) ? choices[0] : undefined);
  return <div className="ct-page mb-page bk-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Book</span><h1>{chosen ? chosen.name : `Book with ${sellerName}`}</h1><p>With {sellerName}. Pay the booking fee now to hold your time.</p></div></header>
    {!choices.length ? <section className="mb-card"><p>This service takes enquiries only for now.</p>{!viaLink && <Link className="ct-button ct-button-soft" href={"/profile/?id=" + encodeURIComponent(offering.data!.offering.owner.id) + "#products"}>Send an enquiry</Link>}</section>
      : !chosen ? <section className="mb-card"><h2>Choose a service</h2>{offeringId && !choices.some(c => c.offeringId === offeringId) && <p>The service you chose cannot be booked right now. Choose another one, or send {sellerName} an enquiry from their page.</p>}<ul className="bk-choices">{choices.map(c => <li key={c.offeringId}><button type="button" className="bk-choice" onClick={() => setPicked(c.offeringId)}><strong>{c.name}</strong><small>{feeLine(c)}</small></button></li>)}</ul></section>
      : <BookForm key={chosen.offeringId} choice={chosen} startAt={chosen.offeringId === offeringId ? chosenTime(params.get("at")) : null} rules={rules} linkKey={viaLink ? key : undefined} back={choices.length > 1 ? () => setPicked("") : undefined} />}
  </div>;
}

function feeLine(c: Pick<Choice, "salonFeeMinor" | "homeFeeMinor" | "salonFeeBps" | "homeFeeBps" | "currency">) {
  return [c.salonFeeMinor !== null && `Salon visit fee ${bookingFeeText(c.currency, c.salonFeeMinor, c.salonFeeBps)}`, c.homeFeeMinor !== null && `Home service fee ${bookingFeeText(c.currency, c.homeFeeMinor, c.homeFeeBps)}`].filter(Boolean).join(" · ");
}

function BookForm({ choice, startAt, rules, linkKey, back }: { choice: Choice; startAt: Date | null; rules: string[]; linkKey?: string; back?: () => void }) {
  const { session } = useSession();
  const [mode, setMode] = useState<"salon" | "home">(choice.salonFeeMinor !== null ? "salon" : "home");
  const [date, setDate] = useState(startAt ? localDay(startAt) : "");
  const [time, setTime] = useState(startAt ? localClock(startAt) : "");
  const [note, setNote] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [created, setCreated] = useState<Created | null>(null);
  const request = useRef<string | null>(null);
  // The seller's hours first, then the chosen time once both fields are filled (M-169, M-170).
  const chosenAt = date && time ? new Date(`${date}T${time}`) : null;
  const startsAtIso = chosenAt && !Number.isNaN(chosenAt.getTime()) ? chosenAt.toISOString() : "";
  const availabilityPath = "/api/bookings/availability?offeringId=" + encodeURIComponent(choice.offeringId);
  const hours = useResource<Availability>(session ? availabilityPath : null, viewerScope(session));
  const check = useResource<Availability>(session && startsAtIso ? availabilityPath + "&startsAt=" + encodeURIComponent(startsAtIso) : null, viewerScope(session));
  const slot = startsAtIso ? check.data?.time ?? null : null;
  const fee = mode === "home" ? choice.homeFeeMinor : choice.salonFeeMinor;
  const feeBps = mode === "home" ? choice.homeFeeBps : choice.salonFeeBps;
  const here = typeof window === "undefined" ? "/book/" : window.location.pathname + window.location.search;
  if (!session) return <section className="mb-card"><p>{feeLine(choice)}</p><GuestActions to={here} signInLabel="Sign in to book" /></section>;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!session || busy) return;
    const startsAt = new Date(`${date}T${time}`);
    if (!date || !time || Number.isNaN(startsAt.getTime())) { setIssue("Choose a date and time."); return; }
    request.current ??= crypto.randomUUID();
    setBusy(true); setIssue("");
    try {
      const booking = await api<Created>("/api/bookings", { method: "POST", csrfToken: session.csrfToken, body: { offeringId: choice.offeringId, mode, startsAt: startsAt.toISOString(), note, acceptRules: accepted, clientRequestId: request.current, ...(linkKey ? { linkKey } : {}) } });
      setCreated(booking);
      if (booking.paymentUrl) window.location.assign(booking.paymentUrl);
    } catch (error) { setIssue(errorText(error)); request.current = null; check.reload(); }
    finally { setBusy(false); }
  }
  async function simulate() {
    if (!session || !created) return;
    setBusy(true); setIssue("");
    try { setCreated(await api<Created>("/api/bookings/" + encodeURIComponent(created.id) + "/simulate", { method: "POST", csrfToken: session.csrfToken })); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }

  if (created && created.status === "declined") return <section className="mb-card" role="status"><h2>That time is taken</h2><p>It was booked again before your payment arrived. Your whole booking fee is being refunded{created.simulated ? " (simulated on staging, no money moved)" : ""}.</p><button type="button" className="ct-button" onClick={() => { setCreated(null); request.current = null; setTime(""); }}>Choose another time</button></section>;
  if (created && created.status !== "awaiting_payment") return <section className="mb-card" role="status"><h2>Booking sent</h2><p>Your booking fee is paid{created.simulated ? " (simulated on staging, no money moved)" : ""}. {choice.sellerName} will confirm soon; you’ll get a notification.</p><Link className="ct-button" href="/bookings/">See your bookings</Link></section>;
  if (created && created.simulated) return <section className="mb-card"><p className="mb-test" role="note">Staging preview: this payment is simulated and recorded on the server. No money moves, and production never offers this.</p><button type="button" className="ct-button" disabled={busy} onClick={() => void simulate()}>Simulate paying {bookingMoney(created.currency, created.feeMinor)}</button>{issue && <p className="ct-error-text" role="alert">{issue}</p>}</section>;
  if (created) return <section className="mb-card" role="status"><p>Opening Paystack… If nothing happens, <a href={created.paymentUrl ?? "/bookings/"}>open the payment page</a>.</p></section>;

  const min = localDay(new Date());
  return <form className="mb-card bk-form" onSubmit={event => void submit(event)}>
    {back && <button type="button" className="ct-text-button" onClick={back}>‹ Other services</button>}
    {(choice.price || choice.durationMinutes) && <p className="ct-muted">{choice.price ? `Price ${bookingMoney(choice.price.currency, choice.price.minor)}` : ""}{choice.price && choice.durationMinutes ? " · " : ""}{choice.durationMinutes ? `About ${lengthText(choice.durationMinutes)}` : ""}</p>}
    <fieldset className="bk-modes"><legend>Where</legend>
      {choice.salonFeeMinor !== null && <label className={"bk-mode" + (mode === "salon" ? " is-active" : "")}><input type="radio" name="mode" checked={mode === "salon"} onChange={() => setMode("salon")} /> At the salon<small>Booking fee {bookingFeeText(choice.currency, choice.salonFeeMinor, choice.salonFeeBps)}</small></label>}
      {choice.homeFeeMinor !== null && <label className={"bk-mode" + (mode === "home" ? " is-active" : "")}><input type="radio" name="mode" checked={mode === "home"} onChange={() => setMode("home")} /> Home service<small>Booking fee {bookingFeeText(choice.currency, choice.homeFeeMinor, choice.homeFeeBps)}</small></label>}
    </fieldset>
    <div className="ap-grid">
      <label className="ct-field">Date<input type="date" required min={min} value={date} onChange={e => setDate(e.target.value)} /></label>
      <label className="ct-field">Time<input type="time" required value={time} onChange={e => setTime(e.target.value)} /></label>
    </div>
    {hours.data && <SellerHours hours={hours.data.hours} sellerName={choice.sellerName} />}
    <div className="bk-slot" role="status">
      {startsAtIso && check.loading && !slot && <p className="ct-muted">Checking that time…</p>}
      {startsAtIso && check.error && <p className="ct-error-text">{check.error}</p>}
      {slot?.open && <p className="bk-note">That time is free{slot.placesLeft > 1 ? `, with ${slot.placesLeft} places left` : ""}. It ends about {clockText(slot.endsAt)}.</p>}
      {slot && !slot.open && <div className="mb-test"><p>{slot.reason}</p>{slot.yours ? <Link className="ct-button ct-button-soft" href="/bookings/">Open your bookings</Link> : slot.nextOpenAt
        ? <button type="button" className="ct-button ct-button-soft" onClick={() => { const next = new Date(slot.nextOpenAt!); setDate(localDay(next)); setTime(localClock(next)); }}>Use the next free time: {nextText(slot.nextOpenAt)}</button>
        : <p>Nothing is free in the month after it. Try a later date.</p>}</div>}
    </div>
    <label className="ct-field">Note for {choice.sellerName} (optional)<textarea rows={3} maxLength={1000} value={note} onChange={e => setNote(e.target.value)} placeholder={mode === "home" ? "Your area and how to find you" : "Hair length, style details…"} /></label>
    {fee !== null && choice.price && <p className="bk-note" role="note">You pay {bookingMoney(choice.currency, fee)} now{feeBps ? ` (${bookingPercent(feeBps)} of the ${bookingMoney(choice.price.currency, choice.price.minor)} price)` : ""}. It comes off the price, so you pay {bookingMoney(choice.currency, Math.max(0, choice.price.minor - fee))} to {choice.sellerName} at the appointment.</p>}
    <div className="mb-model" role="note"><strong>Before you book</strong><ul>{rules.map(rule => <li key={rule}>{rule}</li>)}</ul></div>
    <label className="wl-accept"><input type="checkbox" checked={accepted} onChange={e => setAccepted(e.target.checked)} /> I understand the booking fee is not refundable if I cancel or don’t show.</label>
    <button type="submit" className="ct-button" disabled={busy || !accepted || fee === null || slot?.open === false}>{busy ? "Working…" : `Pay ${fee !== null ? bookingMoney(choice.currency, fee) : ""} booking fee`}</button>
    {issue && <p className="ct-error-text" role="alert">{issue}</p>}
  </form>;
}

const two = (n: number) => String(n).padStart(2, "0");
const localDay = (at: Date) => `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
const localClock = (at: Date) => `${two(at.getHours())}:${two(at.getMinutes())}`;
const clockText = (iso: string) => localClock(new Date(iso));
const nextText = (iso: string) => new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function SellerHours({ hours, sellerName }: { hours: Availability["hours"]; sellerName: string }) {
  if (!hours.days && !hours.closed.length) return null;
  let elsewhere = false;
  try { elsewhere = Intl.DateTimeFormat().resolvedOptions().timeZone !== hours.timeZone; } catch { /* the device does not say */ }
  return <details className="bk-holidays"><summary>When {sellerName} takes bookings</summary>
    {hours.days && <ul>{hoursLines(hours.days).map(line => <li key={line}>{line}</li>)}</ul>}
    {hours.closed.length > 0 && <p>Closed {hours.closed.map(day => daysText(day.from, day.to)).join("; ")}.</p>}
    {hours.days && elsewhere && <p className="ct-field-note">These hours are in {hours.timeZone.replace(/_/g, " ")} time. The time you choose is on your own clock.</p>}
  </details>;
}
