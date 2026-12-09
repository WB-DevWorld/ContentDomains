import { notFound } from "next/navigation";
import ConnectedOfferings from "@/features/connected/Offerings";
import { isPreview } from "@/features/connected/mode";
export const metadata = { title: "Your products & services", robots: { index: false, follow: false } };
export default function OfferingsPage() { if (isPreview) notFound(); return <ConnectedOfferings />; }
