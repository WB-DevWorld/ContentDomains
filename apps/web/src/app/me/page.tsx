import type { Metadata } from "next";
import LocalProfile from "./LocalProfile";
import ConnectedAccount from "@/features/connected/Account";
import { isPreview } from "@/features/connected/mode";
export const metadata: Metadata = { title: "Your profile", robots: { index: false, follow: false } };
export default function ProfilePage() {
  return isPreview ? <LocalProfile /> : <ConnectedAccount />;
}
