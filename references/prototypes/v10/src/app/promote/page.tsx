import type { Metadata } from "next";
import { CommercialPage } from "@/features/membership/Common";
import Promotion from "@/features/membership/Promotion";
export const metadata: Metadata = { title: "Promote a post" };
export default function Page() {
  return (
    <CommercialPage
      title="Promote a post"
      intro="Show a post to people exploring a subject or place."
      page="/promote/"
    >
      <Promotion />
    </CommercialPage>
  );
}
