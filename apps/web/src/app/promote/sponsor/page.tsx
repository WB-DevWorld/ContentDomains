import { Suspense } from "react";
import PromoteSponsor from "@/features/connected/PromoteSponsor";
export const metadata = { title: "Sponsor a page", robots: { index: false, follow: false } };
export default function Page() {
  return <Suspense><PromoteSponsor /></Suspense>;
}
