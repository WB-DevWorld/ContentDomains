import { Suspense } from "react";
import { notFound } from "next/navigation";
import ReviewQueue from "@/features/connected/ReviewQueue";
import { isPreview } from "@/features/connected/mode";
export const metadata = { title: "Editorial review", robots: { index: false, follow: false } };
export default function ReviewPage() {
  if (isPreview) notFound();
  return <Suspense fallback={<p>Opening the review queue…</p>}><ReviewQueue /></Suspense>;
}
