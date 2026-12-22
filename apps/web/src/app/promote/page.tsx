import { Suspense } from "react";
import Promote from "@/features/connected/Promote";
export const metadata = { title: "Promote a post", robots: { index: false, follow: false } };
export default function PromotePage() {
  return <Suspense><Promote /></Suspense>;
}
