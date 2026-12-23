import type { Metadata } from "next";
import ShopMomo from "@/features/connected/ShopMomo";
export const metadata: Metadata = { title: "Pay with MoMo · Matlao Shop", robots: { index: false, follow: false } };
/** M-151: one order's manual MoMo payment, at /shop/pay/?order=<id>. */
export default function Page() {
  return <ShopMomo />;
}
