"use client";
import { useState } from "react";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { useSession } from "./session";
import { viewerScope } from "./social-scope";

// Business pilot offer (M-135): a free month of Pro for the first businesses. Shown on
// Membership only to a business that can still claim it, or that has claimed it.
type Pilot = {
  offer: { enabled: boolean; plan: string; months: number; cap: number; left: number; endsOn: string | null };
  claimed: null | { plan: string; months: number; grantedThrough: string; claimedAt: string };
  canClaim: boolean; reason: string | null;
};
const date = (value: string) => new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

/** The pilot read. Membership starts it with its own reads so it adds no second round (EA-041). */
export function usePilotOffer() {
  const { session } = useSession();
  return useResource<Pilot>(session ? "/api/billing/pilot" : null, viewerScope(session));
}

export default function PilotOffer({ pilot, onClaimed }: { pilot: ReturnType<typeof usePilotOffer>; onClaimed: () => void }) {
  const { session, refresh } = useSession();
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const data = pilot.data;
  if (!data || (!data.canClaim && !data.claimed)) return null;
  const { offer } = data;
  const free = offer.months === 1 ? "one free month" : `${offer.months} free months`;
  async function claim() {
    if (!session || busy) return;
    setBusy(true); setIssue("");
    try { await api("/api/billing/pilot/claim", { method: "POST", csrfToken: session.csrfToken }); pilot.reload(); onClaimed(); refresh(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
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
    <button type="button" className="ct-button" disabled={busy} onClick={() => void claim()}>{busy ? "Working…" : `Start ${free} of ${offer.plan}`}</button>
    {issue && <p className="ct-error-text" role="alert">{issue}</p>}
  </section>;
}
