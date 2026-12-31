import { Suspense } from "react";
import { ConnectedExplore } from "@/features/connected/ExploreGrid";
import { EarlyReads } from "@/features/connected/EarlyReads";
import { exploreChoice, explorePath } from "@/features/connected/page-paths";
export const metadata = { title: "Explore" };
export default function Explore() {
  return <><EarlyReads plainAddress paths={[explorePath(exploreChoice({ get: () => null }))]} /><Suspense fallback={<p>Opening explore…</p>}><ConnectedExplore /></Suspense></>;
}
