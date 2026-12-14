import AiSettings from "@/features/connected/AiSettings";
import { AdminHub } from "@/features/connected/AdminHub";
export const metadata = { title: "AI features and costs · AI · Admin", robots: { index: false, follow: false } };
export default function AdminAiSettingsPage() {
  return <AdminHub hub="ai" here="/admin/settings/ai/"><AiSettings embedded /></AdminHub>;
}
