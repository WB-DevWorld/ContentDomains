"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { PublicPerson, PublicProfile } from "./contracts";
import { MorePosts, usePages } from "./post-pages";
import { useResource } from "./resource";
import { useSession } from "./session";
import { viewerScope } from "./social-scope";
import { Loading, Problem } from "./Shell";
import { CardSkeletons, PersonCard } from "./community-cards";
import type { Page } from "./contracts";
import { SponsoredLabel, interleave } from "./ads";
import { promotionEvent, useViewabilityBeacon } from "./promotion-beacon";
import { profilePath } from "./mode";

// M-132: a creator promoting their own post may appear in people lists as their ordinary
// card, labelled Sponsored: never first, and only on the first page of an unfiltered list.
type SponsoredPerson = { campaignId: string; token: string; viewability: { percent: number; ms: number }; postId: string; person: PublicPerson };
type PeoplePage = Page<PublicPerson> & { sponsored?: SponsoredPerson[]; sponsoredEvery?: number };

function SponsoredPersonCard({ slot }: { slot: SponsoredPerson }) {
  const ref = useViewabilityBeacon<HTMLDivElement>(slot.token, slot.viewability);
  return <div ref={ref} className="ad-native" onClickCapture={event => { if (event.target instanceof Element && event.target.closest("a")) promotionEvent("click", { token: slot.token }); }}>
    <PersonCard person={slot.person} label={<SponsoredLabel by={slot.person.displayName} byHref={profilePath(slot.person.id)} />} />
  </div>;
}

function PeopleGrid({ people, sponsored, every }: { people: PublicPerson[]; sponsored: SponsoredPerson[]; every: number }) {
  // A sponsored person is not repeated among the organic cards.
  const paid = new Set(sponsored.map(slot => slot.person.id));
  const tiles = interleave(people.filter(person => !paid.has(person.id)), sponsored, every);
  return <div className="cc-grid">{tiles.map(tile => tile.kind === "organic" ? <PersonCard key={tile.item.id} person={tile.item} /> : <SponsoredPersonCard key={"ad-" + tile.item.campaignId} slot={tile.item} />)}</div>;
}
import "./v10-social.css";
import "./v10-account.css";

const FREE_FOLLOW_TARGET = 20;

const STYLES = ["Braids", "Natural", "Cuts", "Locs", "Silk press", "Colour", "Wigs", "Hair care"] as const;
const KINDS = [["", "Everyone"], ["business", "Businesses and salons"], ["personal", "Individuals"]] as const;

/** The address of one filtered people list. Each filter is left out when empty. */
export function peoplePath(filters: { q?: string; style?: string; kind?: string; area?: string }) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
  const query = params.toString();
  return "/api/people" + (query ? "?" + query : "");
}

/**
 * /people/: the one page for finding people (owner, 21 Dec 2026, EA-017). It replaces
 * Community, People to follow and Find your people, which listed the same accounts three ways.
 * Search by name; filter by style, kind of account and area. Sponsored people appear only on
 * the unfiltered list (M-132). Filters last for this visit only (M-016).
 */
