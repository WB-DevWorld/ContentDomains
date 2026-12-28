"use client";
import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import PlanReviewDialog, { type LoadedReview, type ReviewResult } from "./PlanReview";
import { planDate as date, type Agreed, type Reviewed } from "./plan-review";
import { useResource } from "./resource";
import { useSession } from "./session";
import { viewerScope } from "./social-scope";

// Business pilot offer (M-135): a free month of Pro for the first businesses. Shown on
// Membership only to a business that can still claim it, or that has claimed it.
type Pilot = {
  offer: { enabled: boolean; plan: string; months: number; cap: number; left: number; endsOn: string | null };
  claimed: null | { plan: string; months: number; grantedThrough: string; claimedAt: string };
  canClaim: boolean; reason: string | null;
} & Partial<Reviewed>;

/** The pilot read. Membership starts it with its own reads so it adds no second round (EA-041). */
export function usePilotOffer() {
  const { session } = useSession();
  return useResource<Pilot>(session ? "/api/billing/pilot" : null, viewerScope(session));
}

export default function PilotOffer({ pilot, onClaimed }: { pilot: ReturnType<typeof usePilotOffer>; onClaimed: () => void }) {
  const { session, refresh } = useSession();
  const [reviewing, setReviewing] = useState<LoadedReview | null>(null);
  const [asked, setAsked] = useState(false);
  const received = useRef(0);
  const data = pilot.data;
  useEffect(() => { received.current = Date.now(); }, [data]);
  if (!data || (!data.canClaim && !data.claimed)) return null;
  const { offer } = data;
  const free = offer.months === 1 ? "one free month" : `${offer.months} free months`;
  // The free month changes the plan too, so it is confirmed like every other change (M-190).
  async function claim(agreed: Agreed): Promise<ReviewResult> {
    // Also when the answer is lost: the month may have started, so the page is read again on closing.
    setAsked(true);
    const claimed = await api<{ message: string }>("/api/billing/pilot/claim", { method: "POST", csrfToken: session!.csrfToken, body: { agreed } });
    return { kind: "done", message: claimed.message };
  }
  async function look(): Promise<Reviewed | { message: string }> {
    const { review, effects, agreed, reason } = await api<Pilot>("/api/billing/pilot");
    return review && effects && agreed ? { review, effects, agreed } : { message: reason ?? "Your free month has already started." };
  }
  // The page follows once the member has read the answer, so the answer is not taken away with the offer.
  function close() {
    setReviewing(null);
    if (asked) { pilot.reload(); onClaimed(); refresh(); }
  }
  if (data.claimed) return <section className="mb-card di-pilot" aria-labelledby="di-pilot">
    <h2 id="di-pilot">Business pilot</h2>
    <p>You joined the Matlao business pilot on {date(data.claimed.claimedAt)}. {data.claimed.plan} is free through <strong>{date(data.claimed.grantedThrough)}</strong>. To keep it after that, renew below; nothing is charged unless you choose to pay.</p>
  </section>;
  return <section className="mb-card di-pilot" aria-labelledby="di-pilot">
    <span className="di-badge">Pilot offer</span>
    <h2 id="di-pilot">{free.charAt(0).toUpperCase() + free.slice(1)} of {offer.plan} for your business</h2>
    <p>Matlao is welcoming its first {offer.cap.toLocaleString()} businesses with {free} of {offer.plan}: more services, and insights on who views your work and enquires. No card needed, and nothing renews by itself.</p>
    <p className="mb-fine">{offer.left.toLocaleString()} of {offer.cap.toLocaleString()} places left{offer.endsOn ? `, until ${date(`${offer.endsOn}T12:00:00Z`)}` : ""}.</p>
    {data.review && data.effects && data.agreed && <button type="button" className="ct-button" aria-haspopup="dialog" onClick={() => setReviewing({ review: data.review!, effects: data.effects!, agreed: data.agreed!, at: received.current })}>Start {free} of {offer.plan}</button>}
    {reviewing && <PlanReviewDialog initial={reviewing} load={look} send={claim} onClose={close} />}
  </section>;
}
