"use client";
import Link from "next/link";
import Icon from "@/components/Icon";
import { SignupConsent } from "./legal-links";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import type { Page, Post, Session } from "./contracts";
import { ExploreTile } from "./ExploreGrid";
import { routeReturnTo, signInPath, signupPath } from "./mode";
import { MorePosts, usePostPages } from "./post-pages";
import { useRouteReturn } from "./route-return";
import { useSession } from "./session";
import { socialEventDetail, viewerScope } from "./social-scope";
import { Loading, Problem } from "./Shell";
import "./v10-explore.css";
import "./v10-saved.css";
import { FeedShopRail } from "./ShopRails";

type SavedPage = Page<Post> & { total?: number; query?: string };

function SavedSignIn() {
  const here = useRouteReturn("/saved/");
  return <section className="ct-saved-empty">
    <h2>Your saved posts live here</h2>
    <p>Sign in to keep posts for later. Only you can see what you save.</p>
    <div className="ct-actions"><a className="ct-button" href={signInPath(here)}>Sign in</a><a className="ct-button ct-button-soft" href={signupPath(here)}>Create an account</a></div>
    <SignupConsent />
  </section>;
}

function savedHref(q: string) {
  return q ? "/saved/?q=" + encodeURIComponent(q) : "/saved/";
}

/** Hide posts the viewer unsaved on this page; show them again if saved back. */
function useUnsaved(session: Session | null, reload: () => void) {
  const scope = viewerScope(session);
  const [removed, setRemoved] = useState<{ scope: string; ids: Set<string> }>({ scope, ids: new Set() });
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
      // A confirmed removal keeps the loaded pages and cursor; a re-save reloads from the server.
      if (detail.saved) reload();
    }
    window.addEventListener("matlao:save", changed);
    return () => window.removeEventListener("matlao:save", changed);
  }, [scope, session, reload]);
  return (id: string) => removed.scope === scope && removed.ids.has(id);
}

function SavedList({ session }: { session: Session }) {
  const router = useRouter();
  const search = useSearchParams();
  const q = (search.get("q") ?? "").trim();
  const [draft, setDraft] = useState(q);
  useEffect(() => { setDraft(q); }, [q]);
  const saved = usePostPages<SavedPage>("/api/saved" + (q ? "?q=" + encodeURIComponent(q) : ""), viewerScope(session));
  const isRemoved = useUnsaved(session, saved.reload);
  const items = saved.items.filter(post => !isRemoved(post.id));
  const removedCount = saved.items.length - items.length;
  const total = typeof saved.data?.total === "number" ? Math.max(0, saved.data.total - removedCount) : undefined;
  const returnTo = routeReturnTo("/saved/", q ? "?q=" + encodeURIComponent(q) : "");
  function apply(next: string) { router.push(savedHref(next.trim())); }
  const nothingSaved = !q && !saved.loading && !saved.error && total === 0 && !saved.nextCursor;
  if (saved.loading && !saved.data) return <Loading text={q ? "Searching saved posts…" : "Opening saved posts…"} />;
  if (saved.error && !saved.data) return <Problem message={saved.error} retry={saved.reload} />;
  if (nothingSaved && !items.length) return <section className="ct-saved-empty">
    <h2>No saved posts yet</h2>
    <p>Use the bookmark on any post to keep it here for later.</p>
    <Link className="ct-button" href="/explore/">Discover posts</Link>
  </section>;
  return <>
    <div className="ct-ex-toolbar ct-saved-toolbar">
      <form role="search" aria-label="Search your saved posts" onSubmit={event => { event.preventDefault(); apply(draft); }}>
        <button type="submit" aria-label="Search saved posts"><Icon name="search" size={20} /></button>
        <input type="search" aria-label="Search saved posts" placeholder="Caption, name, place or #tag" value={draft} onChange={event => setDraft(event.target.value)} onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); setDraft(""); apply(""); } }} />
        {(q || draft) && <button type="button" aria-label="Clear saved search" onClick={() => { setDraft(""); apply(""); }}><Icon name="x" size={18} /></button>}
      </form>
      <span role="status">{total === undefined ? "" : total + (total === 1 ? " saved post" : " saved posts") + (q ? " match" : "")}</span>
    </div>
    {saved.error && <Problem message={saved.error} retry={saved.reload} />}
    {items.length ? <div className="ct-ex-grid">{items.map((post, index) => <ExploreTile key={post.id} post={post} first={index === 0} returnTo={returnTo} areaHref={name => "/explore/?area=" + encodeURIComponent(name)} />)}</div>
      : q ? <section className="ct-saved-empty"><h2>No saved posts match</h2><p>The search looks at captions, names, collections, places and hashtags.</p><button type="button" className="ct-button" onClick={() => { setDraft(""); apply(""); }}>Show all saved posts</button></section>
      : <p className="ct-saved-note">{saved.nextCursor ? "You removed every post on this page. More saved posts are below." : "You removed the last saved post on this page."}</p>}
    <MorePosts nextCursor={saved.nextCursor} more={saved.more} busy={saved.loading || saved.moreBusy} error={saved.moreError} count={items.length} label="Show more saved posts" />
    {/* M-095: shop items that share a word with what this person saved; nothing shows without 5 matches' worth of eligible items. */}
    {items.length > 0 && !q && <FeedShopRail context={[...new Set(items.flatMap(post => post.hashtags ?? []))]} />}
  </>;
}

export function ConnectedSaved() {
  const { session, status } = useSession();
  return <div className="ct-page ct-explore ct-saved">
    <header className="ct-saved-header">
      <h1>Saved</h1>
      <Link href="/explore/" className="ct-saved-explore"><Icon name="discover" size={18} />Explore posts</Link>
    </header>
    <p className="ct-saved-private">Private to {session ? session.account.displayName : "your account"}. Only you can see what you save.</p>
    {status === "loading" ? <Loading text="Opening your account…" />
      : !session ? <Suspense fallback={<Loading text="Opening sign-in…" />}><SavedSignIn /></Suspense>
      : <Suspense fallback={<Loading text="Opening saved posts…" />}><SavedList session={session} /></Suspense>}
    {status === "expired" && <p role="status">Sign in again to change your saved posts. This page stays available.</p>}
  </div>;
}
