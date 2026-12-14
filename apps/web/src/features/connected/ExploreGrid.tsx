"use client";
import { FeaturedMembers } from "./Featured";
import Link from "next/link";
import Icon from "@/components/Icon";
import { ShopSearchResults } from "./ShopRails";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { MediaItem, Page, Post, PublicPerson } from "./contracts";
import { feedDomains, styleClassificationAvailable, topicStyles } from "./domains";
import { collectionPath, postPath, profilePath, routeReturnTo, safeMediaUrl } from "./mode";
import { MorePosts, usePostPages } from "./post-pages";
import { tileImageUrl } from "./media-selection";
import { PostSaveButton, postExploreTitle } from "./PostActions";
import { useSession } from "./session";
import { viewerScope } from "./social-scope";
import { initials, Loading, Problem } from "./Shell";
import "./v10-explore.css";
import { CuratedBadge } from "./Curated";
import { useDataSaver } from "./data-saver";
import { viewable, withoutSponsored } from "./promotion-rules";

type ExplorePlace = { id: string; name: string; parentName?: string | null; countryCode: string };
/** A paid slot (M-058): labelled "Sponsored", with a signed token for its viewability beacon. */
type SponsoredSlot = { campaignId: string; token: string; promotedBy: { id: string; displayName: string } | null; viewability: { percent: number; ms: number }; post: Post };
type ExplorePage = Page<Post> & { people: PublicPerson[]; places?: ExplorePlace[]; styleAvailable?: boolean; sponsored?: SponsoredSlot[] };

const allStyles = "All styles";

function domainIdFromQuery(value: string | null) {
  if (!value || value === "hair") return "hair";
  return value;
}

function domainName(id: string) {
  return feedDomains.find(domain => domain.id === id)?.name ?? id;
}

function exploreHref(next: { q: string; area: string; domain: string }) {
  const params = new URLSearchParams();
  if (next.q) params.set("q", next.q);
  if (next.area) params.set("area", next.area);
  if (next.domain && next.domain !== "hair") params.set("domain", next.domain);
  const query = params.toString();
  return query ? "/explore/?" + query : "/explore/";
}

function clock(seconds: number) {
  const rounded = Math.max(0, Math.round(seconds));
  return Math.floor(rounded / 60) + ":" + String(rounded % 60).padStart(2, "0");
}

function visualOf(post: Post) {
  return post.media.find(item => item.kind === "image") ?? post.media.find(item => item.kind === "video");
}

function frameCopy(visual: MediaItem | undefined) {
  if (!visual) return "No photo with this post";
  if (visual.status === "failed") return "This photo is unavailable";
  if (visual.kind === "video" && visual.status === "ready") return "Video";
  return "Processing";
}

function ExploreFrame({ post, first }: { post: Post; first: boolean }) {
  const visual = visualOf(post);
  const readyImage = visual?.kind === "image" && visual.status === "ready" && visual.url ? visual : null;
  // v10 shows a clip's first frame. The server's still is a small image, so it shows even with Data Saver.
  const readyVideo = visual?.kind === "video" && visual.status === "ready" ? visual : null;
  const poster = readyVideo ? safeMediaUrl(readyVideo.posterUrl) : "";
  // Clips without a still yet fall back to the browser's own first frame. Data Saver keeps the quiet "Video" card instead.
  const lowData = useDataSaver();
  const videoSource = readyVideo && !poster && !lowData ? safeMediaUrl(readyVideo.url) : "";
  const width = readyImage?.width && readyImage.height ? readyImage.width : readyVideo?.posterWidth && readyVideo.posterHeight ? readyVideo.posterWidth : 4;
  const height = readyImage?.width && readyImage.height ? readyImage.height : readyVideo?.posterWidth && readyVideo.posterHeight ? readyVideo.posterHeight : 5;
  const narration = post.narration?.durationSeconds;
  return <span className="ct-ex-frame">
    {poster ? <img className="ct-ex-poster" src={poster} alt="" width={width} height={height} loading={first ? "eager" : "lazy"} decoding="async" /> : videoSource ? <video className="ct-ex-poster" src={videoSource + "#t=0.1"} muted playsInline preload="metadata" aria-hidden="true" tabIndex={-1} /> : readyImage ? <img src={safeMediaUrl(tileImageUrl(readyImage))} alt="" width={width} height={height} sizes="(max-width: 650px) 46vw, (max-width: 1100px) 30vw, 320px" loading={first ? "eager" : "lazy"} decoding="async" /> : <span className="ct-ex-state">{frameCopy(visual)}</span>}
    {(visual?.kind === "video" || typeof narration === "number") && <span className="ct-ex-media">
      {/* Each length sits beside its own label: a clip's length never borrows the voice note's. */}
      {visual?.kind === "video" && <span>Video{typeof visual.durationSeconds === "number" ? " " + clock(visual.durationSeconds) : ""}</span>}
      {typeof narration === "number" && <span>Voice {clock(narration)}</span>}
    </span>}
  </span>;
}

