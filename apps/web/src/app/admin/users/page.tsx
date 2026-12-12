import AdminUsers from "@/features/connected/AdminUsers";
export const metadata = { title: "Users · Admin", robots: { index: false, follow: false } };
export default function AdminUsersPage() {
  return <AdminUsers />;
}
