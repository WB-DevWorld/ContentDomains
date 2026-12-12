import { Suspense } from "react";
import LocalPostPage from "@/features/local-posts/LocalPostPage";
export const metadata = {
  title: "Community post",
  robots: { index: false, follow: false },
};
export default function Page() {
  return (
    <Suspense fallback={<p>Opening post…</p>}>
      <LocalPostPage />
    </Suspense>
  );
}
