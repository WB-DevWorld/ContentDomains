"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { Page, Post, PublicCollection, PublicPerson, PublicProfile } from "./contracts";
import { feedDomains } from "./domains";
import { ConnectedPostCard } from "./Feed";
import { collectionPath, profilePath, signInPath } from "./mode";
import { FollowControl } from "./PostActions";
import { useResource } from "./resource";
import { useSession } from "./session";
import { initials, Loading, Problem } from "./Shell";

const shortlistKey = "matlao:domain-shortlist";

export function ConnectedExplore() {
  const search = useSearchParams();
  const q = search.get("q") ?? "";
  const area = search.get("area") ?? "";
  const style = search.get("style") ?? "";
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (area) params.set("area", area);
  if (style) params.set("style", style);
  const result = useResource<{ posts: Post[]; people: PublicPerson[]; styleAvailable?: boolean }>("/api/search?" + params.toString());
  const people = useResource<{ items: PublicPerson[] }>(q ? null : "/api/people");
  const directory = q ? result.data?.people ?? [] : people.data?.items ?? [];
  return <div className="ct-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Explore</span><h1>Find a post or a person</h1></div></header>
    <form className="ct-inline-form" action="/explore/" method="get" role="search">
      <input id="sf-search" name="q" type="search" aria-label="Search posts and creators" placeholder="Search posts and people" defaultValue={q} />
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
  const saved = useResource<Page<Post>>(session ? "/api/saved" : null, session?.account.id ?? "guest");
  const here = "/saved/";
  return <div className="ct-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Saved</span><h1>Posts you kept</h1><p>Saves stay private to your account.</p></div></header>
    {status === "loading" ? <Loading text="Opening your account…" /> : !session ? <div className="ct-actions"><a className="ct-button" href={signInPath(here)}>Sign in</a><a className="ct-button ct-button-soft" href={"/api/auth/signup?returnTo=" + encodeURIComponent(here)}>Create an account</a></div> : saved.loading && !saved.data ? <Loading text="Opening saved posts…" /> : saved.error ? <Problem message={saved.error} retry={saved.reload} /> : saved.data?.items.length ? <div className="sf-posts">{saved.data.items.map(post => <ConnectedPostCard key={post.id} post={post} />)}</div> : <p>You have not saved a post yet.</p>}
  </div>;
}

export function ConnectedCommunity() {
  const people = useResource<{ items: PublicPerson[] }>("/api/people");
  return <div className="ct-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Community</span><h1>People with published posts</h1></div></header>
    {people.loading && !people.data ? <Loading text="Opening the community…" /> : people.error ? <Problem message={people.error} retry={people.reload} /> : people.data?.items.length ? <div className="ct-profile-links">{people.data.items.map(person => <Link key={person.id} href={profilePath(person.id)}><span className="ct-avatar" aria-hidden="true">{initials(person.displayName)}</span><strong>{person.displayName}</strong><span>{person.publishedCount} published</span></Link>)}</div> : <p>No published accounts yet.</p>}
  </div>;
}

export function ConnectedCollections() {
  const collections = useResource<{ items: { id: string; name: string; publishedCount: number; owner: { id: string; displayName: string } }[] }>("/api/collections/public");
  return <div className="ct-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Collections</span><h1>Published collections</h1><p>Drafts and private library material stay with their owner.</p></div></header>
    {collections.loading && !collections.data ? <Loading text="Opening collections…" /> : collections.error ? <Problem message={collections.error} retry={collections.reload} /> : collections.data?.items.length ? <div className="ct-profile-links">{collections.data.items.map(collection => <Link key={collection.id} href={collectionPath(collection.id)}><strong>{collection.name}</strong><span>{collection.owner.displayName} · {collection.publishedCount} published</span></Link>)}</div> : <p>No published collections yet.</p>}
  </div>;
}

export function ConnectedPublicCollection() {
  const id = useSearchParams().get("id");
  const result = useResource<PublicCollection>(id ? "/api/collections/" + encodeURIComponent(id) : null);
  const collection = result.data?.collection;
  return <div className="ct-page">
    {!id ? <p>Open a collection from a post.</p> : result.loading && !result.data ? <Loading text="Opening the collection…" /> : result.error ? <Problem message={result.error} retry={result.reload} /> : collection ? <>
      <Link className="ct-text-link" href="/collections/">All collections</Link>
      <header className="ct-heading"><div><span className="ct-eyebrow">Collection</span><h1>{collection.name}</h1><p><Link href={profilePath(collection.owner.id)}>{collection.owner.displayName}</Link></p></div></header>
      {result.data?.items.length ? <div className="sf-posts">{result.data.items.map(post => <ConnectedPostCard key={post.id} post={post} />)}</div> : <p>No published posts in this collection.</p>}
    </> : null}
  </div>;
}

export function ConnectedProfile() {
  const id = useSearchParams().get("id");
  const { session } = useSession();
  const result = useResource<PublicProfile>(id ? "/api/accounts/" + encodeURIComponent(id) + "/profile" : null, session?.account.id ?? "guest");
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
