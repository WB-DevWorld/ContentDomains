import { Suspense } from "react";
import ConnectedActivity from "@/features/connected/Activity";
import PreviewActivity from "@/features/connected/PreviewActivity";
import { isPreview } from "@/features/connected/mode";
export default function ActivityPage() {
  return isPreview ? <PreviewActivity /> : <Suspense fallback={<p>Opening activity…</p>}><ConnectedActivity /></Suspense>;
}
