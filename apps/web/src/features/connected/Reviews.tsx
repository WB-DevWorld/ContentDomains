"use client";
import { useState, type FormEvent } from "react";
import { api, errorText } from "./api";
import type { Offering } from "./contracts";
import { ModerationPanel } from "./StaffModeration";
import { useResource } from "./resource";
import { useSession } from "./session";
import { Problem } from "./Shell";
import { useFocusReturn } from "./focus-return";
import { afterText, type Lasted } from "./booking-words";
import { publicDay } from "./public-day";

// Reviews of products and services (M-025). Only people who booked (M-201) or enquired (or,
// once the shop has checkout, bought) may review. Each review says how the reviewer dealt with
// the seller. Sellers reply once, publicly; only Matlao staff can remove a review, and
// archiving an offering keeps its reviews on the seller's profile.
export type Review = {
  id: string; offeringId: string; offeringName: string; offeringListed: boolean;
  reviewer: { id: string; displayName: string }; basis: string; basisLabel: string;
  rating: number; body: string; createdAt: string; editedAt: string | null;
  sellerReply?: { body: string; createdAt: string };
  /** M-201: how the result held up, said some days after the visit. */ lasted?: Lasted;
};
/** "Lasted well, said after 2 weeks". */
export const lastedText = (lasted: Lasted) => `${lasted.label}, said after ${afterText(lasted.days)}`;
export type ReviewTotals = { count: number; average: number | null };

export function Stars({ rating }: { rating: number }) {
  return <span className="ct-stars" aria-label={`${rating} out of 5 stars`}>{"★".repeat(Math.round(rating))}{"☆".repeat(5 - Math.round(rating))}</span>;
}

export function ReviewSummary({ summary }: { summary: ReviewTotals }) {
  if (!summary.count) return <span className="ct-field-note">No reviews yet</span>;
  return <span className="ct-review-summary"><Stars rating={summary.average ?? 0} /> {summary.average} · {summary.count} review{summary.count === 1 ? "" : "s"}</span>;
}

/**
 * The reviews of one offering. `summary` is what the offering already says about them; with `preview`
 * the newest one is there without a press (M-220). Without any, only members see the way to the form.
 */
export function OfferingReviews({ offeringId, sellerId, summary, preview = false }: { offeringId: string; sellerId: string; summary?: { count: number; average: number }; preview?: boolean }) {
  const { session } = useSession();
  const [open, setOpen] = useState(false);
  const show = preview && Boolean(summary?.count);
  const reviews = useResource<{ summary: ReviewTotals; items: Review[]; mayReview: boolean; reviewBasis?: "visit" | "enquiry" | null }>(open || show ? `/api/offerings/${encodeURIComponent(offeringId)}/reviews` : null, session?.account.id ?? "guest");
  const mine = reviews.data?.items.find(item => item.reviewer.id === session?.account.id);
  const first = show && !open ? reviews.data?.items[0] : undefined;
  const count = summary?.count ?? 0;
  if (!count && !session && !open) return null;
  return <section className="ct-reviews" aria-label="Reviews">
    {first && <figure className="ct-review-quote"><blockquote className="ct-preserve-text">{first.body}</blockquote><figcaption>{first.reviewer.displayName} <span className="ct-review-basis">{first.basisLabel}</span></figcaption></figure>}
    <button type="button" className="ct-text-button" onClick={() => setOpen(value => !value)} aria-expanded={open}>{open ? "Hide reviews" : count > 1 ? `Read all ${count} reviews` : count ? "Read the review" : "Reviews"}</button>
    {open && (reviews.error ? <Problem message={reviews.error} retry={reviews.reload} /> : reviews.data && <>
      <p><ReviewSummary summary={reviews.data.summary} /></p>
      {reviews.data.mayReview && <ReviewForm offeringId={offeringId} existing={mine} booked={reviews.data.reviewBasis === "visit"} onSaved={reviews.reload} />}
      <ReviewList items={reviews.data.items} sellerId={sellerId} onChanged={reviews.reload} />
    </>)}
  </section>;
}

export function ReviewList({ items, sellerId, onChanged, showOffering = false }: { items: Review[]; sellerId: string; onChanged: () => void; showOffering?: boolean }) {
  const { session } = useSession();
  if (!items.length) return null;
  return <ul className="ct-review-list">{items.map(review => <li key={review.id} className="ct-review">
    <p><Stars rating={review.rating} /> <strong>{review.reviewer.displayName}</strong> <span className="ct-review-basis">{review.basisLabel}</span></p>
    {showOffering && <p className="ct-field-note">{review.offeringName}{review.offeringListed ? "" : " · no longer listed"}</p>}
    <p className="ct-preserve-text">{review.body}</p>
    {review.lasted && <p className="ct-field-note"><strong>{lastedText(review.lasted)}</strong></p>}
    <p className="ct-field-note">{publicDay(review.createdAt)}{review.editedAt ? " · edited" : ""}</p>
    {review.sellerReply && <blockquote className="ct-review-reply"><strong>Seller’s reply</strong><p className="ct-preserve-text">{review.sellerReply.body}</p></blockquote>}
    {session?.account.id === sellerId && <ReplyForm review={review} onSaved={onChanged} />}
    <ModerationPanel kind="review" id={review.id} onChanged={onChanged} />
  </li>)}</ul>;
}