export function ExploreTile({ post, first, returnTo, areaHref }: { post: Post; first: boolean; returnTo: string; areaHref: (name: string) => string }) {
  const title = postExploreTitle(post);
  return <article className="ct-ex-tile" aria-label={title + " by " + post.author.displayName}>
    <div className="ct-ex-cover">
      <Link className="ct-ex-work" href={postPath(post.id)} aria-label={"Explore " + title}>
        <ExploreFrame post={post} first={first} />
        <h3>{title}</h3>
      </Link>
      <PostSaveButton post={post} returnTo={returnTo} className="ct-ex-save" />
    </div>
    <div className="ct-ex-credit">
      <Link href={profilePath(post.author.id)}><span className="ct-ex-initial" aria-hidden="true">{initials(post.author.displayName)}</span><span>{post.author.displayName}</span></Link>{post.author.curated && <CuratedBadge />}
      {post.place && <Link className="ct-ex-place" href={areaHref(post.place.name)}>{post.place.name}</Link>}
    </div>
    {post.collection && <Link className="ct-ex-collection" href={collectionPath(post.collection.id)}>{post.collection.name}</Link>}
  </article>;
}

/** Measurement beacons are plain same-origin posts: the signed slot token is their authority. */
function promotionEvent(kind: "impression" | "click", body: Record<string, unknown>) {
  try {
    void fetch("/api/promotion-events/" + kind, { method: "POST", credentials: "same-origin", keepalive: true, headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) }).catch(() => undefined);
  } catch { /* measuring never blocks the page */ }
}

/**
 * A sponsored result. Its impression counts only after it has been at least half visible
 * for one continuous second in a foreground tab; opening the post from it is a click.
 */
function SponsoredTile({ slot, returnTo, areaHref }: { slot: SponsoredSlot; returnTo: string; areaHref: (name: string) => string }) {
  const ref = useRef<HTMLElement>(null);
  const { post } = slot;
  const title = postExploreTitle(post);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    let timer: ReturnType<typeof setTimeout> | undefined, ratio = 0, sent = false;
    const prerendering = () => Boolean((document as Document & { prerendering?: boolean }).prerendering);
    const update = () => {
      clearTimeout(timer);
      if (sent || !viewable(ratio, slot.viewability.percent, document.hidden, prerendering())) return;
      timer = setTimeout(() => {
        if (sent || !viewable(ratio, slot.viewability.percent, document.hidden, prerendering())) return;
        sent = true;
        promotionEvent("impression", { token: slot.token, visible: document.visibilityState === "visible", prerendered: prerendering() });
      }, slot.viewability.ms);
    };
    const threshold = Math.min(1, Math.max(0.01, slot.viewability.percent / 100));
    const observer = new IntersectionObserver(([entry]) => { ratio = entry.isIntersecting ? entry.intersectionRatio : 0; update(); }, { threshold: [0, threshold] });
    observer.observe(node);
    document.addEventListener("visibilitychange", update);
    return () => { clearTimeout(timer); observer.disconnect(); document.removeEventListener("visibilitychange", update); };
  }, [slot.token, slot.viewability.percent, slot.viewability.ms]);
  return <article ref={ref} className="ct-ex-tile ct-ex-sponsored" aria-label={"Sponsored: " + title + " by " + post.author.displayName}>
    <div className="ct-ex-cover">
      <Link className="ct-ex-work" href={postPath(post.id)} aria-label={"Explore " + title + " (sponsored)"} onClick={() => promotionEvent("click", { token: slot.token })}>
        <ExploreFrame post={post} first={false} />
        <h3>{title}</h3>
      </Link>
      <PostSaveButton post={post} returnTo={returnTo} className="ct-ex-save" />
    </div>
    <p className="ct-ex-sponsored-label"><strong>Sponsored</strong>{slot.promotedBy && <span> · Promoted by <Link href={profilePath(slot.promotedBy.id)}>{slot.promotedBy.displayName}</Link></span>}</p>
    <div className="ct-ex-credit">
      <Link href={profilePath(post.author.id)}><span className="ct-ex-initial" aria-hidden="true">{initials(post.author.displayName)}</span><span>{post.author.displayName}</span></Link>{post.author.curated && <CuratedBadge />}
      {post.place && <Link className="ct-ex-place" href={areaHref(post.place.name)}>{post.place.name}</Link>}
    </div>
  </article>;
}

