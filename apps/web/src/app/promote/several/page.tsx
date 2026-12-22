import { Suspense } from "react";
import PromoteSeveral from "@/features/connected/PromoteSeveral";
export const metadata = { title: "Promote several posts", robots: { index: false, follow: false } };
export default function Page() {
  return <Suspense><PromoteSeveral /></Suspense>;
}
