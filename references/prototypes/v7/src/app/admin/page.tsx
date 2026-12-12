import type { Metadata } from "next";
import { CommercialPage } from "@/features/membership/Common";
import StaffReview from "@/features/membership/StaffReview";
export const metadata: Metadata = {
  title: "Staff review demo",
  robots: { index: false, follow: false },
};
export default function Page() {
  return (
    <CommercialPage
      title="Staff review"
      intro="Rehearse operational decisions with records created in this browser."
      page="/admin/"
    >
      <StaffReview />
    </CommercialPage>
  );
}
