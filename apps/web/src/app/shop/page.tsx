import type { Metadata } from "next";
import Shop from "@/features/shop/Shop";
import { ConnectedShelf } from "@/features/connected/Destinations";
import { isPreview } from "@/features/connected/mode";
export const metadata: Metadata = { title: "Matlao Shop" };
export default function Page() {
  return isPreview ? <Shop /> : <ConnectedShelf />;
}
