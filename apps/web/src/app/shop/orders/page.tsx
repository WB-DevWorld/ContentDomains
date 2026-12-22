import type { Metadata } from "next";
import Shop from "@/features/connected/Shop";
export const metadata: Metadata = { title: "Your orders · Matlao Shop", robots: { index: false, follow: false } };
/** M-144: the shop's orders on its own page; the shelf is /shop/. */
export default function Page() {
  return <Shop view="orders" />;
}
