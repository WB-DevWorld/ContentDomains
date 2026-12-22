import { Suspense } from "react";
import PromoteHow from "@/features/connected/PromoteHow";
export const metadata = { title: "How promoting works", robots: { index: false, follow: false } };
export default function Page() {
  return <Suspense><PromoteHow /></Suspense>;
}
