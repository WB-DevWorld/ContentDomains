import type { Metadata } from "next";
import ShopReturn from "@/features/connected/ShopReturn";
export const metadata: Metadata = { title: "Matlao Shop", robots: { index: false } };
// M-122: Paystack sends members back here after paying a connected Medusa store's order
// (CETECH_Medusa's PAYSTACK_CALLBACK_URL is https://matlao.com/shop/return/). The shop page
// checks waiting orders by itself, so this page only hands over to it, keeping ?reference=.
export default function Page() {
  return <ShopReturn />;
}
