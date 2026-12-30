"use client";
import Link from "next/link";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Offering } from "./contracts";
import { useResource } from "./resource";
import { useSession } from "./session";
import { bookPath, rememberedLinkKey } from "./maker-link";
import { formatPrice, offeringDuration } from "./offer-price";
import "./bookings.css";

// Bookings (M-133). Service cards show "Book" only when the seller takes bookings for that
// service. One read per list answers for every card in it (M-111: never one read per card).
export type BookingFees = { salonFeeBps: number | null; homeFeeBps: number | null; salonFeeMinor: number | null; homeFeeMinor: number | null; currency: string };
export type BookingOptionsView = { enabled: boolean; currency: string; rules: string[]; percentRange?: { minimumBps: number; maximumBps: number; minimumMinor: number; homeMustExceedSalon?: boolean }; services: Record<string, BookingFees> };

/** Booking on a maker's page (M-202), all services in one read. linkKey: only for the seller themselves. */
export type BookingPage = { services: Record<string, BookingFees>; timeZone: string; hoursSet: boolean; times: Record<string, string[]>; linkKey?: string; paused?: boolean; closed?: boolean; hoursPlan?: string | null };

const BookingOptionsContext = createContext<Record<string, BookingFees>>({});

export const bookingOptionsPath = (ids: string[]) => ids.length ? "/api/bookings/options?ids=" + [...new Set(ids)].sort().slice(0, 50).map(encodeURIComponent).join(",") : null;

/** Wraps a list of offerings: asks once which of its services take bookings. */
export function BookingOptions({ offerings, children }: { offerings: Offering[]; children: ReactNode }) {
  const ids = offerings.filter(item => item.kind === "service" && item.status === "active").map(item => item.id);
  const options = useResource<BookingOptionsView>(bookingOptionsPath(ids), "public");
  return <BookingOptionsContext.Provider value={options.data?.services ?? {}}>{children}</BookingOptionsContext.Provider>;
}

/** The same for a page that already has the answer: a maker's own page reads it with its first parts (M-202). */
export function KnownBookingOptions({ services, children }: { services: Record<string, BookingFees>; children: ReactNode }) {
  return <BookingOptionsContext.Provider value={services}>{children}</BookingOptionsContext.Provider>;
}

/** The maker's own link key when the client came by their link, on this page or earlier in this tab (M-202). */
export function useMakerLinkKey(sellerId: string, onPage?: string | null) {
  const [remembered, setRemembered] = useState<string | null>(null);
  useEffect(() => setRemembered(rememberedLinkKey(sellerId)), [sellerId]);
  return onPage ?? remembered;
}

/** 1250 → "12.5%". */
export function bookingPercent(bps: number) {
  return `${(bps / 100).toFixed(2).replace(/\.?0+$/u, "")}%`;
}

/** "GHS 50 (12.5% of the price)": the amount and the seller's share, as clients see them before booking. */
export function bookingFeeText(currency: string, minor: number, bps: number | null | undefined) {
  return bookingMoney(currency, minor) + (bps ? ` (${bookingPercent(bps)} of the price)` : "");
}

export function bookingMoney(currency: string, minor: number) {
  return `${currency} ${Math.floor(minor / 100).toLocaleString("en-GB")}${minor % 100 ? "." + String(minor % 100).padStart(2, "0") : ""}`;
}

/** The fees of one service, or undefined when it takes no bookings. */
export function useBookingFees(offeringId: string): BookingFees | undefined { return useContext(BookingOptionsContext)[offeringId]; }

/** The lowest booking fee a client can pay, and whether another way of being served costs more. */
export function lowestFee(fees: BookingFees) {
  const salonFirst = fees.salonFeeMinor !== null && (fees.homeFeeMinor === null || fees.salonFeeMinor <= fees.homeFeeMinor);
  const minor = salonFirst ? fees.salonFeeMinor! : fees.homeFeeMinor!;
  return { minor, bps: salonFirst ? fees.salonFeeBps : fees.homeFeeBps, varies: fees.salonFeeMinor !== null && fees.homeFeeMinor !== null && fees.salonFeeMinor !== fees.homeFeeMinor };
}

