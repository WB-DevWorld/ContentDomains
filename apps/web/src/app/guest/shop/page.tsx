import Shop from "@/features/connected/Shop";
import { FirstData } from "@/features/connected/first-data";
import { listMetadata, type Query } from "@/features/connected/public-pages";
import { firstParts } from "@/features/connected/public-reads";
import { SHOP_PATH } from "@/features/connected/page-paths";

// What a signed-out visitor gets at /shop/ (M-175, next.config.ts). A filtered shelf is asked for by the browser.
export const generateMetadata = () => listMetadata("/shop/", "Matlao Shop", "Hair care, tools and more, with prices in cedis and delivery in Ghana.");
export default async function Page({ searchParams }: { searchParams: Promise<Query> }) {
  const plain = !Object.keys(await searchParams).length;
  return <FirstData parts={plain ? await firstParts(SHOP_PATH) : []}><Shop /></FirstData>;
}
