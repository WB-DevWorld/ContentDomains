"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { api, errorText } from "./api";
import { ModerationPanel } from "./Moderation";
import { useResource } from "./resource";
import { Stars, ReviewSummary } from "./Reviews";
import { useSession } from "./session";
import { viewerScope } from "./social-scope";
import { Problem } from "./Shell";

// Reviews of a shop product (M-146), by people who received it from a Matlao order. The server decides who that is.
type Review = { id: string; reviewer: { id: string; displayName: string }; mine: boolean; rating: number; body: string; createdAt: string; editedAt: string | null };
type Answer = { summary: { count: number; average: number | null }; items: Review[]; mayReview: boolean };
const RATINGS = ["Poor", "Fair", "Good", "Very good", "Excellent"];
const day = (at: string) => new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

export default function ProductReviews({ productId }: { productId: string }) {
  const { session } = useSession();
  const path = "/api/shop/products/" + encodeURIComponent(productId);
  const list = useResource<Answer>(path + "/reviews", viewerScope(session));
  const [writing, setWriting] = useState(false);
  const [saved, setSaved] = useState(false);
  const data = list.data;
  const mine = data?.items.find(item => item.mine);
  return <section className="shp-reviews" id="reviews" aria-labelledby="shp-reviews-title">
    <div className="ms-heading"><h2 id="shp-reviews-title">Reviews</h2>{data && data.summary.count > 0 && <ReviewSummary summary={data.summary} />}</div>
    {list.error && !data ? <Problem message={list.error} retry={list.reload} /> : !data ? <p className="ms-fine">Loading reviews…</p> : <>
      {!data.items.length && !data.summary.count && <p>No reviews yet. People who received this product from the Matlao shop can review it.</p>}
      <p className="ms-fine" role="status">{saved && "Your review is saved."}</p>
      {data.mayReview && (writing
        ? <ReviewForm path={path + "/review"} mine={mine} onClose={() => setWriting(false)} onSaved={() => { setWriting(false); setSaved(true); list.reload(); }} />
        : <button type="button" className="ms-share" onClick={() => { setSaved(false); setWriting(true); }}>{mine ? "Change your review" : "Write a review"}</button>)}
      {data.items.length > 0 && <ul>{data.items.map(review => <li key={review.id}>
        <p><Stars rating={review.rating} /> <strong>{review.mine ? "You" : review.reviewer.displayName}</strong></p>
        <p className="shp-review-text">{review.body}</p>
        <small>Bought in the Matlao shop · {day(review.createdAt)}{review.editedAt ? " · edited" : ""}</small>
        <ModerationPanel kind="product_review" id={review.id} onChanged={list.reload} />
      </li>)}</ul>}
      {data.items.length > 0 && <p className="ms-fine">Something wrong with a review? <Link href="/help/contact/">Tell Matlao</Link></p>}
    </>}
  </section>;
}

function ReviewForm({ path, mine, onSaved, onClose }: { path: string; mine?: Review; onSaved: () => void; onClose: () => void }) {
  const { session } = useSession();
  const [rating, setRating] = useState(mine?.rating ?? 0);
  const [body, setBody] = useState(mine?.body ?? "");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!session || busy) return;
    if (!rating) { setIssue("Choose a rating first."); return; }
    if (!body.trim()) { setIssue("Say a few words about the product."); return; }
    setBusy(true); setIssue("");
    try { await api(path, { method: "PUT", csrfToken: session.csrfToken, body: { rating, body: body.trim() } }); onSaved(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <form className="shp-review-form" onSubmit={event => void save(event)}>
    <fieldset disabled={busy}><legend>Your rating</legend>
      <div className="ms-option-list">{RATINGS.map((word, at) => <label key={word} className="ms-option"><input type="radio" name="shp-rating" value={at + 1} checked={rating === at + 1} onChange={() => setRating(at + 1)} /><span>{at + 1} · {word}</span></label>)}</div>
    </fieldset>
    <label className="shp-review-words">What should others know?<textarea rows={4} maxLength={3000} value={body} disabled={busy} onChange={event => setBody(event.target.value)} /></label>
    <p className="ms-fine">Your name and review are public. It will say you bought this in the Matlao shop.</p>
    {issue && <Problem message={issue} />}
    <div className="ms-buy-row"><button type="submit" className="ms-primary" disabled={busy}>{busy ? "Saving…" : mine ? "Save changes" : "Post review"}</button><button type="button" disabled={busy} onClick={onClose}>Cancel</button></div>
  </form>;
}
