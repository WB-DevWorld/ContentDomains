import InstallAdmin from "@/features/connected/InstallAdmin";
import { AdminHub } from "@/features/connected/AdminHub";
export const metadata = { title: "App install · Install and notifications · Admin", robots: { index: false, follow: false } };
export default function InstallAdminPage() {
  return <AdminHub hub="reach" here="/admin/install/"><InstallAdmin embedded /></AdminHub>;
}
