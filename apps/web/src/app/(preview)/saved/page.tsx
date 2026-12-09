import { Saved } from "@/features/discovery/Gallery";
import { SavedCurated } from "@/features/community/Projection";
import { SavedDevicePosts } from "@/features/local-posts/LocalPostPage";
export const metadata = { title: "Saved looks" };
export default function SavedPage() {
  return (
    <>
      <Saved />
      <SavedDevicePosts />
      <SavedCurated />
    </>
  );
}
