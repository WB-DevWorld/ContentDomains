import Link from "next/link";
import type { Metadata } from "next";
export const metadata: Metadata = { title: "Page not available" };
export default function NotFound() {
  return <div className="ct-empty"><h1>This page isn’t available.</h1><p>Return to the feed to discover what’s new.</p><div className="ct-actions"><Link className="ct-button" href="/">Open the feed</Link><Link className="ct-button ct-button-soft" href="/help/">Get help</Link></div></div>;
}
