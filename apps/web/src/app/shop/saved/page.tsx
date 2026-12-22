import type { Metadata } from "next";
import ShopSaved from "@/features/connected/ShopSaves";
export const metadata: Metadata = { title: "Saved products · Matlao Shop" };
/** M-145: products a member saved for later, with their notices. */
export default function Page() {
  return <ShopSaved />;
}
