import { Suspense } from "react";
import VisitReview from "@/features/connected/VisitReview";
export const metadata = { title: "Review your visit", robots: { index: false, follow: false } };
/** M-201: a client's review of a visit, and how it lasted. */
export default function Page() {
  return <Suspense fallback={<p>Opening your visit…</p>}><VisitReview /></Suspense>;
}
