import type { Metadata } from "next";
import { Suspense } from "react";
import ShopRequest from "@/features/connected/ShopRequest";
export const metadata: Metadata = { title: "Ask the shop to get it · Matlao Shop", robots: { index: false, follow: false } };
/** M-182: ask the shop for something it doesn't have, and follow the answer. */
export default function Page() {
  return <Suspense><ShopRequest /></Suspense>;
}
