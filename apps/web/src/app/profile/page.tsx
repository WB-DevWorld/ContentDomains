import { Suspense } from "react";
import { ConnectedProfile } from "@/features/connected/Destinations";
export const metadata = { title: "Profile", robots: { index: false, follow: false } };
export default function Page() {
  return <Suspense fallback={<p>Opening the profile…</p>}><ConnectedProfile /></Suspense>;
}
