import { Suspense } from "react";
import ConnectedActivity from "@/features/connected/Activity";
export default function ActivityPage() {
  return <Suspense fallback={<p>Opening activity…</p>}><ConnectedActivity /></Suspense>;
}
