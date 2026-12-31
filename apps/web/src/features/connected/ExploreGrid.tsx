"use client";
import { useEarlyText } from "./early-text";
import { FeaturedMembers } from "./Featured";
import { PlaceField } from "./PickField";
import { countText, resultCounts, resultOrder } from "./pick-options";
import Link from "next/link";
import Icon from "@/components/Icon";
import { ShopSearchResults } from "./ShopRails";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { MediaItem, Offering, Page, Post, PublicPerson } from "./contracts";
import { allStyles, feedDomains, styleCategories, topicStyles } from "./domains";
import { exploreHref, type ExploreSearch } from "./explore-href";
import { collectionPath, postPath, profilePath, routeReturnTo, safeMediaUrl } from "./mode";
import { MorePosts, usePostPages } from "./post-pages";
import { tileImageUrl } from "./media-selection";
import { exploreChoice, explorePath } from "./page-paths";
import { PostSaveButton, postExploreTitle } from "./PostActions";
import { useSession } from "./session";
import { viewerScope } from "./social-scope";
import { initials, Loading, Problem } from "./Shell";
import "./v10-explore.css";
import { CuratedBadge } from "./Curated";
import { useDataSaver } from "./data-saver";
import { exploreResults } from "./promotion-rules";
import { formatPrice } from "./offer-price";
import { BookButton, BookingOptions, offeringDuration } from "./bookings-shared";
import { SponsorBand, SponsoredLabel, interleave } from "./ads";
import { widerHref, widerLabel, type WiderSearch } from "./explore-wider";
import { OfferLine } from "./OfferLine";
import { promotionEvent, useViewabilityBeacon } from "./promotion-beacon";

