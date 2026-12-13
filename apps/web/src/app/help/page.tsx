import type { Metadata } from "next";
import LegalPage from "@/features/connected/Legal";
// Draft until a lawyer has reviewed it (M-069), so search engines are asked not to index it.
export const metadata: Metadata = { title: "Help and contact", robots: { index: false, follow: false } };
export default function Page() {
  return <LegalPage page="help" />;
}
