import type { Metadata } from "next";
import { ConnectedShelf } from "@/features/connected/Destinations";
export const metadata: Metadata = { title: "Matlao Shop" };
export default function Page() {
  return <ConnectedShelf />;
}
