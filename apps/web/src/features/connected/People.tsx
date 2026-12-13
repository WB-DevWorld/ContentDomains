"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { PublicPerson, PublicProfile } from "./contracts";
import { profilePath } from "./mode";
import { MorePosts, usePages } from "./post-pages";
import { FollowControl } from "./PostActions";
import { useResource } from "./resource";
import { useSession } from "./session";
import { viewerScope } from "./social-scope";
import { initials, Loading, Problem } from "./Shell";
import "./v10-social.css";
import "./v10-account.css";

const FREE_FOLLOW_TARGET = 20;

function kindLabel(person: PublicPerson) {
  if (person.curated) return "Curated by Matlao";
  return person.kind === "organization" ? "Organisation" : "Personal";
}

/** v10 /makers/: "People to follow", with real accounts that have public posts. */
export function ConnectedMakers() {
  const { session } = useSession();
  const people = usePages<PublicPerson>("/api/people", viewerScope(session));
  return <div className="page-wrap interior ct-makers">
    <p className="eyebrow">Matlao community</p>
    <h1>People to follow</h1>
    <p className="lede">Open a profile to see their collections.</p>
    <p><Link className="solid-control" href="/community/">Explore the community</Link></p>
    {people.loading && !people.data ? <Loading text="Opening people…" /> : people.error ? <Problem message={people.error} retry={people.reload} /> : people.items.length ? <>
      <div className="maker-list">
        {people.items.map(person => <Link className="maker-tile" href={profilePath(person.id)} key={person.id}>
          <span className="ct-maker-initial" aria-hidden="true">{initials(person.displayName)}</span>
          <div>
            <span className="eyebrow">View profile</span>
            <h2>{person.displayName}</h2>
            <p>{kindLabel(person)} · {person.publishedCount ?? 0} published</p>
            {!!person.collections?.length && <small>{person.collections.join(" · ")}</small>}
          </div>
        </Link>)}
      </div>
      <MorePosts nextCursor={people.nextCursor} more={people.more} busy={people.loading || people.moreBusy} error={people.moreError} count={people.items.length} label="Show more people" noun={["person", "people"]} />
    </> : <p>No one has published yet.</p>}
  </div>;
}

/** v10 /discover-people/: "Find your people". Interests filter this visit only; nothing is stored in the browser (M-016). */
export function ConnectedDiscoverPeople() {
  const { session } = useSession();
  const scope = viewerScope(session);
  const people = usePages<PublicPerson>("/api/people", scope);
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
  return <div className="ac-page">
    <Link className="ac-text" href="/">‹ Back to feed</Link>
    <h1>Find your people</h1>
    <p>Choose styles you enjoy and follow accounts at your own pace. You can return here anytime.</p>
    {session && own.data && <div className="ac-banner">
      <strong>{following} following · {followers} followers</strong>
      <p>{session.account.plan === "Free" && following < FREE_FOLLOW_TARGET
        ? `Follow ${FREE_FOLLOW_TARGET - following} more eligible accounts to receive new follows on Free. You can publish now.`
        : "Your account can receive new follows."}</p>
    </div>}
    {!!interests.length && <div className="ac-chips" aria-label="Style interests">
      {interests.map(name => <button type="button" aria-pressed={focus.includes(name)} key={name} onClick={() => change(name)}>{name}</button>)}
    </div>}
    {people.loading && !people.data ? <Loading text="Finding people…" /> : people.error ? <Problem message={people.error} retry={people.reload} /> : <div className="ac-list">
      {choices.map(person => <div className="ac-person" key={person.id}>
        <span className="ac-initial" aria-hidden="true">{person.displayName.slice(0, 1)}</span>
        <div>
          <strong>{person.displayName}</strong>
          <small>{[...(person.collections ?? []).slice(0, 1), kindLabel(person)].join(" · ")}</small>
          <Link className="ac-sub" href={profilePath(person.id)}>View collections</Link>
        </div>
        {session ? <FollowControl accountId={person.id} name={person.displayName} following={!!person.followedByViewer} /> : <Link className="ma-follow" href={profilePath(person.id)}>View</Link>}
      </div>)}
      {!choices.length && <p>No one matches these styles yet.</p>}
    </div>}
    <MorePosts nextCursor={people.nextCursor} more={people.more} busy={people.loading || people.moreBusy} error={people.moreError} count={people.items.length} label="Show more people" noun={["person", "people"]} />
    <Link className="ac-button" href="/">Done</Link>
  </div>;
}