function ReviewForm({ offeringId, existing, booked, onSaved }: { offeringId: string; existing?: Review; booked: boolean; onSaved: () => void }) {
  const { session } = useSession();
  const [rating, setRating] = useState(existing?.rating ?? 0);
  const [body, setBody] = useState(existing?.body ?? "");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!session || busy || !rating || !body.trim()) return;
    setBusy(true); setIssue("");
    try { await api(`/api/offerings/${encodeURIComponent(offeringId)}/reviews`, { method: "POST", csrfToken: session.csrfToken, body: { rating, body: body.trim() } }); onSaved(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <form className="ct-review-form" onSubmit={event => void save(event)}>
    <fieldset className="ct-rating-input"><legend>{existing ? "Update your review" : "Write a review"}</legend>
      {[1, 2, 3, 4, 5].map(value => <label key={value}><input type="radio" name={"rating-" + offeringId} value={value} checked={rating === value} onChange={() => setRating(value)} />{value}★</label>)}
    </fieldset>
    <label className="ct-field">Your review<textarea rows={3} maxLength={3000} value={body} onChange={event => setBody(event.target.value)} required disabled={busy} /></label>
    <p className="ct-field-note">Your name and review are public. It will say {booked ? "you booked through Matlao" : "you enquired with the seller"}.</p>
    {issue && <Problem message={issue} />}
    <button className="ct-button" type="submit" disabled={busy || !rating || !body.trim()}>{busy ? "Saving…" : existing ? "Update review" : "Post review"}</button>
  </form>;
}

function ReplyForm({ review, onSaved }: { review: Review; onSaved: () => void }) {
  const { session } = useSession();
  const [open, setOpen] = useState(false);
  const { trigger, close } = useFocusReturn(setOpen);
  const [body, setBody] = useState(review.sellerReply?.body ?? "");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  if (!open) return <button ref={trigger} type="button" className="ct-text-button" onClick={() => setOpen(true)}>{review.sellerReply ? "Edit your reply" : "Reply publicly"}</button>;
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!session || busy || !body.trim()) return;
    setBusy(true); setIssue("");
    try { await api(`/api/reviews/${encodeURIComponent(review.id)}/reply`, { method: "POST", csrfToken: session.csrfToken, body: { body: body.trim() } }); setOpen(false); onSaved(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <form onSubmit={event => void save(event)}>
    <label className="ct-field">Your public reply<textarea rows={2} maxLength={2000} value={body} onChange={event => setBody(event.target.value)} required disabled={busy} /></label>
    <p className="ct-field-note">You can reply once. You cannot remove a review; if it breaks the rules, report it to Matlao.</p>
    {issue && <Problem message={issue} />}
    <div className="ct-actions"><button className="ct-button" type="submit" disabled={busy || !body.trim()}>{busy ? "Saving…" : "Post reply"}</button><button className="ct-button ct-button-soft" type="button" onClick={close} disabled={busy}>Cancel</button></div>
  </form>;
}

/** Sellers archive instead of deleting, so reviews stay on their profile. */
export function ArchiveControl({ offering, onChanged }: { offering: Offering; onChanged: () => void }) {
  const { session } = useSession();
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  if (!["active", "archived"].includes(offering.status)) return null;
  const archive = offering.status === "active";
  async function run() {
    if (!session || busy) return;
    setBusy(true); setIssue("");
    try { await api(`/api/offerings/${encodeURIComponent(offering.id)}/${archive ? "archive" : "unarchive"}`, { method: "POST", csrfToken: session.csrfToken }); onChanged(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <p className="ct-field-note">{archive ? "Archiving removes this from posts and listings. Its reviews stay on your profile." : "Archived. Its reviews stay on your profile."} <button type="button" className="ct-text-button" onClick={() => void run()} disabled={busy}>{busy ? "Saving…" : archive ? "Archive" : "List again"}</button>{issue && <small className="ct-error-text" role="alert"> {issue}</small>}</p>;
}

export type SellerReviewList = { summary: ReviewTotals; items: Review[] };

/** All reviews a seller received, including for archived products and services. The profile reads them with its other parts (M-202). */
export function SellerReviews({ sellerId, reviews }: { sellerId: string; reviews: { data: SellerReviewList | null; reload: () => void } }) {
  if (!reviews.data?.summary.count) return null;
  return <section id="reviews" className="ct-reviews ct-seller-reviews"><h2>Reviews of products and services</h2>
    <p><ReviewSummary summary={reviews.data.summary} /></p>
    <ReviewList items={reviews.data.items} sellerId={sellerId} onChanged={reviews.reload} showOffering />
  </section>;
}
