import NotificationAdmin from "@/features/connected/NotificationAdmin";
import { AdminHub } from "@/features/connected/AdminHub";
export const metadata = { title: "Notifications · Install and notifications · Admin", robots: { index: false, follow: false } };
export default function NotificationAdminPage() {
  return <AdminHub hub="reach" here="/admin/notifications/"><NotificationAdmin embedded /></AdminHub>;
}
