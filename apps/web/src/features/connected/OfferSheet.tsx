"use client";
import type { BookingPage } from "./bookings-shared";
import type { AttachedOffering, Attachment, Offering, Post } from "./contracts";
import { postPath } from "./mode";
import { OfferStory } from "./Offerings";
import { Problem } from "./Shell";

/** What the sheet says under its cover (M-220). It loads when the first sheet opens; the post page has it already. */
export function OfferSheetBody({ post, summary, offering, gone, issue, retry, linkKey, attachment, booking, asking, inFeed, onTakenOff }: {
  post: Post; summary: AttachedOffering; offering?: Offering; gone: boolean; issue: string; retry: () => void; linkKey?: string; attachment?: Attachment; booking: BookingPage | null; asking: boolean; inFeed: boolean; onTakenOff: () => void;
}) {
  if (gone) return <p className="ct-info" role="status">{summary.owner.displayName} no longer offers this here.</p>;
  if (!offering) return issue ? <Problem message={issue} retry={retry} /> : <p className="ct-field-note" role="status">Opening…</p>;
  const own = attachment?.kind === "own";
  return <OfferStory offering={offering} postId={post.id} attachment={attachment} author={post.author} linkKey={linkKey} returnTo={postPath(post.id, linkKey) + (summary.kind === "service" && own ? "#ask" : "#services")}
    booking={booking} bookable={summary.bookable} asking={asking} postHref={inFeed ? postPath(post.id, linkKey) : undefined} onTakenOff={onTakenOff} inSheet />;
}