export function ConnectedPeople() {
  const { session } = useSession();
  const scope = viewerScope(session);
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");
  const [areaDraft, setAreaDraft] = useState("");
  const [area, setArea] = useState("");
  const [style, setStyle] = useState("");
  const [kind, setKind] = useState("");
  useEffect(() => { const timer = setTimeout(() => setQuery(draft.trim()), 300); return () => clearTimeout(timer); }, [draft]);
  useEffect(() => { const timer = setTimeout(() => setArea(areaDraft.trim()), 400); return () => clearTimeout(timer); }, [areaDraft]);
  const filtered = Boolean(query || area || style || kind);
  const people = usePages<PublicPerson, PeoplePage>(peoplePath({ q: query, style, kind, area }), scope);
  const own = useResource<PublicProfile>(session ? `/api/accounts/${encodeURIComponent(session.account.id)}/profile` : null, scope);
  // The "follow N more" count follows the follows made on this page.
  const reloadOwn = own.reload;
  useEffect(() => { window.addEventListener("matlao:follow", reloadOwn); return () => window.removeEventListener("matlao:follow", reloadOwn); }, [reloadOwn]);
  const choices = people.items.filter(person => person.id !== session?.account.id);
  const sponsored = filtered ? [] : (people.data?.sponsored ?? []).filter(slot => slot.person.id !== session?.account.id);
  const following = own.data?.followingCount ?? 0;
  const followers = own.data?.followerCount ?? 0;
  const clear = () => { setDraft(""); setQuery(""); setAreaDraft(""); setArea(""); setStyle(""); setKind(""); };
  return <div className="ct-page cc-page">
    <header className="ct-heading cc-head ct-type-editorial"><div><span className="ct-eyebrow">People</span><h1>Find your people</h1><p>Stylists, salons and hair lovers sharing their work on Matlao. Follow them for their new posts, or open a profile to see their collections.</p></div>
      <nav className="cc-head-actions" aria-label="More ways to browse"><Link className="cc-pill" href="/collections/">Collections</Link><Link className="cc-pill" href="/rankings/">Rankings</Link></nav></header>
    {session && own.data && <div className="cc-banner" role="status">
      <strong>{following} following · {followers} followers</strong>
      <p>{session.account.plan === "Free" && following < FREE_FOLLOW_TARGET
        ? `Follow ${FREE_FOLLOW_TARGET - following} more ${FREE_FOLLOW_TARGET - following === 1 ? "person" : "people"}, and new people can follow you. You can post now.`
        : "New people can follow you."}</p>
    </div>}
    <div className="cc-toolbar">
      <label className="cc-search"><span className="sf-sr">Search people by name</span><input type="search" placeholder="Search people by name" value={draft} onChange={event => setDraft(event.target.value)} /></label>
      <label className="cc-search cc-area"><span className="sf-sr">Area or town</span><input type="search" placeholder="Area or town" value={areaDraft} onChange={event => setAreaDraft(event.target.value)} autoComplete="address-level2" /></label>
      <div className="cc-chips" role="group" aria-label="Kind of account">
        {KINDS.map(([value, label]) => <button type="button" className="cc-pill" aria-pressed={kind === value} key={label} onClick={() => setKind(value)}>{label}</button>)}
      </div>
    </div>
    <div className="cc-toolbar"><div className="cc-chips" role="group" aria-label="Style">
      <button type="button" className="cc-pill" aria-pressed={!style} onClick={() => setStyle("")}>All styles</button>
      {STYLES.map(name => <button type="button" className="cc-pill" aria-pressed={style === name} key={name} onClick={() => setStyle(style === name ? "" : name)}>{name}</button>)}
    </div></div>
    {people.loading && !people.data ? <><Loading text="Finding people…" /><CardSkeletons /></> : people.error ? <Problem message={people.error} retry={people.reload} /> : choices.length || sponsored.length
      ? <><h2 className="cc-section-title">{filtered ? "People who match" : "People to follow"}</h2>
        <PeopleGrid people={choices} sponsored={sponsored} every={people.data?.sponsoredEvery ?? 6} />
        <div className="cc-more"><MorePosts nextCursor={people.nextCursor} more={people.more} busy={people.loading || people.moreBusy} error={people.moreError} count={people.items.length} label="Show more people" noun={["person", "people"]} /></div></>
      : <div className="cc-empty">{filtered
        ? <><strong>No one matches these choices yet.</strong>Try another name, style or area, <button type="button" className="ct-text-button" onClick={clear}>show everyone</button>, or browse <Link href="/collections/">collections</Link>.</>
        : <><strong>No one has published yet.</strong>People appear here once they publish a post.</>}</div>}
    {session && <Link className="cc-pill is-primary cc-done" href="/">Done, back to my feed</Link>}
  </div>;
}
