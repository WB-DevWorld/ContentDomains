import type { Metadata } from "next";
import ConnectedLibrary from "@/features/connected/Library";
export const metadata: Metadata = { title: "Your library", robots: { index: false, follow: false } };
export default function LibraryPage() {
  return <ConnectedLibrary />;
}
