import { Suspense } from "react";
import type { Metadata } from "next";
import ShopProduct from "@/features/connected/ShopProduct";
export const metadata: Metadata = { title: "Matlao Shop" };
// M-075: /shop/product/?id=woo-123, a query-string page like /post/?id=.
export default function Page() {
  return <Suspense fallback={<p>Opening the product…</p>}><ShopProduct /></Suspense>;
}
