"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api, errorText } from "./api";
import { visitIsOver, type Lasted } from "./booking-words";
import { useResource } from "./resource";
import { lastedText, Stars } from "./Reviews";
import { AccountRequired, useSession } from "./session";
import { viewerScope } from "./social-scope";
import { Loading, Problem } from "./Shell";
import "./v10-promote.css";
import "./bookings.css";

// /bookings/review/?id= (M-201): the client's review of a visit. Matlao's two questions, soon after
// the visit and again after two weeks, both open this page. One read; saving answers with the same view.
type View = {
  booking: { id: string; service: string; sellerId: string; sellerName: string; startsAt: string; endsAt: string; confirmedOnly: boolean };
  state: "open" | "early" | "closed" | "unavailable" | "moderated";
  review: { rating: number; body: string; lasted?: Lasted; sellerReply?: { body: string } } | null;
  lasted: { open: boolean; from: string | null; choices: { value: string; label: string }[] };
};
const RATINGS = ["Poor", "Fair", "Good", "Very good", "Excellent"];
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "long" });

/** On a client's booking card, once the visit is over. */
export function ReviewVisitLink({ booking }: { booking: Parameters<typeof visitIsOver>[0] & { id: string } }) {
  if (!visitIsOver(booking, Date.now())) return null;
  return <Link className="ct-text-link bk-review-link" href={"/bookings/review/?id=" + encodeURIComponent(booking.id)}>Review this visit</Link>;
}

export default function VisitReview() {
  const id = useSearchParams().get("id") ?? "";
  // A sign-in that ends while someone is writing keeps their words.
  return <AccountRequired preserveOnExpiry><VisitReviewContent key={id} id={id} /></AccountRequired>;
}

function VisitReviewContent({ id }: { id: string }) {
  const { session } = useSession();
  const found = useResource<View>(session && id ? `/api/bookings/${encodeURIComponent(id)}/review` : null, viewerScope(session));
  const [saved, setSaved] = useState<View | null>(null);
  const [changing, setChanging] = useState(false);
  const view = saved ?? found.data;
  if (!id) return <Page><p>Open your bookings and choose the visit you want to review.</p><Back /></Page>;
  if (found.error && !view) return <Page><Problem message={found.error} retry={found.reload} /><Back /></Page>;
  if (!view) return <div className="ct-page"><Loading text="Opening your visit…" /></div>;
  const { booking } = view;
  const about = <p>{booking.service} with {booking.sellerName}, {day(booking.startsAt)}</p>;
  if (view.state !== "open") return <Page about={about}><section className="mb-card bk-form"><p>{
    view.state === "early" ? "You can review this visit once it is over."
      : view.state === "closed" ? "This visit didn’t take place, or was reported, so it can’t be reviewed."
        : view.state === "moderated" ? "Matlao took your review of this service down, so it can’t be changed."
          : "This service can’t be reviewed any more."}</p>
    {view.state === "moderated" && <p><Link className="ct-text-link" href="/help/contact/">Ask Matlao about it</Link></p>}</section><Back /></Page>;
  if (saved && !changing) return <Page about={about}><Done view={saved} onChange={() => setChanging(true)} /><Back /></Page>;
  return <Page about={about}><ReviewForm view={view} changing={changing} onSaved={next => { setSaved(next); setChanging(false); }} /><Back /></Page>;
}

function Page({ about, children }: { about?: React.ReactNode; children: React.ReactNode }) {
  return <div className="ct-page mb-page bk-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Bookings</span><h1>Review your visit</h1>{about}</div></header>
    {children}
  </div>;
}
const Back = () => <p><Link className="ct-text-link" href="/bookings/">Back to your bookings</Link></p>;

function Done({ view, onChange }: { view: View; onChange(): void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  const { review, lasted, booking } = view;
  return <section className="mb-card bk-form" aria-labelledby="bk-review-done">
    <h2 id="bk-review-done" ref={heading} tabIndex={-1}>Your review is posted</h2>
    {review && <div><p><Stars rating={review.rating} /></p><p className="ct-preserve-text">{review.body}</p>{review.lasted && <p><strong>{lastedText(review.lasted)}</strong></p>}</div>}
    {!lasted.open && lasted.from && !review?.lasted && <p className="ct-muted">From {day(lasted.from)} you can add how well it lasted. That helps others most.</p>}
    <div className="mb-actions"><Link className="ct-button" href={"/profile/?id=" + encodeURIComponent(booking.sellerId)}>See {booking.sellerName}’s profile</Link>
      <button type="button" className="ct-button ct-button-soft" onClick={onChange}>Change it</button></div>
  </section>;
}

function ReviewForm({ view, changing, onSaved }: { view: View; changing: boolean; onSaved(view: View): void }) {
  const { session } = useSession();
  const { booking, review, lasted } = view;
  const [rating, setRating] = useState(review?.rating ?? 0);
  const [body, setBody] = useState(review?.body ?? "");
  const [held, setHeld] = useState(review?.lasted?.value ?? "");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const form = useRef<HTMLFormElement>(null);
  // "Change it" is gone once pressed, so the keyboard goes on from the rating given.
  useEffect(() => { if (changing) form.current?.querySelector<HTMLInputElement>('input[name="bk-rating"]:checked')?.focus(); }, [changing]);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!session || busy) return;
    if (!rating) { setIssue("Choose a rating first."); return; }
    if (!body.trim()) { setIssue("Say a few words about the visit."); return; }
    setBusy(true); setIssue("");
    try {
      onSaved(await api<View>(`/api/bookings/${encodeURIComponent(booking.id)}/review`, { method: "PUT", csrfToken: session.csrfToken,
        body: { rating, body: body.trim(), ...(lasted.open && held ? { lasted: held } : {}) } }));
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  // Two weeks later the new question comes first; what was written before is below, ready to change.
  const holding = lasted.open && <fieldset className="bk-modes" disabled={busy}><legend>How did it last?{review ? "" : " (if you can say)"}</legend>
    {lasted.choices.map(choice => <label key={choice.value} className={"bk-mode bk-rate" + (held === choice.value ? " is-active" : "")}>
      <input type="radio" name="bk-lasted" value={choice.value} checked={held === choice.value} onChange={() => setHeld(choice.value)} /><span>{choice.label}</span></label>)}
  </fieldset>;
  return <form ref={form} className="mb-card bk-form" onSubmit={event => void save(event)}>
    {review && holding}
    <fieldset className="bk-modes" disabled={busy}><legend>Your rating</legend>
      {RATINGS.map((word, at) => <label key={word} className={"bk-mode bk-rate" + (rating === at + 1 ? " is-active" : "")}>
        <input type="radio" name="bk-rating" value={at + 1} checked={rating === at + 1} onChange={() => setRating(at + 1)} /><span>{at + 1} · {word}</span></label>)}
    </fieldset>
    <label className="ct-field">What should others know?<textarea rows={4} maxLength={3000} value={body} disabled={busy} onChange={event => setBody(event.target.value)} /></label>
    {!review && holding}
    <p className="ct-muted">Your name and review are public on {booking.sellerName}’s profile. It will say you booked through Matlao.</p>
    {booking.confirmedOnly && !review && <p className="ct-muted">The seller didn’t show? <Link className="ct-text-link" href="/bookings/">Report it in your bookings</Link> instead.</p>}
    {issue && <Problem message={issue} />}
    <div className="mb-actions"><button className="ct-button" type="submit" disabled={busy}>{busy ? "Saving…" : review ? "Save changes" : "Post review"}</button></div>
  </form>;
}
