import { Saved } from "@/features/discovery/Gallery";
import { SavedCurated } from "@/features/community/Projection";
import { SavedDevicePosts } from "@/features/local-posts/LocalPostPage";
import { ConnectedSaved } from "@/features/connected/Destinations";
import { isPreview } from "@/features/connected/mode";
export const metadata = { title: "Saved looks" };
export default function SavedPage() {
  if (!isPreview) return <ConnectedSaved />;
  return (
    <>
      <Saved />
      <SavedDevicePosts />
      <SavedCurated />
    </>
  );
}
