"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { PublicCollection, PublicPerson, Session } from "./contracts";
import { profilePath } from "./mode";
import { CollectionPostGrid } from "./ProfilePortfolio";
import { CollectionPrivacy, CollectionRemoval, VISIBILITY_LABEL } from "./CollectionPrivacy";
import { MorePosts, usePages, usePostPages } from "./post-pages";
import { useSession } from "./session";
import { socialEventDetail, viewerScope } from "./social-scope";
import { Loading, Problem } from "./Shell";
import { CardSkeletons, CollectionCard, PersonCard, type CollectionSummary } from "./community-cards";

export { ConnectedExplore } from "./ExploreGrid";
export { ConnectedSaved } from "./Saved";

function useSocialRefresh(session: Session | null, reload: () => void) {
  const scope = viewerScope(session);
  useEffect(() => {
    function changed(event: Event) { if (socialEventDetail(event, session)) reload(); }
    window.addEventListener("matlao:follow", changed);
    window.addEventListener("matlao:comment", changed);
    return () => {
      window.removeEventListener("matlao:follow", changed);
      window.removeEventListener("matlao:comment", changed);
    };
  }, [scope, session, reload]);
}

export function ConnectedCommunity() {
  const { session } = useSession();
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => { const timer = setTimeout(() => setQuery(draft.trim()), 300); return () => clearTimeout(timer); }, [draft]);
  const people = usePages<PublicPerson>("/api/people" + (query ? "?q=" + encodeURIComponent(query) : ""), viewerScope(session));
  useSocialRefresh(session, people.reload);
  return <div className="ct-page cc-page">
    <header className="ct-heading cc-head ct-type-editorial"><div><span className="ct-eyebrow">Community</span><h1>The people behind the looks</h1><p>Stylists, studios and hair lovers sharing their work on Matlao. Open a profile to see their collections, or follow them for their new posts.</p></div>
      <nav className="cc-head-actions" aria-label="More ways to browse"><Link className="cc-pill is-primary" href="/discover-people/">Find your people</Link><Link className="cc-pill" href="/collections/">Collections</Link><Link className="cc-pill" href="/rankings/">Rankings</Link></nav></header>
    <div className="cc-toolbar"><label className="cc-search"><span className="sf-sr">Search people</span><input type="search" placeholder="Search people by name" value={draft} onChange={event => setDraft(event.target.value)} /></label></div>
    {people.loading && !people.data ? <><Loading text="Opening the community…" /><CardSkeletons /></> : people.error ? <Problem message={people.error} retry={people.reload} /> : people.items.length ? <><div className="cc-grid">{people.items.map(person => <PersonCard key={person.id} person={person} />)}</div>
      <div className="cc-more"><MorePosts nextCursor={people.nextCursor} more={people.more} busy={people.loading || people.moreBusy} error={people.moreError} count={people.items.length} label="Show more people" noun={["person", "people"]} /></div></>
      : <div className="cc-empty">{query ? <><strong>No one matches “{query}”.</strong>Try another name, or browse <Link href="/collections/">collections</Link>.</> : <><strong>No published accounts yet.</strong>People appear here once they publish a post.</>}</div>}
  </div>;
}

export function ConnectedCollections() {
  const { session } = useSession();
  const collections = usePages<CollectionSummary>("/api/collections/public", viewerScope(session));
  useSocialRefresh(session, collections.reload);
  return <div className="ct-page cc-page">
    <header className="ct-heading cc-head ct-type-editorial"><div><span className="ct-eyebrow">Collections</span><h1>Looks, gathered</h1><p>Collections members have published, newest first. Drafts and private library material stay with their owner.</p></div>
      <nav className="cc-head-actions" aria-label="More ways to browse"><Link className="cc-pill" href="/community/">Community</Link><Link className="cc-pill" href="/explore/">Explore</Link></nav></header>
    {collections.loading && !collections.data ? <><Loading text="Opening collections…" /><CardSkeletons /></> : collections.error ? <Problem message={collections.error} retry={collections.reload} /> : collections.items.length ? <><div className="cc-grid">{collections.items.map(collection => <CollectionCard key={collection.id} collection={collection} />)}</div>
      <div className="cc-more"><MorePosts nextCursor={collections.nextCursor} more={collections.more} busy={collections.loading || collections.moreBusy} error={collections.moreError} count={collections.items.length} label="Show more collections" noun={["collection", "collections"]} /></div></>
      : <div className="cc-empty"><strong>No published collections yet.</strong>A collection appears here once its first post is published.</div>}
  </div>;
}

export function ConnectedPublicCollection() {
  const { session } = useSession();
  const search = useSearchParams();
  const id = search.get("id");
  const key = search.get("key");
  const result = usePostPages<PublicCollection>(id ? "/api/collections/" + encodeURIComponent(id) + (key ? "?key=" + encodeURIComponent(key) : "") : null, viewerScope(session));
  useSocialRefresh(session, result.reload);
  const collection = result.data?.collection;
  const missing = Boolean(result.error && /not found/i.test(result.error));
  return <div className="ct-page ct-collection-page">
    {!id ? <p>Open a collection from a profile.</p> : result.loading && !result.data ? <Loading text="Opening the collection…" /> : missing ? <section><h1>This collection is unavailable.</h1><Link className="ct-portfolio-back" href="/collections/">All collections</Link></section> : result.error ? <Problem message={result.error} retry={result.reload} /> : collection ? <>
      <Link className="ct-portfolio-back" href={profilePath(collection.owner.id)}><span aria-hidden="true">‹</span> All collections</Link>
      <header className="ct-heading ct-type-editorial"><div><h1>{collection.name}</h1><p>Published by <Link href={profilePath(collection.owner.id)}>{collection.owner.displayName}</Link>{collection.visibility && collection.visibility !== "public" ? <> · {VISIBILITY_LABEL[collection.visibility]}</> : null}</p></div></header>
      {session?.account.id === collection.owner.id && <CollectionPrivacy collectionId={collection.id} onChanged={result.reload} />}
      {session?.account.id === collection.owner.id && !result.loading && <CollectionRemoval collectionId={collection.id} postCount={result.items.length} />}
      {result.items.length ? <CollectionPostGrid posts={result.items} /> : <p>This collection has no available posts.</p>}
      <MorePosts nextCursor={result.nextCursor} more={result.more} busy={result.loading || result.moreBusy} error={result.moreError} count={result.items.length} label="Show more" />
    </> : null}
  </div>;
}

export { ConnectedProfile } from "./ProfilePortfolio";

export { ConnectedDomains } from "./DomainBrowser";
