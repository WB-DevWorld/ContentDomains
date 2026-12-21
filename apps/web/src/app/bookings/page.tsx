import { Suspense } from "react";
import Bookings from "@/features/connected/Bookings";
export const metadata = { title: "Bookings", robots: { index: false, follow: false } };
export default function BookingsPage() {
  return <Suspense fallback={<p>Opening your bookings…</p>}><Bookings /></Suspense>;
}
