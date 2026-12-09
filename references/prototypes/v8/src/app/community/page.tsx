import { Suspense } from "react";
import Community from "@/features/community/Community";
export const metadata = { title: "Curated accounts" };
export default function Page() {
  return (
    <Suspense fallback={<p>Opening curated accounts…</p>}>
      <Community />
    </Suspense>
  );
}
