import type { Metadata } from "next";
import { Suspense } from "react";
import { ConnectedOwnerPortfolio } from "@/features/connected/ProfilePortfolio";
export const metadata: Metadata = { title: "Your profile", robots: { index: false, follow: false } };
export default function ProfilePage() {
  return <Suspense fallback={<p>Opening your profile…</p>}><ConnectedOwnerPortfolio /></Suspense>;
}
