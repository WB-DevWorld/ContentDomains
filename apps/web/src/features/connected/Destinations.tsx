"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import type { Page, Post, PublicCollection, PublicPerson, Session } from "./contracts";
import { ConnectedPostCard } from "./Feed";
import { collectionPath, profilePath, signInPath, signupPath } from "./mode";
import { useRouteReturn } from "./route-return";
import { CollectionPostGrid } from "./ProfilePortfolio";
import { CollectionPrivacy, CollectionRemoval, VISIBILITY_LABEL } from "./CollectionPrivacy";
import { MorePosts, usePages, usePostPages } from "./post-pages";
import { useSession } from "./session";
import { socialEventDetail, viewerScope } from "./social-scope";
import { initials, Loading, Problem } from "./Shell";

export { ConnectedExplore } from "./ExploreGrid";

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

function SavedSignIn() {
  const here = useRouteReturn("/saved/");
  return <div className="ct-actions"><a className="ct-button" href={signInPath(here)}>Sign in</a><a className="ct-button ct-button-soft" href={signupPath(here)}>Create an account</a></div>;
}

export function ConnectedSaved() {
  const { session, status } = useSession();
  const scope = viewerScope(session);
  const saved = usePostPages<Page<Post>>(session ? "/api/saved" : null, scope);
  const [removed, setRemoved] = useState<{ scope: string; ids: Set<string> }>({ scope, ids: new Set() });
  const items = saved.items.filter(post => removed.scope !== scope || !removed.ids.has(post.id));
  useSocialRefresh(session, saved.reload);
  useEffect(() => {
    function changed(event: Event) {
      const detail = socialEventDetail(event, session);
      if (!detail?.postId || typeof detail.saved !== "boolean") return;
      const postId = detail.postId;
      setRemoved(previous => {
        const ids = new Set(previous.scope === scope ? previous.ids : []);
        if (detail.saved) ids.delete(postId); else ids.add(postId);
        return { scope, ids };
      });
      // A confirmed removal can leave the remaining pages and cursor in place.
      if (detail.saved) saved.reload();
    }
    window.addEventListener("matlao:save", changed);
    return () => window.removeEventListener("matlao:save", changed);
  }, [scope, session, saved.reload]);
  return <div className="ct-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Saved</span><h1>Posts you kept</h1><p>Saves stay private to your account.</p></div></header>
    {status === "loading" ? <Loading text="Opening your account…" /> : !session ? <Suspense fallback={<Loading text="Opening sign-in…" />}><SavedSignIn /></Suspense> : saved.loading && !saved.data ? <Loading text="Opening saved posts…" /> : saved.error ? <Problem message={saved.error} retry={saved.reload} /> : <>
      {items.length ? <div className="sf-posts">{items.map(post => <ConnectedPostCard key={post.id} post={post} />)}</div> : <p>{saved.nextCursor ? "No saved posts remain on this page." : "You have not saved a post yet."}</p>}
      <MorePosts nextCursor={saved.nextCursor} more={saved.more} busy={saved.loading || saved.moreBusy} error={saved.moreError} count={items.length} />
    </>}
  </div>;
}

export function ConnectedCommunity() {
  const { session } = useSession();
  const people = usePages<PublicPerson>("/api/people", viewerScope(session));
  useSocialRefresh(session, people.reload);
  return <div className="ct-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Community</span><h1>People with published posts</h1></div></header>
    {people.loading && !people.data ? <Loading text="Opening the community…" /> : people.error ? <Problem message={people.error} retry={people.reload} /> : people.items.length ? <><div className="ct-profile-links">{people.items.map(person => <Link key={person.id} href={profilePath(person.id)}><span className="ct-avatar" aria-hidden="true">{initials(person.displayName)}</span><strong>{person.displayName}</strong><span>{person.publishedCount} published</span></Link>)}</div>
      <MorePosts nextCursor={people.nextCursor} more={people.more} busy={people.loading || people.moreBusy} error={people.moreError} count={people.items.length} label="Show more people" noun={["person", "people"]} /></> : <p>No published accounts yet.</p>}
  </div>;
}

export function ConnectedCollections() {
  const { session } = useSession();
  const collections = usePages<{ id: string; name: string; publishedCount: number; owner: { id: string; displayName: string } }>("/api/collections/public", viewerScope(session));
  useSocialRefresh(session, collections.reload);
  return <div className="ct-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Collections</span><h1>Published collections</h1><p>Drafts and private library material stay with their owner.</p></div></header>
    {collections.loading && !collections.data ? <Loading text="Opening collections…" /> : collections.error ? <Problem message={collections.error} retry={collections.reload} /> : collections.items.length ? <><div className="ct-profile-links">{collections.items.map(collection => <Link key={collection.id} href={collectionPath(collection.id)}><strong>{collection.name}</strong><span>{collection.owner.displayName} · {collection.publishedCount} published</span></Link>)}</div>
      <MorePosts nextCursor={collections.nextCursor} more={collections.more} busy={collections.loading || collections.moreBusy} error={collections.moreError} count={collections.items.length} label="Show more collections" noun={["collection", "collections"]} /></> : <p>No published collections yet.</p>}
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
      <header className="ct-heading"><div><h1>{collection.name}</h1><p>Published by <Link href={profilePath(collection.owner.id)}>{collection.owner.displayName}</Link>{collection.visibility && collection.visibility !== "public" ? <> · {VISIBILITY_LABEL[collection.visibility]}</> : null}</p></div></header>
      {session?.account.id === collection.owner.id && <CollectionPrivacy collectionId={collection.id} onChanged={result.reload} />}
      {session?.account.id === collection.owner.id && !result.loading && <CollectionRemoval collectionId={collection.id} postCount={result.items.length} />}
      {result.items.length ? <CollectionPostGrid posts={result.items} /> : <p>This collection has no available posts.</p>}
      <MorePosts nextCursor={result.nextCursor} more={result.more} busy={result.loading || result.moreBusy} error={result.moreError} count={result.items.length} label="Show more" />
    </> : null}
  </div>;
}

export { ConnectedProfile } from "./ProfilePortfolio";

export { ConnectedDomains } from "./DomainBrowser";

export function ConnectedShelf() {
  return <main className="ms-shop">
    <header className="ms-hero"><div><small>MATLAO SHOP</small><h1>The styling shelf</h1><p>Tools and finishing touches for your next look.</p></div></header>
    <p className="ms-empty">Nothing is listed for sale yet.</p>
  </main>;
}
