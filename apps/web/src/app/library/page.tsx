import type { Metadata } from "next";
import Link from "next/link";
import LocalLibrary from "@/features/studio/LocalLibrary";
import ConnectedLibrary from "@/features/connected/Library";
import { isPreview } from "@/features/connected/mode";

export const metadata: Metadata = { title: "Your library", robots: { index: false, follow: false } };

export default function LibraryPage() {
  if (!isPreview) return <ConnectedLibrary />;
  return (
    <div className="mn-surface">
      <header>
        <h1>Your library</h1>
        <p>
          Keep photos, videos and voice recordings for reuse in your posts. Each
          preview account has its own library on this device.
        </p>
      </header>
      <LocalLibrary />
      <Link className="mn-post-link" href="/studio/">
        Create a post
      </Link>
    </div>
  );
}
