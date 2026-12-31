import Shop from "@/features/connected/Shop";
import { FirstData } from "@/features/connected/first-data";
import { firstParts } from "@/features/connected/public-reads";
import { SHOP_BAG_PATH } from "@/features/connected/page-paths";

// What a signed-out visitor gets at /shop/bag/ (M-229). Their bag is on their device; the products in it come with the page.
export { metadata } from "@/app/shop/bag/page";
export default async function Page() {
  return <FirstData parts={await firstParts(SHOP_BAG_PATH)}><Shop view="bag" visitor /></FirstData>;
}
