import AdminRequests from "@/features/connected/AdminRequests";
export const metadata = { title: "Requests · Admin", robots: { index: false, follow: false } };
export default function AdminRequestsPage() {
  return <AdminRequests />;
}
