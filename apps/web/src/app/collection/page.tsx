import { Suspense } from "react";
import { ConnectedPublicCollection } from "@/features/connected/Destinations";
export const metadata = { title: "Collection", robots: { index: false, follow: false } };
export default function Page() {
  return <Suspense fallback={<p>Opening the collection…</p>}><ConnectedPublicCollection /></Suspense>;
}
