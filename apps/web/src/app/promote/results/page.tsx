import { Suspense } from "react";
import PromoteResults from "@/features/connected/PromoteResults";
export const metadata = { title: "Your promotions", robots: { index: false, follow: false } };
export default function Page() {
  return <Suspense><PromoteResults /></Suspense>;
}
