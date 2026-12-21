import AdminBookings from "@/features/connected/AdminBookings";
export const metadata = { title: "Bookings · Admin", robots: { index: false, follow: false } };
export default function AdminBookingsPage() {
  return <AdminBookings />;
}
