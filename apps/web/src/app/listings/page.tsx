import ConnectedOfferings from "@/features/connected/OwnOfferings";
// v10 /listings/ is the member's own products and services; connected keeps them at /offerings/ too.
export const metadata = { title: "Products and services", robots: { index: false, follow: false } };
export default function Page() { return <ConnectedOfferings />; }
