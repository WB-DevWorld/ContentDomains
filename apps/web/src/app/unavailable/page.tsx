import { notFound } from "next/navigation";
// Drawn for each visit: a ready-made page would tell shared caches to keep it (M-218, see proxy.ts).
export const metadata = { title: "Page not available" };
export const dynamic = "force-dynamic";
export default function Unavailable() { notFound(); }
