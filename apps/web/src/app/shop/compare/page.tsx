import type { Metadata } from "next";
import ShopCompare from "@/features/connected/ShopCompare";
export const metadata: Metadata = { title: "Compare products · Matlao Shop", robots: { index: false, follow: false } };
/** M-146: products chosen on this device, side by side. */
export default function Page() {
  return <ShopCompare />;
}
