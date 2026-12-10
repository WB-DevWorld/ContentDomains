import { ConnectedDomains } from "@/features/connected/Destinations";
import { isPreview } from "@/features/connected/mode";
import { notFound } from "next/navigation";
export const metadata = { title: "Fields of inspiration" };
export default function Page() {
  if (isPreview) notFound();
  return <ConnectedDomains />;
}
