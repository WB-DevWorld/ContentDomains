import type { Metadata } from "next";
import Shop from "@/features/connected/Shop";
import { EarlyReads } from "@/features/connected/EarlyReads";
import { SHOP_PATH } from "@/features/connected/page-paths";
export const metadata: Metadata = { title: "Matlao Shop" };
export default function Page() {
  return <><EarlyReads plainAddress paths={[SHOP_PATH]} /><Shop /></>;
}
