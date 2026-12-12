import ManagedAccounts from "@/features/connected/ManagedAccounts";
// v10 /community/editorial/ is the staff "Editorial seed preview". Connected seeds the community
// through staff-run curated accounts (M-020), so this address opens that staff page.
export const metadata = { title: "Editorial seed preview", robots: { index: false, follow: false } };
export default function Page() { return <ManagedAccounts />; }
