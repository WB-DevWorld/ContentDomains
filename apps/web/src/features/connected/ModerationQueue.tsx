"use client";
import Link from "next/link";
import { postPath } from "./mode";
import { ModerationPanel } from "./Moderation";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { Loading, Problem } from "./Shell";

// Staff list of flagged, hidden and back-in-draft content (M-020), where hidden
// items can be restored or deleted because they no longer open publicly.
type Item = { kind: "post" | "offering"; id: string; title: string; status: string; flagged: boolean; owner: string; updatedAt: string };

export default function ModerationQueue() {
  return <AccountRequired><QueueContent /></AccountRequired>;
}

function QueueContent() {
  const { session } = useSession();
  const staff = session?.capabilities.editorialReview === true;
  const queue = useResource<{ items: Item[] }>(staff ? "/api/admin/moderation" : null, session?.user.id ?? "public");
  if (!staff) return <div className="ct-page"><div className="ct-empty"><h1>This page isn’t available for your account.</h1><Link className="ct-button" href="/">Return to the feed</Link></div></div>;
  return <div className="ct-page ct-moderation-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Staff</span><h1>Moderation</h1><p>Flagged, hidden and back-in-draft posts, products and services. Every action needs a reason and is recorded.</p></div><button className="ct-button ct-button-soft" onClick={queue.reload} disabled={queue.loading}>Refresh</button></header>
    {queue.loading && !queue.data ? <Loading text="Opening moderation…" /> : queue.error ? <Problem message={queue.error} retry={queue.reload} /> : !queue.data?.items.length ? <p className="ct-muted">Nothing is flagged, hidden or back in draft.</p> :
      <ul className="ct-moderation-list">{queue.data.items.map(item => <li key={item.kind + item.id} className="ct-form-section">
        <strong>{item.kind === "post" && item.status === "published" ? <Link href={postPath(item.id)}>{item.title}</Link> : item.title}</strong>
        <p className="ct-field-note">{item.kind === "post" ? "Post" : "Product or service"} by {item.owner} · {item.status.replaceAll("_", " ")}{item.flagged ? " · flagged" : ""} · changed {new Date(item.updatedAt).toLocaleString()}</p>
        <ModerationPanel kind={item.kind} id={item.id} />
      </li>)}</ul>}
  </div>;
}
