import type { Metadata } from "next";
import Shop from "@/features/connected/Shop";
export const metadata: Metadata = { title: "Your bag · Matlao Shop" };
/** M-144: the shop's bag on its own page; the shelf is /shop/. */
export default function Page() {
  return <Shop view="bag" />;
}
