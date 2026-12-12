import { Suspense } from "react";
import { ConnectedExplore } from "@/features/connected/Destinations";
export const metadata = { title: "Explore" };
export default function Explore() {
  return <Suspense fallback={<p>Opening explore…</p>}><ConnectedExplore /></Suspense>;
}
