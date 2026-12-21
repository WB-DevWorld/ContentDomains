"use client";
import Link from "next/link";
import { createContext, useContext, type ReactNode } from "react";
import type { Offering } from "./contracts";
import { useResource } from "./resource";
import { useSession } from "./session";

// Bookings (M-133). Service cards show "Book" only when the seller takes bookings for that
// service. One read per list answers for every card in it (M-111: never one read per card).
export type BookingFees = { salonFeeMinor: number | null; homeFeeMinor: number | null; currency: string };
export type BookingOptionsView = { enabled: boolean; currency: string; rules: string[]; services: Record<string, BookingFees> };

const BookingOptionsContext = createContext<Record<string, BookingFees>>({});

export const bookingOptionsPath = (ids: string[]) => ids.length ? "/api/bookings/options?ids=" + [...new Set(ids)].sort().slice(0, 50).map(encodeURIComponent).join(",") : null;

/** Wraps a list of offerings: asks once which of its services take bookings. */
export function BookingOptions({ offerings, children }: { offerings: Offering[]; children: ReactNode }) {
  const ids = offerings.filter(item => item.kind === "service" && item.status === "active").map(item => item.id);
  const options = useResource<BookingOptionsView>(bookingOptionsPath(ids), "public");
  return <BookingOptionsContext.Provider value={options.data?.services ?? {}}>{children}</BookingOptionsContext.Provider>;
}

export function bookingMoney(currency: string, minor: number) {
  return `${currency} ${Math.floor(minor / 100).toLocaleString("en-GB")}${minor % 100 ? "." + String(minor % 100).padStart(2, "0") : ""}`;
}

/** "Book" on a service card, with the lowest booking fee. Nothing when the service takes no bookings. */
export function BookButton({ offering }: { offering: Offering }) {
  const { session } = useSession();
  const fees = useContext(BookingOptionsContext)[offering.id];
  if (!fees || session?.account.id === offering.accountId) return null;
  const lowest = Math.min(...[fees.salonFeeMinor, fees.homeFeeMinor].filter((v): v is number => v !== null));
  return <Link className="ac-button bk-book" href={"/book/?offering=" + encodeURIComponent(offering.id)}>Book · fee {bookingMoney(fees.currency, lowest)}</Link>;
}
