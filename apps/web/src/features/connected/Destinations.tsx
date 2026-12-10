"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Page, Post, PublicCollection, PublicPerson, PublicProfile, Session } from "./contracts";
import { api, errorText } from "./api";
import { feedDomains } from "./domains";
import { ConnectedPostCard } from "./Feed";
import { collectionPath, profilePath, signInPath } from "./mode";
import { FollowControl } from "./PostActions";
import { useResource } from "./resource";
import { useSession } from "./session";
import { sessionRequestEpoch } from "./session-recovery";
import { socialEventDetail, viewerScope } from "./social-scope";
import { initials, Loading, Problem } from "./Shell";

const shortlistKey = "matlao:domain-shortlist";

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

function usePostPages<T extends Page<Post>>(path: string | null, scope: string) {
  const first = useResource<T>(path, scope);
  const key = scope + "|" + path;
  type Paging = { key: string; base: T | null; extra: Post[]; cursor: string | null | undefined; busy: boolean; error: string };
  const [paging, setPaging] = useState<Paging>({ key, base: null, extra: [], cursor: undefined, busy: false, error: "" });
  const current = useRef({ key, base: first.data });
  current.current = { key, base: first.data };
  const pending = useRef<AbortController | null>(null);
  const active = paging.key === key && paging.base === first.data
    ? paging : { key, base: first.data, extra: [], cursor: undefined, busy: false, error: "" };
  useEffect(() => () => {
    pending.current?.abort();
    pending.current = null;
  }, [key, first.data]);
  const nextCursor = active.cursor === undefined ? first.data?.nextCursor : active.cursor;
  const seen = new Set<string>();
  const items = [...(first.data?.items ?? []), ...active.extra].filter(post => !seen.has(post.id) && Boolean(seen.add(post.id)));
  async function more() {
    if (!path || !nextCursor || first.loading || pending.current) return;
    const request = new AbortController();
    const epoch = sessionRequestEpoch();
    const base = first.data;
    const previous = active;
    pending.current = request;
    const accepts = () => pending.current === request && !request.signal.aborted &&
      epoch === sessionRequestEpoch() && current.current.key === key && current.current.base === base;
    setPaging({ ...previous, key, base, busy: true, error: "" });
    try {
      const result = await api<T>(path + (path.includes("?") ? "&" : "?") + "cursor=" + encodeURIComponent(nextCursor), { signal: request.signal });
      if (!accepts()) return;
      setPaging({ key, base, extra: [...previous.extra, ...result.items], cursor: result.nextCursor ?? null, busy: false, error: "" });
    } catch (cause) {
      if (accepts()) setPaging({ ...previous, key, base, busy: false, error: errorText(cause) });
    } finally {
      if (pending.current === request) pending.current = null;
    }
  }
  return { ...first, items, nextCursor, more, moreBusy: active.busy, moreError: active.error };
}

function MorePosts({ nextCursor, more, busy, error, count }: { nextCursor?: string | null; more(): Promise<void>; busy: boolean; error: string; count: number }) {
  return <>
    {error && <Problem message={error} retry={() => void more()} />}
    {nextCursor && <button className="sf-more-posts" type="button" disabled={busy} onClick={() => void more()}>{busy ? "Opening more posts…" : "Show more posts"}</button>}
    <p className="sf-sr" role="status" aria-live="polite">Showing {count} posts.</p>
  </>;
}

