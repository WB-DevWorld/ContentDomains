import AiKeys from "@/features/connected/AiKeys";
import { AdminHub } from "@/features/connected/AdminHub";
export const metadata = { title: "Keys · AI · Admin", robots: { index: false, follow: false } };
export default function AdminAiKeysPage() {
  return <AdminHub hub="ai" here="/admin/settings/keys/"><AiKeys embedded /></AdminHub>;
}
