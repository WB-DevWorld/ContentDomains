import ManagedAccounts from "@/features/connected/ManagedAccounts";
export const metadata = { title: "Curated accounts", robots: { index: false, follow: false } };
export default function CuratedAccountsPage() {
  return <ManagedAccounts />;
}
