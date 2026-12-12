import { Suspense } from "react";
import PublicRankings from "@/features/connected/PublicRankings";
export const metadata = { title: "Hairstyle rankings", description: "Top hairstyles by country and year, with the sources behind every place." };
export default function RankingsPage() {
  return <Suspense fallback={<p>Opening rankings…</p>}><PublicRankings /></Suspense>;
}
