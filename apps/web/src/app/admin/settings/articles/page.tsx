import ArticleSettings from "@/features/connected/ArticleSettings";
import { AdminHub } from "@/features/connected/AdminHub";
export const metadata = { title: "Automatic articles · AI · Admin", robots: { index: false, follow: false } };
export default function AdminArticleSettingsPage() {
  return <AdminHub hub="ai" here="/admin/settings/articles/"><ArticleSettings embedded /></AdminHub>;
}
