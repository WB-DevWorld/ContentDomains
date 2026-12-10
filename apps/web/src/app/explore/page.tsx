import { Suspense } from "react";
import { Discover } from "@/features/discovery/Gallery";
import { ConnectedExplore } from "@/features/connected/Destinations";
import { isPreview } from "@/features/connected/mode";
export const metadata = { title: "Explore" };
export default function Explore() {
  return isPreview ? <Discover /> : <Suspense fallback={<p>Opening explore…</p>}><ConnectedExplore /></Suspense>;
}
