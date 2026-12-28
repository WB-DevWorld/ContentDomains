import { Suspense } from "react";
import AdminShopOrder from "@/features/connected/AdminShopOrder";
export const metadata = { title: "One order · Shop · Admin", robots: { index: false, follow: false } };
export default function AdminShopOrderPage() {
  return <Suspense><AdminShopOrder /></Suspense>;
}
