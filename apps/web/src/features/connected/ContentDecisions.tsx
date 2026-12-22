"use client";
import Link from "next/link";
import { postPath, profilePath } from "./mode";
import { DecideAppeal, ReviewRequestForm } from "./ReportAppeals";
import { useResource } from "./resource";
import { useSession } from "./session";
import { Loading, Problem } from "./Shell";

// What staff did to a member's own content, and the member's one request for another look (M-146).
type Review = { status: "pending" | "kept" | "changed"; reason: string; note: string | null };
type Decision = { id: string; kind: string; noun: string; label: string; action: "hide" | "return_to_draft" | "delete"; reason: string; note: string; decidedAt: string; stands: boolean; postId: string | null; canAsk: boolean; review?: Review };
const DONE: Record<Decision["action"], string> = { hide: "Hidden", return_to_draft: "Moved back to draft", delete: "Removed" };
const OUTCOME: Record<Review["status"], string> = { pending: "We’re looking at this again. The answer comes here and in your updates.", kept: "We looked again and kept the decision.", changed: "We looked again and changed the decision." };
const day = (value: string) => new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Activity › Reports. Shown only when there is a decision, so most members never see it. */
export default function ContentDecisions() {
  const { session } = useSession();
  const list = useResource<{ items: Decision[] }>(session ? "/api/me/content-decisions" : null, session?.account.id ?? "guest");
  const items = list.data?.items ?? [];
  if (!session || (!items.length && !list.error)) return null;
  return <section className="ct-receipts ct-decisions" id="decisions" aria-labelledby="decisions-heading">
    <div className="ct-section-heading"><h2 id="decisions-heading">Decisions about your content</h2><button className="ct-text-button" type="button" disabled={list.loading} onClick={list.reload}>Refresh</button></div>
    {list.error ? <Problem message={list.error} retry={list.reload} /> : items.map(item => <article className="ct-receipt" key={item.id}>
      <small>{upper(item.noun)} · <span className="ct-receipt-state">{item.stands ? DONE[item.action] : "Changed since"}</span> · {day(item.decidedAt)}</small>
      <h3>{item.label || "Your " + item.noun}</h3>
      <p>{DONE[item.action]} for: {item.reason}</p>
      {item.note && <p className="ct-preserve-text">{item.note}</p>}
      {!item.stands && item.postId && <p><Link className="ct-text-link" href={postPath(item.postId)}>Open post ↗</Link></p>}
      {item.review ? <div className="ct-receipt-appeal"><p><strong>{OUTCOME[item.review.status]}</strong></p><p className="ct-field-note ct-preserve-text">Your request: {item.review.reason}</p>{item.review.note && <p className="ct-preserve-text">{item.review.note}</p>}</div>
        : item.canAsk && <ReviewRequestForm path={`/api/me/content-decisions/${encodeURIComponent(item.id)}/review`} onDone={list.reload} />}
    </article>)}
  </section>;
}

type StaffReview = { id: string; kind: string; targetId: string; noun: string; label: string; member: string; memberId: string; asked: string; askedAt: string; before: string; yours?: boolean; later?: boolean; stands: boolean;
  decision: { action: Decision["action"]; reason: string; note: string; staff: string; own: boolean; at: string } };

/** Moderation: members asking about decisions on their own content. */
export function StaffContentReviews() {
  const { session } = useSession();
  const list = useResource<{ items: StaffReview[] }>(session ? "/api/admin/content-reviews" : null, session?.user.id ?? "public");
  if (list.loading && !list.data) return <Loading text="Opening members’ requests…" />;
  if (list.error) return <Problem message={list.error} retry={list.reload} />;
  const items = list.data?.items ?? [];
  return <section className="ct-staff-appeals" aria-labelledby="content-reviews-heading">
    <div className="ct-section-heading"><h2 id="content-reviews-heading">Members asking about their own content</h2><button className="ct-text-button" type="button" onClick={list.reload} disabled={list.loading}>Refresh</button></div>
    {!items.length ? <p className="ct-muted">No one is asking about a decision.</p> : <ul className="ct-moderation-list">{items.map(item => <li key={item.id} className="ct-form-section">
      <strong>{item.member} asks about their {item.noun}</strong>
      {item.label && <p className="ct-preserve-text">“{item.label}”</p>}
      <p className="ct-field-note">{DONE[item.decision.action]} by {item.decision.staff} on {day(item.decision.at)} for: {item.decision.reason}. Before that it was {item.before.replaceAll("_", " ")}. Asked {day(item.askedAt)}.{" "}
        {item.kind === "post" ? <Link className="ct-text-link" href={"/review-queue/?post=" + encodeURIComponent(item.targetId)}>See the post</Link> : item.kind === "profile" && <Link className="ct-text-link" href={profilePath(item.memberId)}>Open the profile</Link>}</p>
      {item.decision.note && <p className="ct-preserve-text">Note at the time: {item.decision.note}</p>}
      <p className="ct-preserve-text">Request: {item.asked}</p>
      {item.decision.own && <p className="ct-info">You made this decision. Leave it for another staff member if you can.</p>}
      {!item.yours && item.later && <p className="ct-info">The member has asked, or can still ask, about a later decision on this. That one has to be decided first, unless you keep this decision.</p>}
      {!item.stands && !item.later && <p className="ct-info">This has changed since the decision, so nothing will be put back.</p>}
      {item.yours ? <p className="ct-info">This is about your own content, or an account you belong to, so another staff member has to decide it.</p> : <DecideAppeal path={`/api/admin/content-reviews/${encodeURIComponent(item.id)}/decide`} onDone={list.reload} changed={item.later ? null : item.stands && !(item.kind === "profile" && item.decision.action === "delete") ? "Put it back" : "Change the decision"} kept="Keep the decision" />}
    </li>)}</ul>}
  </section>;
}
