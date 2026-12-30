"use client";
import type { BookingPage } from "./bookings-shared";
import type { Offering, OfferingSummary, Post } from "./contracts";
import { postPath } from "./mode";
import { OfferStory } from "./Offerings";
import { Problem } from "./Shell";

/** What the sheet says under its cover (M-220). It loads when the first sheet opens; the post page has it already. */
export function OfferSheetBody({ post, summary, offering, gone, issue, retry, linkKey, attachmentId, booking }: {
  post: Post; summary: OfferingSummary; offering?: Offering; gone: boolean; issue: string; retry: () => void; linkKey?: string; attachmentId?: string; booking: BookingPage | null;
}) {
  if (gone) return <p className="ct-info" role="status">{summary.owner.displayName} no longer offers this here.</p>;
  if (!offering) return issue ? <Problem message={issue} retry={retry} /> : <p className="ct-field-note" role="status">Opening…</p>;
  return <OfferStory offering={offering} postId={post.id} attachmentId={attachmentId} linkKey={linkKey} returnTo={postPath(post.id, linkKey) + (summary.kind === "service" && !attachmentId ? "#ask" : "#services")} booking={booking} bookable={summary.bookable} inSheet />;
}
