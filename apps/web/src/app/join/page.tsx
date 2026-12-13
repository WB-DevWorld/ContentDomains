import { Suspense } from "react";
import JoinMatlao from "@/features/connected/Join";
export const metadata = { title: "Join Matlao", robots: { index: false, follow: false } };
export default function JoinPage() {
  return <Suspense fallback={null}><JoinMatlao /></Suspense>;
}
