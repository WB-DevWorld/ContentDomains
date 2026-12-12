import type { Metadata } from "next";
import LocalProfile from "./LocalProfile";
export const metadata: Metadata = { title: "Your profile" };
export default function ProfilePage() {
  return <LocalProfile />;
}
