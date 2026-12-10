import { Suspense } from "react";
import { ConnectedProfile } from "@/features/connected/Destinations";
import { isPreview } from "@/features/connected/mode";
import { notFound } from "next/navigation";
export const metadata = { title: "Profile", robots: { index: false, follow: false } };
export default function Page() {
  if (isPreview) notFound();
  return <Suspense fallback={<p>Opening the profile…</p>}><ConnectedProfile /></Suspense>;
}
