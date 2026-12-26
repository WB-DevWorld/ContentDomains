import { Suspense } from "react";
import AdminShopOrders from "@/features/connected/AdminShopOrders";
import { AdminHub } from "@/features/connected/AdminHub";
export const metadata = { title: "Orders · Shop · Admin", robots: { index: false, follow: false } };
export default function AdminShopOrdersPage() {
  return <AdminHub hub="shop" here="/admin/shop/"><Suspense><AdminShopOrders embedded /></Suspense></AdminHub>;
}
