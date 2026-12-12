import type { Metadata } from "next";
import Shop from "@/features/shop/Shop";
export const metadata: Metadata = { title: "Matlao Shop" };
export default function Page() {
  return <Shop />;
}
