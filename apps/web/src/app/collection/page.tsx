import { Suspense } from "react";
import { ConnectedPublicCollection } from "@/features/connected/Destinations";
import { isPreview } from "@/features/connected/mode";
import { notFound } from "next/navigation";
export const metadata = { title: "Collection", robots: { index: false, follow: false } };
export default function Page() {
  if (isPreview) notFound();
  return <Suspense fallback={<p>Opening the collection…</p>}><ConnectedPublicCollection /></Suspense>;
}
