"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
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

/** v10 /makers/: "People to follow", with real accounts that have public posts. */
export function ConnectedMakers() {
  const { session } = useSession();
  const people = usePages<PublicPerson, PeoplePage>("/api/people", viewerScope(session));
  return <div className="ct-page cc-page ct-makers">
    <header className="ct-heading cc-head ct-type-editorial"><div><span className="ct-eyebrow">Matlao community</span><h1>People to follow</h1><p>Open a profile to see their collections.</p></div>
      <nav className="cc-head-actions" aria-label="More ways to browse"><Link className="cc-pill is-primary" href="/community/">Explore the community</Link></nav></header>
    {people.loading && !people.data ? <><Loading text="Opening people…" /><CardSkeletons /></> : people.error ? <Problem message={people.error} retry={people.reload} /> : people.items.length ? <>
      <PeopleGrid people={people.items} sponsored={people.data?.sponsored ?? []} every={people.data?.sponsoredEvery ?? 6} />
      <div className="cc-more"><MorePosts nextCursor={people.nextCursor} more={people.more} busy={people.loading || people.moreBusy} error={people.moreError} count={people.items.length} label="Show more people" noun={["person", "people"]} /></div>
    </> : <div className="cc-empty"><strong>No one has published yet.</strong>People appear here once they publish a post.</div>}
  </div>;
}

/** v10 /discover-people/: "Find your people". Interests filter this visit only; nothing is stored in the browser (M-016). */
export function ConnectedDiscoverPeople() {
  const { session } = useSession();
  const scope = viewerScope(session);
  const people = usePages<PublicPerson, PeoplePage>("/api/people", scope);
  const own = useResource<PublicProfile>(session ? `/api/accounts/${encodeURIComponent(session.account.id)}/profile` : null, scope);
  const [focus, setFocus] = useState<string[]>([]);
  // The "follow N more" count follows the follows made on this page.
  const reloadOwn = own.reload;
  useEffect(() => { window.addEventListener("matlao:follow", reloadOwn); return () => window.removeEventListener("matlao:follow", reloadOwn); }, [reloadOwn]);
  const interests = useMemo(() => [...new Set(people.items.flatMap(person => person.collections ?? []))].sort().slice(0, 12), [people.items]);
  const choices = people.items.filter(person => person.id !== session?.account.id && (!focus.length || person.collections?.some(name => focus.includes(name))));
  const following = own.data?.followingCount ?? 0;
  const followers = own.data?.followerCount ?? 0;
  function change(value: string) { setFocus(current => current.includes(value) ? current.filter(item => item !== value) : [...current, value]); }
  return <div className="ct-page cc-page">
    <header className="ct-heading cc-head ct-type-editorial"><div><span className="ct-eyebrow">People</span><h1>Find your people</h1><p>Choose styles you enjoy and follow accounts at your own pace. You can return here anytime.</p></div>
      <nav className="cc-head-actions" aria-label="More ways to browse"><Link className="cc-pill" href="/community/">Community</Link><Link className="cc-pill" href="/collections/">Collections</Link></nav></header>
    {session && own.data && <div className="cc-banner" role="status">
      <strong>{following} following · {followers} followers</strong>
      <p>{session.account.plan === "Free" && following < FREE_FOLLOW_TARGET
        ? `Follow ${FREE_FOLLOW_TARGET - following} more eligible accounts to receive new follows on Free. You can publish now.`
        : "Your account can receive new follows."}</p>
    </div>}
    {!!interests.length && <div className="cc-toolbar"><div className="cc-chips" role="group" aria-label="Style interests">
      <button type="button" className="cc-pill" aria-pressed={!focus.length} onClick={() => setFocus([])}>All styles</button>
      {interests.map(name => <button type="button" className="cc-pill" aria-pressed={focus.includes(name)} key={name} onClick={() => change(name)}>{name}</button>)}
    </div></div>}
    {people.loading && !people.data ? <><Loading text="Finding people…" /><CardSkeletons /></> : people.error ? <Problem message={people.error} retry={people.reload} /> : choices.length
      ? <PeopleGrid people={choices} sponsored={focus.length ? [] : (people.data?.sponsored ?? []).filter(slot => slot.person.id !== session?.account.id)} every={people.data?.sponsoredEvery ?? 6} />
      : <div className="cc-empty"><strong>No one matches these styles yet.</strong>Choose another style, or see <Link href="/community/">everyone in the community</Link>.</div>}
    <div className="cc-more"><MorePosts nextCursor={people.nextCursor} more={people.more} busy={people.loading || people.moreBusy} error={people.moreError} count={people.items.length} label="Show more people" noun={["person", "people"]} /></div>
    <Link className="cc-pill is-primary cc-done" href="/">Done, back to my feed</Link>
  </div>;
}
