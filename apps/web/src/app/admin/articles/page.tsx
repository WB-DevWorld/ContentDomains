import ArticleList from "@/features/connected/ArticleList";
export const metadata = { title: "Articles · Admin", robots: { index: false, follow: false } };
export default function AdminArticlesPage() {
  return <ArticleList />;
}
