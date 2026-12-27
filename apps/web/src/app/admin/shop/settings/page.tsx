import AdminShopSettings from "@/features/connected/AdminShop";
import { AdminHub } from "@/features/connected/AdminHub";
export const metadata = { title: "Settings · Shop · Admin", robots: { index: false, follow: false } };
export default function AdminShopSettingsPage() {
  return <AdminHub hub="shop" here="/admin/shop/settings/"><AdminShopSettings embedded /></AdminHub>;
}
