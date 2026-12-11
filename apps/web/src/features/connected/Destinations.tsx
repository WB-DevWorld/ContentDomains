"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import type { Page, Post, PublicCollection, PublicPerson, PublicProfile, Session } from "./contracts";
import { ConnectedPostCard } from "./Feed";
import { collectionPath, profilePath, signInPath, signupPath } from "./mode";
import { useRouteReturn } from "./route-return";
import { FollowControl } from "./PostActions";
import { MorePosts, usePostPages } from "./post-pages";
import { useResource } from "./resource";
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
  const people = useResource<{ items: PublicPerson[] }>("/api/people", viewerScope(session));
  useSocialRefresh(session, people.reload);
  return <div className="ct-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Community</span><h1>People with published posts</h1></div></header>
    {people.loading && !people.data ? <Loading text="Opening the community…" /> : people.error ? <Problem message={people.error} retry={people.reload} /> : people.data?.items.length ? <div className="ct-profile-links">{people.data.items.map(person => <Link key={person.id} href={profilePath(person.id)}><span className="ct-avatar" aria-hidden="true">{initials(person.displayName)}</span><strong>{person.displayName}</strong><span>{person.publishedCount} published</span></Link>)}</div> : <p>No published accounts yet.</p>}
  </div>;
}

export function ConnectedCollections() {
  const { session } = useSession();
  const collections = useResource<{ items: { id: string; name: string; publishedCount: number; owner: { id: string; displayName: string } }[] }>("/api/collections/public", viewerScope(session));
  useSocialRefresh(session, collections.reload);
  return <div className="ct-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Collections</span><h1>Published collections</h1><p>Drafts and private library material stay with their owner.</p></div></header>
    {collections.loading && !collections.data ? <Loading text="Opening collections…" /> : collections.error ? <Problem message={collections.error} retry={collections.reload} /> : collections.data?.items.length ? <div className="ct-profile-links">{collections.data.items.map(collection => <Link key={collection.id} href={collectionPath(collection.id)}><strong>{collection.name}</strong><span>{collection.owner.displayName} · {collection.publishedCount} published</span></Link>)}</div> : <p>No published collections yet.</p>}
  </div>;
}

export function ConnectedPublicCollection() {
  const { session } = useSession();
  const id = useSearchParams().get("id");
  const result = usePostPages<PublicCollection>(id ? "/api/collections/" + encodeURIComponent(id) : null, viewerScope(session));
  useSocialRefresh(session, result.reload);
  const collection = result.data?.collection;
  return <div className="ct-page">
    {!id ? <p>Open a collection from a post.</p> : result.loading && !result.data ? <Loading text="Opening the collection…" /> : result.error ? <Problem message={result.error} retry={result.reload} /> : collection ? <>
      <Link className="ct-text-link" href="/collections/">All collections</Link>
      <header className="ct-heading"><div><span className="ct-eyebrow">Collection</span><h1>{collection.name}</h1><p><Link href={profilePath(collection.owner.id)}>{collection.owner.displayName}</Link></p></div></header>
      {result.items.length ? <div className="sf-posts">{result.items.map(post => <ConnectedPostCard key={post.id} post={post} />)}</div> : <p>No published posts in this collection.</p>}
      <MorePosts nextCursor={result.nextCursor} more={result.more} busy={result.loading || result.moreBusy} error={result.moreError} count={result.items.length} />
    </> : null}
  </div>;
}

export function ConnectedProfile() {
  const id = useSearchParams().get("id");
  const { session } = useSession();
  const result = useResource<PublicProfile>(id ? "/api/accounts/" + encodeURIComponent(id) + "/profile" : null, viewerScope(session));
  useSocialRefresh(session, result.reload);
  const profile = result.data;
  return <div className="ct-page">
    {!id ? <p>Open a profile from a post.</p> : result.loading && !profile ? <Loading text="Opening the profile…" /> : result.error ? <Problem message={result.error} retry={result.reload} /> : profile ? <>
      <header className="ct-profile-heading"><span className="ct-avatar ct-avatar-large">{initials(profile.account.displayName)}</span><div><h1>{profile.account.displayName}</h1><p>{profile.followerCount} followers · {profile.followingCount} following</p></div><FollowControl accountId={profile.account.id} name={profile.account.displayName} following={profile.followedByViewer} /></header>
      <section><h2>Collections</h2>{profile.collections.length ? <div className="ct-profile-links">{profile.collections.map(collection => <Link key={collection.id} href={collectionPath(collection.id)}><strong>{collection.name}</strong><span>{collection.publishedCount} published</span></Link>)}</div> : <p>No published collections yet.</p>}</section>
      <section><h2>Posts</h2>{profile.posts.length ? <div className="sf-posts">{profile.posts.map(post => <ConnectedPostCard key={post.id} post={post} />)}</div> : <p>No published posts yet.</p>}</section>
    </> : null}
  </div>;
}

export { ConnectedDomains } from "./DomainBrowser";

export function ConnectedShelf() {
  return <main className="ms-shop">
    <header className="ms-hero"><div><small>MATLAO SHOP</small><h1>The styling shelf</h1><p>Tools and finishing touches for your next look.</p></div></header>
    <p className="ms-empty">Nothing is listed for sale yet.</p>
  </main>;
}