export function ConnectedExplore() {
  const { session } = useSession();
  const scope = viewerScope(session);
  const search = useSearchParams();
  const q = search.get("q") ?? "";
  const area = search.get("area") ?? "";
  const style = search.get("style") ?? "";
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (area) params.set("area", area);
  if (style) params.set("style", style);
  const result = useResource<{ posts: Post[]; people: PublicPerson[]; styleAvailable?: boolean }>("/api/search?" + params.toString(), scope);
  const people = useResource<{ items: PublicPerson[] }>(q ? null : "/api/people", scope);
  useSocialRefresh(session, result.reload);
  useSocialRefresh(session, people.reload);
  const directory = q ? result.data?.people ?? [] : people.data?.items ?? [];
  return <div className="ct-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Explore</span><h1>Find a post or a person</h1></div></header>
    <form className="ct-inline-form" action="/explore/" method="get" role="search">
      <input key={q} id="sf-search" name="q" type="search" aria-label="Search posts and creators" placeholder="Search posts and people" defaultValue={q} />
      <button className="ct-button" type="submit">Search</button>
    </form>
    {style && result.data?.styleAvailable === false && <p role="status">Posts are not classified by style yet.</p>}
    {result.loading && !result.data ? <Loading text="Searching…" /> : result.error ? <Problem message={result.error} retry={result.reload} /> : <>
      {(q || area) && !result.data?.posts.length && result.data?.styleAvailable !== false && <p>No posts match this search.</p>}
      <div className="sf-posts">{result.data?.posts.map(post => <ConnectedPostCard key={post.id} post={post} />)}</div>
    </>}
    <section><h2>People</h2>
      {q ? (result.loading && !result.data ? null : directory.length ? <div className="ct-profile-links">{directory.map(person => <Link key={person.id} href={profilePath(person.id)}><strong>{person.displayName}</strong><span>Published posts</span></Link>)}</div> : <p>No published accounts match.</p>) : people.loading && !people.data ? <Loading text="Opening people…" /> : people.error ? <Problem message={people.error} retry={people.reload} /> : directory.length ? <div className="ct-profile-links">{directory.map(person => <Link key={person.id} href={profilePath(person.id)}><strong>{person.displayName}</strong><span>{person.publishedCount} published</span></Link>)}</div> : <p>No published accounts yet.</p>}
    </section>
  </div>;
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
  const here = "/saved/";
  return <div className="ct-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Saved</span><h1>Posts you kept</h1><p>Saves stay private to your account.</p></div></header>
    {status === "loading" ? <Loading text="Opening your account…" /> : !session ? <div className="ct-actions"><a className="ct-button" href={signInPath(here)}>Sign in</a><a className="ct-button ct-button-soft" href={"/api/auth/signup?returnTo=" + encodeURIComponent(here)}>Create an account</a></div> : saved.loading && !saved.data ? <Loading text="Opening saved posts…" /> : saved.error ? <Problem message={saved.error} retry={saved.reload} /> : <>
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

export function ConnectedDomains() {
  const [saved, setSaved] = useState<string[]>([]);
  const [savedOnly, setSavedOnly] = useState(false);
  useEffect(() => {
    try { setSaved(JSON.parse(localStorage.getItem(shortlistKey) ?? "[]") as string[]); } catch { setSaved([]); }
  }, []);
  function toggle(id: string) {
    const next = saved.includes(id) ? saved.filter(item => item !== id) : [...saved, id];
    setSaved(next);
    try { localStorage.setItem(shortlistKey, JSON.stringify(next)); } catch { /* The shortlist stays in memory for this view. */ }
  }
  const visible = feedDomains.filter(domain => !savedOnly || saved.includes(domain.id));
  return <div className="ct-page">
    <nav aria-label="Breadcrumb"><Link href="/explore/">Explore</Link> <span aria-hidden="true">/</span> <span aria-current="page">Fields of inspiration</span></nav>
    <header className="ct-heading"><div><h1>What would you like to create?</h1><p>Hair is open. The other fields are visible and not open for publishing yet.</p></div>
      <button type="button" aria-pressed={savedOnly} onClick={() => setSavedOnly(value => !value)}>Your shortlist <span>{saved.length}</span></button>
    </header>
    <p>Your shortlist is saved on this device. It is not an account setting yet.</p>
    <div className="ct-profile-links">{visible.map(domain => <article key={domain.id}><strong>{domain.name}</strong><span>{domain.id === "hair" ? "Open" : "Not open for publishing yet"}</span><div className="ct-actions">{domain.id === "hair" ? <Link className="ct-button" href="/">Open Hair</Link> : <button type="button" className="ct-button ct-button-soft" aria-pressed={saved.includes(domain.id)} onClick={() => toggle(domain.id)}>{saved.includes(domain.id) ? "Remove from shortlist" : "Add to shortlist"}</button>}</div></article>)}</div>
  </div>;
}

export function ConnectedShelf() {
  return <main className="ms-shop">
    <header className="ms-hero"><div><small>MATLAO SHOP</small><h1>The styling shelf</h1><p>Tools and finishing touches for your next look.</p></div></header>
    <p className="ms-empty">Nothing is listed for sale yet.</p>
  </main>;
}
