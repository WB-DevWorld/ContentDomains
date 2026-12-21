"use client";
import Link from "next/link";
import { useResource } from "./resource";
import { adsEvent, useViewabilityBeacon } from "./promotion-beacon";
import { postPath, profilePath } from "./mode";
import "./ads.css";

// Matlao Ads on pages (M-132). Paid items look like the organic items around them, with one
// plain "Sponsored" label. Tapping the label explains who paid and the rules: sponsors sit
// beside lists and never change their order, and paid search results never take first place
// (Rankings integrity rules, owner 21 December 2026).

export const RANKINGS_RULES_PATH = "/help/rankings/";

/** The "Sponsored" label with its explanation panel. `by` is who paid, when known. */
export function SponsoredLabel({ by, byHref, search = false, word = "Sponsored" }: { by?: string | null; byHref?: string | null; search?: boolean; word?: string }) {
  return <details className="ad-label">
    <summary aria-label={word + ": what this means"}>{word}</summary>
    <div className="ad-panel" role="note">
      {by ? <p>Paid for by {byHref ? <Link href={byHref}>{by}</Link> : <strong>{by}</strong>}.</p> : <p>This is a paid placement.</p>}
      <p>Sponsors sit beside lists, never in them. No payment changes a ranking, its order or what it includes.</p>
      {search && <p>Paid results never take first place.</p>}
      <p><Link className="ct-text-link" href={RANKINGS_RULES_PATH}>How Rankings work</Link></p>
    </div>
  </details>;
}

/** The line under every Rankings list. */
export function RankingsRulesLine() {
  return <p className="ad-rules-line">Rankings can’t be bought. <Link className="ct-text-link" href={RANKINGS_RULES_PATH}>How Rankings work</Link></p>;
}

/**
 * Puts paid items among organic ones: the first in second place, then one after every
 * `every` organic items. Never first, so a paid result never takes position 1.
 */
export function interleave<O, S>(organic: O[], sponsored: S[], every: number): ({ kind: "organic"; item: O } | { kind: "sponsored"; item: S })[] {
  const out: ({ kind: "organic"; item: O } | { kind: "sponsored"; item: S })[] = [];
  let next = 0;
  organic.forEach((item, index) => {
    out.push({ kind: "organic", item });
    const placed = index + 1;
    if (next < sponsored.length && (placed === 1 || (placed - 1) % Math.max(1, every) === 0)) out.push({ kind: "sponsored", item: sponsored[next++] });
  });
  return out;
}

type Sponsor = { id: string; name: string; headline: string; linkPostId: string | null; payerAccountId: string; token: string; viewability: { percent: number; ms: number } };
type SpotAnswer = { spot: { key: string; label: string; page: string } | null; sponsors: Sponsor[]; rulesPath: string };

function SponsorName({ sponsor }: { sponsor: Sponsor }) {
  const ref = useViewabilityBeacon<HTMLSpanElement>(sponsor.token, sponsor.viewability, "ads");
  const href = sponsor.linkPostId ? postPath(sponsor.linkPostId) : profilePath(sponsor.payerAccountId);
  return <span ref={ref} className="ad-sponsor">
    <Link href={href} onClick={() => adsEvent("click", { token: sponsor.token })}><strong>{sponsor.name}</strong></Link>
    {sponsor.headline && <span className="ad-headline">{sponsor.headline}</span>}
  </span>;
}

/**
 * A "Presented by" band for the Rankings page, a hub or a category. One read, in parallel
 * with the page's own (it never waits on them). Shows nothing when no sponsor runs.
 */
export function SponsorBand({ page, scope = "", tab = "", area = "" }: { page: "rankings" | "hub" | "category"; scope?: string; tab?: string; area?: string }) {
  const params = new URLSearchParams({ page });
  if (scope) params.set("scope", scope);
  if (tab) params.set("tab", tab);
  if (area) params.set("area", area);
  const answer = useResource<SpotAnswer>("/api/ads/spot?" + params.toString(), "public");
  const sponsors = answer.data?.sponsors ?? [];
  if (!sponsors.length) return null;
  return <aside className="ad-band" aria-label="Sponsors of this page">
    <span className="ad-band-word">Presented by</span>
    <span className="ad-band-names">{sponsors.map((sponsor, index) => <span key={sponsor.id}>{index > 0 && <span aria-hidden="true" className="ad-sep">·</span>}<SponsorName sponsor={sponsor} /></span>)}</span>
    <SponsoredLabel by={sponsors.map(s => s.name).join(", ")} />
  </aside>;
}
