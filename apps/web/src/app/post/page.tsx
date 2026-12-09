import { Suspense } from "react";
import LocalPostPage from "@/features/local-posts/LocalPostPage";
import ConnectedPost from "@/features/connected/Post";
import { isPreview } from "@/features/connected/mode";
export const metadata = {
  title: "Community post",
  robots: { index: false, follow: false },
};
export default function Page() {
  return (
    <Suspense fallback={<p>Opening post…</p>}>
      {isPreview ? <LocalPostPage /> : <ConnectedPost />}
    </Suspense>
  );
}