type ExplorePlace = { id: string; name: string; parentName?: string | null; countryCode: string };
/** A paid slot (M-058): labelled "Sponsored", with a signed token for its viewability beacon. */
type SponsoredSlot = { campaignId: string; token: string; promotedBy: { id: string; displayName: string } | null; viewability: { percent: number; ms: number }; post: Post };
/** M-168, M-171: services that match the words, the place asked for when results come from around it, and the place that had nothing in or near it. EA-239: the same search in the whole country, when that finds something. M-173: what was changed to find something, and the filters in force, also when read from the words. */
type ExplorePage = Page<Post> & { services?: Offering[]; nearby?: { place: string; withinKm?: number }; nothingNear?: { place: string; withinKm?: number }; wider?: WiderSearch; note?: { corrected?: string; leftOut?: string[] }; filters?: { maxPrice: number | null; homeVisits: boolean }; people: PublicPerson[]; /** M-223: the words are somebody's name. */ peopleFirst?: boolean; places?: ExplorePlace[]; styleAvailable?: boolean; sponsored?: SponsoredSlot[]; sponsoredEvery?: number };
/** The style category a search names, for its sponsor band (M-132): the style filter, or a search for exactly that style. */
const categoryOf = (style: string, q: string) => styleCategories.find(name => name.toLowerCase() === style.trim().toLowerCase() || name.toLowerCase() === q.trim().replace(/^#/, "").toLowerCase()) ?? "";

function domainName(id: string) {
  return feedDomains.find(domain => domain.id === id)?.name ?? id;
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

/** Photos in the first row on a phone. They load at once; one that waits for the page's styles arrives a second later. */
export const FIRST_ROW = 2;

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
    {poster ? <img className="ct-ex-poster" src={poster} alt="" width={width} height={height} loading={first ? "eager" : "lazy"} fetchPriority={first ? "high" : undefined} decoding="async" /> : videoSource ? <video className="ct-ex-poster" src={videoSource + "#t=0.1"} muted playsInline preload="metadata" aria-hidden="true" tabIndex={-1} /> : readyImage ? <img src={safeMediaUrl(tileImageUrl(readyImage))} alt="" width={width} height={height} sizes="(max-width: 650px) 46vw, (max-width: 1100px) 30vw, 320px" loading={first ? "eager" : "lazy"} fetchPriority={first ? "high" : undefined} decoding="async" /> : <span className="ct-ex-state">{frameCopy(visual)}</span>}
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
      <Link className="ct-ex-work" href={postPath(post)} aria-label={"Explore " + title}>
        <ExploreFrame post={post} first={first} />
        <h3>{title}</h3>
      </Link>
      <PostSaveButton post={post} returnTo={returnTo} className="ct-ex-save" />
    </div>
    <div className="ct-ex-credit">
      <Link href={profilePath(post.author)}><span className="ct-ex-initial" aria-hidden="true">{initials(post.author.displayName)}</span><span>{post.author.displayName}</span></Link>{post.author.curated && <CuratedBadge />}
      {post.place && <Link className="ct-ex-place" href={areaHref(post.place.name)}>{post.place.name}</Link>}
    </div>
    {post.collection && <Link className="ct-ex-collection" href={collectionPath(post.collection.id)}>{post.collection.name}</Link>}
  </article>;
}

/**
 * A sponsored result. Its impression counts only after it has been at least half visible
 * for one continuous second in a foreground tab; opening the post, or its service or product
 * (M-220), from it is a click, as between Feed posts.
 */
function SponsoredTile({ slot, returnTo, areaHref }: { slot: SponsoredSlot; returnTo: string; areaHref: (name: string) => string }) {
  const ref = useViewabilityBeacon<HTMLElement>(slot.token, slot.viewability);
  const { post } = slot;
  const title = postExploreTitle(post);
  return <article ref={ref} className="ct-ex-tile ct-ex-sponsored" aria-label={"Sponsored: " + title + " by " + post.author.displayName}>
    <div className="ct-ex-cover">
      <Link className="ct-ex-work" href={postPath(post)} aria-label={"Explore " + title + " (sponsored)"} onClick={() => promotionEvent("click", { token: slot.token })}>
        <ExploreFrame post={post} first={false} />
        <h3>{title}</h3>
      </Link>
      <PostSaveButton post={post} returnTo={returnTo} className="ct-ex-save" />
    </div>
    <p className="ct-ex-sponsored-label"><SponsoredLabel search by={slot.promotedBy?.displayName ?? post.author.displayName} byHref={profilePath(slot.promotedBy?.id ?? post.author.id)} />{slot.promotedBy && <span> · Promoted by <Link href={profilePath(slot.promotedBy.id)}>{slot.promotedBy.displayName}</Link></span>}</p>
    <div className="ct-ex-credit">
      <Link href={profilePath(post.author)}><span className="ct-ex-initial" aria-hidden="true">{initials(post.author.displayName)}</span><span>{post.author.displayName}</span></Link>{post.author.curated && <CuratedBadge />}
      {post.place && <Link className="ct-ex-place" href={areaHref(post.place.name)}>{post.place.name}</Link>}
    </div>
    {post.attached && <div onClickCapture={event => { if (event.target instanceof Element && event.target.closest(".ct-offer-line")) promotionEvent("click", { token: slot.token }); }}><OfferLine post={post} offering={post.attached} inFeed /></div>}
  </article>;
}

/** Services that match a search (M-168): what, who, where and how much, with the next step on the card. */
function ServiceResults({ services }: { services: Offering[] }) {
  if (!services.length) return null;
  return <section className="ct-ex-services" aria-labelledby="explore-services"><h2 id="explore-services">Services <span>{countText("services", services.length)}</span></h2>
    <BookingOptions offerings={services}><ul>{services.map(service => {
      const image = service.media.find(item => item.kind === "image" && item.status === "ready" && item.url);
      const places = [...new Set([service.place, ...service.serviceAreas].map(place => place.name))];
      const offers = profilePath(service.owner) + "#products";
      return <li key={service.id}>
        {image ? <img src={safeMediaUrl(tileImageUrl(image))} alt="" width={72} height={72} loading="lazy" decoding="async" /> : <span className="ct-ex-service-blank" aria-hidden="true">{initials(service.owner.displayName)}</span>}
        <div><h3><Link href={offers}>{service.name}</Link></h3>
          <p>{service.owner.displayName} · {places.slice(0, 3).join(", ")}{places.length > 3 ? ` and ${places.length - 3} more` : ""}</p>
          {(service.price || service.durationMinutes) && <p>{service.price ? "From " + formatPrice(service.price) : ""}{service.price && service.durationMinutes ? " · " : ""}{service.durationMinutes ? "about " + offeringDuration(service.durationMinutes) : ""}</p>}
          {service.homeVisits && <p className="ct-ex-home">Comes to you</p>}
          <BookButton offering={service} />
        </div>
      </li>; })}</ul></BookingOptions>
  </section>;
}

/** How many people show above the other results before "Show all". */
const FIRST_PEOPLE = 4;

/** People the words name, or who made what was found (M-223). */
function PeopleResults({ people, short }: { people: PublicPerson[]; /** Above the other results: a few, then the rest on request. */ short: boolean }) {
  const [all, setAll] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  if (!people.length) return null;
  const shown = short && !all ? people.slice(0, FIRST_PEOPLE) : people;
  return <section className={"ct-ex-people" + (short ? " is-first" : "")} aria-labelledby="explore-people"><h2 id="explore-people">People <span>{countText("people", people.length)}</span></h2>
    <div className="ct-profile-links" ref={list}>{shown.map(person => <Link key={person.id} href={profilePath(person)}><strong>{person.displayName}</strong><span>{person.handle ? "@" + person.handle : "Published posts"}</span></Link>)}</div>
    {shown.length < people.length && <button type="button" onClick={() => { setAll(true); requestAnimationFrame(() => list.current?.querySelectorAll("a")[FIRST_PEOPLE]?.focus()); }}>Show all {people.length} people</button>}
  </section>;
}

export function ConnectedExplore() {
  const router = useRouter();
  const search = useSearchParams();
  const { session, status } = useSession();
  const { q, area, domain, style: chosenStyle, maxPrice, home } = exploreChoice(search);
  const [draftQ, setDraftQ] = useState(q);
  const [draftArea, setDraftArea] = useState(area);
  // Words left in the place field without a choice. The search reads a place by any of its names, so they still count.
  const [typedArea, setTypedArea] = useState("");
  const [opened, setOpened] = useState(0);
  const [draftDomain, setDraftDomain] = useState(domain);
  const [draftPrice, setDraftPrice] = useState(maxPrice);
  const [draftHome, setDraftHome] = useState(home);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { setDraftQ(q); }, [q]);
  const box = useEarlyText(setDraftQ);
  const result = usePostPages<ExplorePage>(explorePath({ q, area, domain, style: chosenStyle, maxPrice, home }), viewerScope(session));
  const returnTo = routeReturnTo("/explore/", search.toString() ? "?" + search.toString() : "");
  const places = result.data?.places ?? [];
  const filtered = Boolean(q || area || domain !== "hair" || chosenStyle || maxPrice || home);
  const filterCount = [area, domain !== "hair", maxPrice, home].filter(Boolean).length;
  // A sponsored post is not repeated in the organic results, on any loaded page.
  const { organic, sponsored } = exploreResults(result.items, result.data?.sponsored ?? []);
  const count = organic.length;
  const services = result.data?.services ?? [];
  const people = result.data?.people ?? [];
  const peopleFirst = result.data?.peopleFirst === true;
  const note = result.data?.note;
  // The price and the visit in force: chosen here, or read from the words ("home service under 200 cedis").
  const terms = [result.data?.filters?.maxPrice ? "up to GHS " + result.data.filters.maxPrice.toLocaleString("en-GB") : "", result.data?.filters?.homeVisits ? "comes to you" : ""].filter(Boolean);
  const nearby = result.data?.nearby;
  const nothingNear = result.data?.nothingNear;
  const wider = result.data?.wider;
  // M-132: paid results sit among organic ones, never first (and not at all without organic ones).
  const tiles = interleave(organic, sponsored, result.data?.sponsoredEvery ?? 6);
  const placedSponsored = tiles.filter(tile => tile.kind === "sponsored").length;
  const category = categoryOf(chosenStyle, q);
  function apply(next: ExploreSearch) {
    router.push(exploreHref({ style: chosenStyle, maxPrice, home, ...next }));
  }
  function areaHref(name: string) {
    return exploreHref({ q, area: name, domain, style: chosenStyle, maxPrice, home });
  }
  return <div className="ct-page ct-explore">
    <header className="ct-ex-header">
      <h1 id="explore-title">Explore</h1>
      <nav aria-label="Discover more">
        <Link href="/people/" aria-label="Find people">People</Link>
        <Link href="/collections/" aria-label="Browse collections">Collections</Link>
        <Link href="/domains/" aria-label="Fields of inspiration"><span className="ct-ex-full-domain">Fields of inspiration</span><span className="ct-ex-short-domain">Fields</span></Link>
        <Link className="ct-ex-rankings" href="/rankings/">Rankings</Link>
      </nav>
    </header>
    <div className="ct-ex-toolbar">
      <form role="search" aria-label="Explore" onSubmit={event => {
        event.preventDefault();
        apply({ q: (box.current?.value ?? draftQ).trim(), area, domain });
      }}>
        <button type="submit" aria-label="Search posts"><Icon name="search" size={20} /></button>
        <input ref={box} id="explore-search" type="search" name="q" aria-label="Search posts, services and people" placeholder="Style and place, name or @handle" value={draftQ} onChange={event => setDraftQ(event.target.value)} onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); setDraftQ(""); apply({ q: "", area, domain }); } }} />
        {(q || draftQ) && <button type="button" aria-label="Clear search" onClick={() => { setDraftQ(""); box.current?.focus(); apply({ q: "", area, domain }); }}><Icon name="x" size={18} /></button>}
      </form>
      <button type="button" className="ct-ex-filter" aria-haspopup="dialog" onClick={() => { setOpened(times => times + 1); setTypedArea(""); setDraftArea(area); setDraftDomain(domain); setDraftPrice(maxPrice); setDraftHome(home); dialog.current?.showModal(); }}>
        <Icon name="filter" size={18} /> Filters{filterCount > 0 && <span>{filterCount}</span>}
      </button>
    </div>
    {domain === "hair" && <div className="ct-ex-styles" role="group" aria-label="Filter by style">
      {topicStyles.map(name => <button type="button" key={name} aria-pressed={name === (chosenStyle || allStyles)} onClick={() => apply({ q, area, domain, style: name === allStyles ? "" : name })}>{name}</button>)}
    </div>}
    {filtered && <div className="ct-ex-results">
      <span role="status">{result.loading && !result.data ? "Searching…" : resultCounts({ people: q ? people.length : 0, services: services.length, posts: count + placedSponsored, morePosts: Boolean(result.nextCursor) }, resultOrder(peopleFirst))}{domain !== "hair" ? " · " + (domain === "all" ? "All domains" : domainName(domain)) : ""}{q ? (nearby ? " near “" : " matching “") + q + "”" : ""}{chosenStyle ? " · " + chosenStyle : ""}{area ? " in " + area : ""}{terms.map(term => " · " + term)}</span>
      <button type="button" onClick={() => apply({ q: "", area: "", domain: "hair", style: "", maxPrice: "", home: false })}>Clear search and filters</button>
    </div>}
    {category ? <SponsorBand page="category" scope={category} area={area} /> : domain !== "all" && !q && <SponsorBand page="hub" scope={domain} area={area} />}
    {!q && <FeaturedMembers area={area} />}
    {note && <p className="ct-ex-nearby" role="status">{note.corrected ? <>Showing results for “{note.corrected}”. </> : null}{note.leftOut?.length ? <>Nothing had all of these words, so {note.leftOut.map((part, index) => <span key={part}>{index ? (index === note.leftOut!.length - 1 ? " and " : ", ") : ""}“{part}”</span>)} {note.leftOut.length === 1 ? "was" : "were"} left out.</> : null}</p>}
    {nearby && <p className="ct-ex-nearby">No match in {nearby.place} yet. These are from {nearby.withinKm ? `within about ${nearby.withinKm} km` : "places nearby"}.</p>}
    {q && peopleFirst && <PeopleResults key={q} people={people} short />}
    <ServiceResults services={services} />
    {result.loading && !result.data ? <Loading text={q || area ? "Searching…" : "Opening posts…"} /> : result.error ? <Problem message={result.error} retry={result.reload} /> : <>
      {count > 0 && <h2 className={filtered ? "ct-ex-posts" : "ma-social-sr"}>Posts{filtered && <span> {countText("posts", count + placedSponsored, Boolean(result.nextCursor))}</span>}</h2>}
      {count ? <div className="ct-ex-grid">{tiles.map((tile, index) => tile.kind === "organic"
        ? <ExploreTile key={tile.item.id} post={tile.item} first={index < FIRST_ROW} returnTo={returnTo} areaHref={areaHref} />
        : <SponsoredTile key={"ad-" + tile.item.campaignId} slot={tile.item} returnTo={returnTo} areaHref={areaHref} />)}</div> : services.length || (q && people.length && !nothingNear && !wider && !area && !chosenStyle && !maxPrice && !home) ? null : <div className="ct-ex-empty"><h2>{nothingNear ? `No match in ${nothingNear.withinKm ? "or near " : ""}${nothingNear.place} yet` : filtered ? "No matching posts" : "No published posts yet"}</h2><p>{maxPrice || home ? "Few makers have added a price or home visits yet. Search without them to see more." : nothingNear?.withinKm ? `We looked up to about ${nothingNear.withinKm} km around it. Try another style or a bigger town.` : filtered ? "Try fewer words, another style or a nearby place." : "Published posts will appear here."}</p>{wider && <button type="button" className="ct-ex-wider" onClick={() => router.push(widerHref(wider, { style: chosenStyle, domain, filters: result.data?.filters }))}>{widerLabel(wider, chosenStyle)}</button>}{(maxPrice || home) && <button type="button" onClick={() => apply({ q, area, domain, maxPrice: "", home: false })}>Search without price and visits</button>}{filtered && <button type="button" onClick={() => apply({ q: "", area: "", domain: "hair", style: "", maxPrice: "", home: false })}>Show all posts</button>}</div>}
      <MorePosts nextCursor={result.nextCursor} more={result.more} busy={result.loading || result.moreBusy} error={result.moreError} count={count + placedSponsored} label="Show more" />
    </>}
    {q && <ShopSearchResults query={q} />}
    {q && !peopleFirst && <PeopleResults key={q} people={people} short={false} />}
    <dialog className="ma-dialog ct-ex-filter-dialog" ref={dialog} aria-labelledby="explore-filter-title" onClick={event => { if (event.target === dialog.current) dialog.current?.close(); }}>
      <div className="dialog-pad">
        <button type="button" className="close-dialog" aria-label="Close filters" onClick={() => dialog.current?.close()}><Icon name="x" /></button>
        <h2 id="explore-filter-title">Filter posts</h2>
        <label className="select-label">Content domain<select value={draftDomain} onChange={event => setDraftDomain(event.target.value)}>{feedDomains.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}<option value="all">All domains</option></select></label>
        <PlaceField key={opened} towns value={draftArea ? { id: places.find(place => place.name === draftArea)?.id ?? draftArea, name: draftArea } : null} known={places.map(place => ({ ...place, parentName: place.parentName ?? undefined }))} onChoose={place => setDraftArea(place?.name ?? "")} onLeave={setTypedArea} />
        <label className="select-label">Highest price, GHS<input inputMode="numeric" maxLength={7} placeholder="Any price" value={draftPrice} onChange={event => setDraftPrice(event.target.value.replace(/\D/g, "").replace(/^0+/, ""))} /></label>
        <label className="ct-check"><input type="checkbox" checked={draftHome} onChange={event => setDraftHome(event.target.checked)} /><span>Comes to me (home visits)</span></label>
        <button type="button" className="solid-control" onClick={() => { apply({ q: draftQ.trim(), area: typedArea || draftArea, domain: draftDomain, maxPrice: draftPrice, home: draftHome }); dialog.current?.close(); }}>Apply filters</button>
      </div>
    </dialog>
    {status === "expired" && <p role="status">Sign in again to save posts. This page stays available.</p>}
  </div>;
}
