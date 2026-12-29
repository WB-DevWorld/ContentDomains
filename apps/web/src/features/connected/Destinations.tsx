"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect } from "react";
import type { PublicCollection, Session } from "./contracts";
import { profilePath } from "./mode";
import { CollectionPostGrid } from "./ProfilePortfolio";
import { CollectionPrivacy, CollectionRemoval } from "./CollectionPrivacy";
import { VISIBILITY_LABEL } from "./visibility";
import { MorePosts, usePages, usePostPages } from "./post-pages";
import { PUBLIC_COLLECTIONS_PATH } from "./page-paths";
import { useSession } from "./session";
import { socialEventDetail, viewerScope } from "./social-scope";
import { Loading, Problem } from "./Shell";
import { CardSkeletons, CollectionCard, type CollectionSummary } from "./community-cards";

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

export function ConnectedCollections() {
  const { session } = useSession();
  const collections = usePages<CollectionSummary>(PUBLIC_COLLECTIONS_PATH, viewerScope(session));
  useSocialRefresh(session, collections.reload);
  return <div className="ct-page cc-page">
    <header className="ct-heading cc-head ct-type-editorial"><div><span className="ct-eyebrow">Collections</span><h1>Looks, gathered</h1><p>Collections members have published, newest first. Drafts and private library material stay with their owner.</p></div>
      <nav className="cc-head-actions" aria-label="More ways to browse"><Link className="cc-pill" href="/people/">People</Link><Link className="cc-pill" href="/explore/">Explore</Link></nav></header>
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
      <Link className="ct-portfolio-back" href={profilePath(collection.owner)}><span aria-hidden="true">‹</span> All collections</Link>
      <header className="ct-heading ct-type-editorial"><div><h1>{collection.name}</h1><p>Published by <Link href={profilePath(collection.owner)}>{collection.owner.displayName}</Link>{collection.visibility && collection.visibility !== "public" ? <> · {VISIBILITY_LABEL[collection.visibility]}</> : null}</p></div></header>
      {session?.account.id === collection.owner.id && <CollectionPrivacy collectionId={collection.id} onChanged={result.reload} />}
      {session?.account.id === collection.owner.id && !result.loading && <CollectionRemoval collectionId={collection.id} postCount={result.items.length} />}
      {result.items.length ? <CollectionPostGrid posts={result.items} linkKey={key ?? undefined} /> : <p>This collection has no available posts.</p>}
      <MorePosts nextCursor={result.nextCursor} more={result.more} busy={result.loading || result.moreBusy} error={result.moreError} count={result.items.length} label="Show more" />
    </> : null}
  </div>;
}

export { ConnectedProfile } from "./ProfilePortfolio";

export { ConnectedDomains } from "./DomainBrowser";
