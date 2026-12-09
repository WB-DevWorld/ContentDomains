import type { Metadata } from "next";
import Listings from "@/features/listings/Listings";
export const metadata: Metadata = { title: "Products and services" };
export default function Page() {
  return <Listings />;
}
