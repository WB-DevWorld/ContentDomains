import type { Metadata } from "next";
import LegalPage from "@/features/connected/Legal";
// In force from 26 December 2026 (M-152). Kept out of search engines while Matlao is invite-only.
export const metadata: Metadata = { title: "Hair and beauty returns", robots: { index: false, follow: false } };
export default function Page() {
  return <LegalPage page="hairReturns" />;
}
