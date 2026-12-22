"use client";
import Link from "next/link";
import { useState } from "react";
import { api, errorText } from "./api";
import { postPath, profilePath } from "./mode";
import { ModerationPanel, type ModerationKind } from "./Moderation";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { Loading, Problem } from "./Shell";
import { StaffContentReviews } from "./ContentDecisions";
import { StaffAppeals } from "./ReportAppeals";

// Staff list of flagged, hidden and back-in-draft content (M-020), plus comments,
// profiles, reported comments and profiles (launch checklist 2.3) and reported private messages (M-023). Hidden items can be restored or
// deleted here because they no longer open publicly.
type Item = { kind: ModerationKind; id: string; title: string; status: string; flagged: boolean; owner: string; updatedAt: string; postId?: string; reports?: string[] };
const KIND_LABEL: Record<ModerationKind, string> = { post: "Post", offering: "Product or service", comment: "Comment", profile: "Profile", message: "Reported private message", review: "Product or service review", product_review: "Shop product review" };

export default function ModerationQueue() {
  return <AccountRequired><QueueContent /></AccountRequired>;
}

function QueueContent() {
  const { session } = useSession();
  const staff = session?.capabilities.editorialReview === true;
  const queue = useResource<{ items: Item[] }>(staff ? "/api/admin/moderation" : null, session?.user.id ?? "public");
  if (!staff) return <div className="ct-page"><div className="ct-empty"><h1>This page isn’t available for your account.</h1><Link className="ct-button" href="/">Return to the feed</Link></div></div>;
  return <div className="ct-page ct-moderation-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Staff</span><h1>Moderation</h1><p>Flagged, hidden and back-in-draft posts, products, services, comments and profiles, and comments, profiles and private messages someone reported. Every action needs a reason and is recorded.</p></div><button type="button" className="ct-button ct-button-soft" onClick={queue.reload} disabled={queue.loading}>Refresh</button></header>
    {queue.loading && !queue.data ? <Loading text="Opening moderation…" /> : queue.error ? <Problem message={queue.error} retry={queue.reload} /> : !queue.data?.items.length ? <p className="ct-muted">Nothing is flagged, hidden, back in draft or reported.</p> :
      <ul className="ct-moderation-list">{queue.data.items.map(item => <li key={item.kind + item.id} className="ct-form-section">
        <strong>{title(item)}</strong>
        <p className="ct-field-note">{KIND_LABEL[item.kind]} by {item.owner} · {item.status.replaceAll("_", " ")}{item.flagged ? " · flagged" : ""}{item.reports?.length ? ` · reported: ${item.reports.map(reason => reason.replaceAll("_", " ")).join(", ")}` : ""} · {new Date(item.updatedAt).toLocaleString()}</p>
        <ModerationPanel kind={item.kind} id={item.id} onChanged={queue.reload} />
        {!!item.reports?.length && (item.kind === "message" || item.kind === "comment" || item.kind === "profile") && <DismissReport kind={item.kind} id={item.id} onDone={queue.reload} />}
      </li>)}</ul>}
    <StaffContentReviews />
    <StaffAppeals />
  </div>;
}

function title(item: Item) {
  if (item.kind === "post" && item.status === "published") return <Link href={postPath(item.id)}>{item.title}</Link>;
  if (item.kind === "comment" && item.postId) return <Link href={postPath(item.postId)}>“{item.title}”</Link>;
  if (item.kind === "profile") return <Link href={profilePath(item.id)}>{item.title}</Link>;
  if (item.kind === "message" || item.kind === "review" || item.kind === "product_review") return <>“{item.title}”</>;
  return item.title;
}

function DismissReport({ kind, id, onDone }: { kind: "message" | "comment" | "profile"; id: string; onDone: () => void }) {
  const { session } = useSession();
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  async function dismiss() {
    if (!session || busy) return;
    setBusy(true); setIssue("");
    try { await api(`/api/admin/moderation/${kind}/${encodeURIComponent(id)}/dismiss`, { method: "POST", csrfToken: session.csrfToken, body: {} }); onDone(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <p><button className="ct-text-button" type="button" onClick={() => void dismiss()} disabled={busy}>{busy ? "Closing…" : "Close the report, no action needed"}</button>{issue && <small className="ct-error-text" role="alert"> {issue}</small>}</p>;
}
