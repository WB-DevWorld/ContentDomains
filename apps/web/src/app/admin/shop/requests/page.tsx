import { AdminShopAsked } from "@/features/connected/AdminShop";
import { AdminHub } from "@/features/connected/AdminHub";
export const metadata = { title: "What members ask for · Shop · Admin", robots: { index: false, follow: false } };
export default function AdminShopAskedPage() {
  return <AdminHub hub="shop" here="/admin/shop/requests/"><AdminShopAsked embedded /></AdminHub>;
}
