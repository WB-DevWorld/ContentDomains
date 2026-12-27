import { AdminShopHidden } from "@/features/connected/AdminShop";
import { AdminHub } from "@/features/connected/AdminHub";
export const metadata = { title: "Hidden products · Shop · Admin", robots: { index: false, follow: false } };
export default function AdminShopHiddenPage() {
  return <AdminHub hub="shop" here="/admin/shop/hidden/"><AdminShopHidden embedded /></AdminHub>;
}
