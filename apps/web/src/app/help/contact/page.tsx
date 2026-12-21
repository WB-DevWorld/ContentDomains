import type { Metadata } from "next";
import ContactMatlao from "@/features/connected/ContactMatlao";
export const metadata: Metadata = { title: "Contact Matlao", description: "Tell Matlao what happened and get an answer, with a reference to follow it." };
export default function Page() {
  return <ContactMatlao />;
}
