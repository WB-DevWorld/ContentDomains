import type { Metadata } from "next";
import PlanPreview from "@/features/matlao/PlanPreview";
import { CommercialPage } from "@/features/membership/Common";
export const metadata: Metadata = { title: "Membership" };
export default function PlanPage() {
  return (
    <CommercialPage
      title="Membership"
      intro="Find a plan for the way you create."
      page="/plans/"
    >
      <PlanPreview />
    </CommercialPage>
  );
}
