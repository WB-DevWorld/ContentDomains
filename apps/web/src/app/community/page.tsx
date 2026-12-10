import { Suspense } from "react";
import Community from "@/features/community/Community";
import { ConnectedCommunity } from "@/features/connected/Destinations";
import { isPreview } from "@/features/connected/mode";
export const metadata = { title: "Curated accounts" };
export default function Page() {
  if (!isPreview) return <ConnectedCommunity />;
  return (
    <Suspense fallback={<p>Opening curated accounts…</p>}>
      <Community />
    </Suspense>
  );
}
