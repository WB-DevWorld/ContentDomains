import type { Metadata } from "next";
import RankingsRules from "@/features/connected/RankingsRules";
export const metadata: Metadata = { title: "How Matlao Rankings work" };
export default function Page() {
  return <RankingsRules />;
}
