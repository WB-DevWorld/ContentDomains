import { notFound } from "next/navigation";
import Editorial from "@/features/community/Editorial";
import { isPreview } from "@/features/connected/mode";
export const metadata = { title: "Editorial seed preview" };
export default function Page() {
  if (!isPreview) notFound();
  return <Editorial />;
}
