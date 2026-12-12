import { Suspense } from "react";
import ReviewQueue from "@/features/connected/ReviewQueue";
export const metadata = { title: "Editorial review", robots: { index: false, follow: false } };
export default function ReviewPage() {
  return <Suspense fallback={<p>Opening the review queue…</p>}><ReviewQueue /></Suspense>;
}
