import AdminHome from "@/features/connected/AdminHome";
export const metadata = { title: "Admin", robots: { index: false, follow: false } };
export default function AdminPage() {
  return <AdminHome />;
}
