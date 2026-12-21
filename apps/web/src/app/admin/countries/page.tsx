import AdminCountries from "@/features/connected/AdminCountries";
export const metadata = { title: "Countries · Admin", robots: { index: false, follow: false } };
export default function AdminCountriesPage() {
  return <AdminCountries />;
}
