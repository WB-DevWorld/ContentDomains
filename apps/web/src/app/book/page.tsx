import { Suspense } from "react";
import Book from "@/features/connected/Book";
export const metadata = { title: "Book", robots: { index: false, follow: false } };
// M-133: /book/?offering=<id>, or a seller's own link /book/?seller=<id>&key=<key>.
export default function BookPage() {
  return <Suspense fallback={<p>Opening booking…</p>}><Book /></Suspense>;
}