/**
 * "Book" on a service. With the lowest booking fee on the button in lists; `plain` where BookingNote
 * says it in a sentence beside it (M-220). Nothing when the service takes no bookings.
 */
export function BookButton({ offering, linkKey: onPage, plain = false, known = false }: { offering: Offering; linkKey?: string | null; plain?: boolean; /** The list already said it takes bookings: no need to wait for the fees. */ known?: boolean }) {
  const { session } = useSession();
  const linkKey = useMakerLinkKey(offering.accountId, onPage);
  const fees = useBookingFees(offering.id);
  if ((!fees && !(known && plain)) || session?.account.id === offering.accountId) return null;
  const lowest = fees && lowestFee(fees);
  return <Link className="ac-button bk-book" href={bookPath(offering, { linkKey })}>{plain || !fees || !lowest ? "Book" : <>Book · fee {bookingMoney(fees.currency, lowest.minor)}{lowest.bps ? ` (${bookingPercent(lowest.bps)})` : ""}</>}</Link>;
}

/** What booking costs now, in a sentence, before anybody presses Book. */
export function bookingNote(fees: BookingFees, price: { minor: number; currency: string } | null | undefined) {
  const { minor, varies } = lowestFee(fees);
  if (price && minor >= price.minor) return "You pay the full price when you book.";
  return `${varies ? "From " : ""}${formatPrice({ minor, currency: fees.currency })} to book, the rest at your appointment.`;
}

/** 1250 → "12.5" for an input; null → "". */
export function percentText(bps: number | null | undefined) {
  return bps ? (bps / 100).toFixed(2).replace(/\.?0+$/u, "") : "";
}

/** What a typed percentage comes to on a price, as the client will pay it (at least the minimum, never more than the price). */
export function bookingFeePreview(priceMinor: number, text: string, minimumMinor: number): number | null {
  const clean = text.trim().replace(/%$/u, "").trim();
  if (!/^\d{1,3}(\.\d{1,2})?$/u.test(clean)) return null;
  const bps = Math.round(Number(clean) * 100);
  if (bps <= 0) return null;
  return Math.max(1, Math.min(priceMinor, Math.max(minimumMinor, Math.round(priceMinor * bps / 10_000))));
}

export type PercentRange = { minimumBps: number; maximumBps: number; minimumMinor: number };

/**
 * The booking fee as a share of the price (owner, 21 Dec 2026), for a salon visit, home
 * service or both, with the amount it comes to shown as the seller types. Used on the
 * service form and on Bookings › Take bookings.
 */
export function BookingPercentFields({ price, salon, home, onSalon, onHome, range, homeMustExceedSalon }: {
  price: { minor: number; currency: string }; salon: string; home: string; onSalon(value: string): void; onHome(value: string): void; range: PercentRange; homeMustExceedSalon: boolean;
}) {
  const salonAmount = bookingFeePreview(price.minor, salon, range.minimumMinor);
  const homeAmount = bookingFeePreview(price.minor, home, range.minimumMinor);
  return <>
    <div className="ap-grid">
      <label className="ct-field">Salon visit booking fee (% of price)<input inputMode="decimal" value={salon} onChange={e => onSalon(e.target.value)} placeholder="Leave empty if not offered" aria-describedby="bk-fee-help" />
        {salonAmount !== null && <small className="bk-amount">Clients pay {bookingMoney(price.currency, salonAmount)} when they book</small>}</label>
      <label className="ct-field">Home service booking fee (% of price)<input inputMode="decimal" value={home} onChange={e => onHome(e.target.value)} placeholder="Leave empty if not offered" aria-describedby="bk-fee-help" />
        {homeAmount !== null && <small className="bk-amount">Clients pay {bookingMoney(price.currency, homeAmount)} when they book</small>}</label>
    </div>
    <small className="ap-hint" id="bk-fee-help">From {bookingPercent(range.minimumBps)} to {bookingPercent(range.maximumBps)} of the price, at least {bookingMoney(price.currency, range.minimumMinor)}.{homeMustExceedSalon ? " If you offer both, home service must be the higher share." : ""} Clients pay it when they book and the rest at the appointment. It isn’t refunded if they cancel or don’t come.</small>
  </>;
}

export { offeringDuration };
