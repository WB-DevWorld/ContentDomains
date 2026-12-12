import { Suspense } from "react";
import ConnectedPost from "@/features/connected/Post";
export const metadata = {
  title: "Community post",
  robots: { index: false, follow: false },
};
export default function Page() {
  return <Suspense fallback={<p>Opening post…</p>}><ConnectedPost /></Suspense>;
}