export function ConnectedExplore() {
  const router = useRouter();
  const search = useSearchParams();
  const { session, status } = useSession();
  const q = search.get("q") ?? "";
  const area = search.get("area") ?? "";
  const domain = domainIdFromQuery(search.get("domain"));
  const style = search.get("style") ?? "";
  const [draftQ, setDraftQ] = useState(q);
  const [draftArea, setDraftArea] = useState(area);
  const [draftDomain, setDraftDomain] = useState(domain);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { setDraftQ(q); }, [q]);
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (area) params.set("area", area);
  params.set("domain", domain);
  if (style) params.set("style", style);
  const result = usePostPages<ExplorePage>("/api/search?" + params.toString(), viewerScope(session));
  const returnTo = routeReturnTo("/explore/", search.toString() ? "?" + search.toString() : "");
  const places = result.data?.places ?? [];
  const placeOptions = places.some(place => place.name === area) || !area ? places : [{ id: area, name: area, countryCode: "" }, ...places];
  const filtered = Boolean(q || area || domain !== "hair" || style);
  const sponsored = result.data?.sponsored ?? [];
  // A sponsored post is not repeated in the organic results, on any loaded page.
  const organic = withoutSponsored(result.items, sponsored.map(slot => slot.post.id));
  const count = organic.length;
  function apply(next: { q: string; area: string; domain: string }) {
    router.push(exploreHref(next));
  }
  function areaHref(name: string) {
    return exploreHref({ q, area: name, domain });
  }
  return <div className="ct-page ct-explore">
    <header className="ct-ex-header">
      <h1 id="explore-title">Explore</h1>
      <nav aria-label="Discover more">
        <Link href="/makers/" aria-label="Find people">People</Link>
        <Link href="/collections/" aria-label="Browse collections">Collections</Link>
        <Link href="/community/">Community</Link>
        <Link href="/domains/" aria-label="Fields of inspiration"><span className="ct-ex-full-domain">Fields of inspiration</span><span className="ct-ex-short-domain">Domains</span></Link>
        <Link className="ct-ex-rankings" href="/rankings/">Rankings</Link>
      </nav>
    </header>
    <div className="ct-ex-toolbar">
      <form role="search" aria-label="Explore" onSubmit={event => { event.preventDefault(); apply({ q: draftQ.trim(), area, domain }); }}>
        <button type="submit" aria-label="Search posts"><Icon name="search" size={20} /></button>
        <input id="explore-search" type="search" name="q" aria-label="Search posts and people" placeholder="Caption, name or place" value={draftQ} onChange={event => setDraftQ(event.target.value)} onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); setDraftQ(""); apply({ q: "", area, domain }); } }} />
        {(q || draftQ) && <button type="button" aria-label="Clear search" onClick={() => { setDraftQ(""); apply({ q: "", area, domain }); }}><Icon name="x" size={18} /></button>}
      </form>
      <button type="button" className="ct-ex-filter" aria-haspopup="dialog" onClick={() => { setDraftArea(area); setDraftDomain(domain); dialog.current?.showModal(); }}>
        <Icon name="filter" size={18} /> Filters{(area || domain !== "hair") && <span>{Number(Boolean(area)) + Number(domain !== "hair")}</span>}
      </button>
    </div>
    {styleClassificationAvailable && <>
      <div className="ct-ex-styles" role="group" aria-label="Filter by style" aria-describedby="explore-style-note">
        {topicStyles.map(name => <button type="button" key={name} aria-pressed={name === allStyles && !style} disabled={name !== allStyles} title={name === allStyles ? undefined : "Style classification is not available yet"}>{name}</button>)}
      </div>
      <p id="explore-style-note">Style classification is not available yet. These choices do not filter posts.</p>
    </>}
    {style && result.data?.styleAvailable === false && <p role="status">Posts are not classified by style yet.</p>}
    {filtered && <div className="ct-ex-results">
      <span role="status">{result.loading && !result.data ? "Searching…" : (count + sponsored.length) + (count + sponsored.length === 1 ? " post" : " posts")}{domain !== "hair" ? " · " + (domain === "all" ? "All domains" : domainName(domain)) : ""}{q ? " matching “" + q + "”" : ""}{area ? " in " + area : ""}</span>
      <button type="button" onClick={() => apply({ q: "", area: "", domain: "hair" })}>Clear search and filters</button>
    </div>}
    {!q && <FeaturedMembers area={area} />}
    {result.loading && !result.data ? <Loading text={q || area ? "Searching…" : "Opening posts…"} /> : result.error ? <Problem message={result.error} retry={result.reload} /> : <>
      {sponsored.length > 0 && <section className="ct-ex-sponsored-row" aria-label="Sponsored posts"><div className="ct-ex-grid">{sponsored.map(slot => <SponsoredTile key={slot.campaignId} slot={slot} returnTo={returnTo} areaHref={areaHref} />)}</div></section>}
      {count ? <div className="ct-ex-grid">{organic.map((post, index) => <ExploreTile key={post.id} post={post} first={index === 0} returnTo={returnTo} areaHref={areaHref} />)}</div> : sponsored.length ? null : <div className="ct-ex-empty"><h2>{filtered ? "No matching posts" : "No published posts yet"}</h2><p>{filtered ? "Try another name, place or domain." : "Published posts will appear here."}</p>{filtered && <button type="button" onClick={() => apply({ q: "", area: "", domain: "hair" })}>Show all posts</button>}</div>}
      <MorePosts nextCursor={result.nextCursor} more={result.more} busy={result.loading || result.moreBusy} error={result.moreError} count={count + sponsored.length} label="Show more" />
    </>}
    {q && <ShopSearchResults query={q} />}
    {q && <section className="ct-ex-people"><h2>People</h2>
      {result.loading && !result.data ? null : result.data?.people.length ? <div className="ct-profile-links">{result.data.people.map(person => <Link key={person.id} href={profilePath(person.id)}><strong>{person.displayName}</strong><span>Published posts</span></Link>)}</div> : <p>No published accounts match.</p>}
    </section>}
    <dialog className="ma-dialog ct-ex-filter-dialog" ref={dialog} aria-labelledby="explore-filter-title" onClick={event => { if (event.target === dialog.current) dialog.current?.close(); }}>
      <div className="dialog-pad">
        <button type="button" className="close-dialog" aria-label="Close filters" onClick={() => dialog.current?.close()}><Icon name="x" /></button>
        <h2 id="explore-filter-title">Filter posts</h2>
        <label className="select-label">Content domain<select value={draftDomain} onChange={event => setDraftDomain(event.target.value)}>{feedDomains.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}<option value="all">All domains</option></select></label>
        <label className="select-label">Post location<select value={draftArea} onChange={event => setDraftArea(event.target.value)}><option value="">All locations</option>{placeOptions.map(place => <option key={place.id} value={place.name}>{place.parentName ? place.name + " · " + place.parentName : place.name}</option>)}</select></label>
        <button type="button" className="solid-control" onClick={() => { apply({ q: draftQ.trim(), area: draftArea, domain: draftDomain }); dialog.current?.close(); }}>Apply filters</button>
      </div>
    </dialog>
    {status === "expired" && <p role="status">Sign in again to save posts. This page stays available.</p>}
  </div>;
}
