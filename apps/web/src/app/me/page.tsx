import type { Metadata } from "next";
import { Suspense } from "react";
import LocalProfile from "./LocalProfile";
import { ConnectedOwnerPortfolio } from "@/features/connected/ProfilePortfolio";
import { isPreview } from "@/features/connected/mode";
export const metadata: Metadata = { title: "Your profile", robots: { index: false, follow: false } };
export default function ProfilePage() {
  return isPreview ? <LocalProfile /> : <Suspense fallback={<p>Opening your profile…</p>}><ConnectedOwnerPortfolio /></Suspense>;
}
