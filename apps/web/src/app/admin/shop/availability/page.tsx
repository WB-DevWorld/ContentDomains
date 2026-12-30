import AdminShopAvailability from "@/features/connected/AdminShopAvailability";
import { AdminHub } from "@/features/connected/AdminHub";
export const metadata = { title: "Availability · Shop · Admin", robots: { index: false, follow: false } };
export default function AdminShopAvailabilityPage() {
  return <AdminHub hub="shop" here="/admin/shop/availability/"><AdminShopAvailability embedded /></AdminHub>;
}
