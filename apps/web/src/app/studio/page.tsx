import Studio from "@/features/studio/Studio";
import ConnectedStudio from "@/features/connected/Studio";
import { isPreview } from "@/features/connected/mode";
export const metadata = { title: "Create a post", robots: { index: false, follow: false } };
export default function StudioPage() {
  return isPreview ? <Studio /> : <ConnectedStudio />;
}
