"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useRef, useState, type FormEvent, type ReactNode, type TouchEvent } from "react";
import Icon from "@/components/Icon";
import { api, errorText } from "./api";
import { carryFirstPage, feedPosts } from "./feed-page";
import type { FeedPage, Place, Post, PublicPerson } from "./contracts";
import { allStyles, feedDomains, topicStyles, topicTags } from "./domains";
import { canAsk } from "./ask-look";
import { FirstScreen, useFirstScreen } from "./FirstScreen";
import { postPhotoPath, slideGesture, slideIndex, tileImageUrl, visualCountLabel, visualItemLabel, visualMedia } from "./media-selection";
import { collectionPath, feedRequest, postPath, profilePath, safeMediaUrl } from "./mode";
import { PublicNarration } from "./NarrationPlayer";
import { OfferLine, OthersLine } from "./OfferLine";
import { FollowControl, PostActions, signInHere } from "./PostActions";
import { MediaCarousel } from "./PostMedia";
import { setDataSaver, useDataSaver } from "./data-saver";
import { useCarriedScope, useResource } from "./resource";
import { useFeedSponsored, type SponsoredSlot } from "./FeedRail";
import { promotionEvent, useViewabilityBeacon } from "./promotion-beacon";
import { SponsoredLabel } from "./ads";
import { useSession } from "./session";
import { isCurrentSocialScope, socialEventDetail, viewerScope } from "./social-scope";
import { initials, Loading, Problem } from "./Shell";
import "./v10-feed.css";
import "./v10-facets.css";
import "./v10-post-media.css";
import "./v10-social.css";
import { CuratedBadge } from "./Curated";
import { FeaturedMembers } from "./Featured";
import { FeedShopRail } from "./ShopRails";
import { FeedRail } from "./FeedRail";
import { InterestsCard } from "./Interests";
import { InviteNudge } from "./InviteFriends";
import { contextStems, feedGroupAfter, feedGroupEvery } from "./shop-helpers";
import { useCatalog } from "./shop-catalog";
import { PostSafety } from "./Safety";
import { useFocusReturn } from "./focus-return";
import { PersonField, PlaceField } from "./PickField";
import type { PickOption } from "./pick-options";


function regionName(code: string) {
  try { return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? ""; }
  catch { return ""; }
}

function postedOn(value?: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(date);
}

function captionTags(caption: string) {
  return [...caption.matchAll(/#([\p{L}\p{N}_]+)/gu)].map(match => match[1].toLowerCase());
}

function FeedMedia({ post, index, setIndex, priority }: { post: Post; index: number; setIndex: (value: number) => void; priority: boolean }) {
  const visual = visualMedia(post.media);
  if (!visual.length) return null;
  return <MediaCarousel items={visual} index={index} onIndex={setIndex} authorName={post.author.displayName} title={post.caption.split(/\n/u)[0].trim() || "this post"} priority={priority} postHref={postPhotoPath(post, index)} />;
}

/**
 * The latest comment and a reply box, inside the card. The composer opens in place under
 * the preview (never a popup), and "View all" goes to the full thread on the post page.
 */
function FeedConversation({ post }: { post: Post }) {
  const { session } = useSession();
  const authority = useRef(session);
  authority.current = session;
  const scope = viewerScope(session);
  const request = useRef<{ payload: string; id: string } | null>(null);
  const active = useRef<AbortController | null>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const [open, setOpen] = useState(false);
  const { trigger, close } = useFocusReturn(setOpen);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [posted, setPosted] = useState("");
  const comment = post.latestComment;
  // The reply target is fixed when the composer opens, so a feed refresh while typing
  // cannot silently move the reply to a different comment.
  const [target, setTarget] = useState<Post["latestComment"] | null>(null);
  useEffect(() => {
    request.current = null;
    setBody(""); setIssue(""); setBusy(false); setTarget(null); setOpen(false); setPosted("");
    return () => { active.current?.abort(); active.current = null; };
  }, [scope, post.id]);
  useEffect(() => { if (open) editor.current?.focus({ preventScroll: true }); }, [open, target]);
  function start(reply: boolean) {
    if (!session) { signInHere(); return; }
    if (!open || busy) { setTarget(reply ? comment ?? null : null); setIssue(""); }
    setPosted(""); setOpen(true);
  }
  async function send(event: FormEvent) {
    event.preventDefault();
    if (!session) { signInHere(); return; }
    const value = { message: body.trim(), ...(target ? { parentId: target.id } : {}) };
    if (!value.message || busy || active.current) return;
    const payload = JSON.stringify(value);
    if (request.current?.payload !== payload) request.current = { payload, id: crypto.randomUUID() };
    const controller = new AbortController();
    active.current = controller;
    const current = () => !controller.signal.aborted && active.current === controller && isCurrentSocialScope(scope, authority.current);
    setBusy(true); setIssue("");
    try {
      await api("/api/posts/" + encodeURIComponent(post.id) + "/comments", { method: "POST", csrfToken: session.csrfToken, signal: controller.signal, body: { ...value, clientRequestId: request.current.id } });
      if (!current()) return;
      request.current = null;
      setBody(""); setOpen(false); setPosted(target ? "Your reply is posted." : "Your comment is posted.");
      window.dispatchEvent(new CustomEvent("matlao:comment", { detail: { scope, postId: post.id } }));
    } catch (error) { if (current()) setIssue(errorText(error)); }
    finally {
      if (current()) setBusy(false);
      if (active.current === controller) active.current = null;
    }
  }
  const composerId = "feed-compose-" + post.id;
  const count = post.commentCount ?? 0;
  // The way into the post, in words, on every card (M-220).
  const intoPost = <Link className="ct-feed-all-comments" href={postPath(post) + (count > 1 ? "#comments" : "")}>{count > 1 ? "View all " + count + " comments" : "View post"}<span className="ma-social-sr"> by {post.author.displayName}</span></Link>;
  return <div className="ct-feed-conversation">
    <div className="ma-preview">
      {comment && <div className="ma-preview-note"><b className="ac-monogram" aria-hidden="true">{initials(comment.displayName).slice(0, 1)}</b><p><strong>{comment.displayName}</strong> {comment.body}</p></div>}
      {!open && <button ref={trigger} className="ma-preview-link" type="button" aria-expanded={false} aria-controls={composerId} onClick={() => start(Boolean(comment))}>
        {comment ? "Reply…" : "Add a comment…"}
        <span className="ma-social-sr">{comment ? " to " + comment.displayName : ""} on {post.caption || "this post"}</span>
      </button>}
      {!open && !comment && intoPost}
    </div>
    {!open && comment && intoPost}
    {open && <form id={composerId} className="ma-comment-compose ct-feed-compose" onSubmit={event => void send(event)} onKeyDown={event => { if (event.key === "Escape" && !busy) close(); }}>
      {target && <div className="ma-reply-target">Replying to {target.displayName}<button type="button" disabled={busy} onClick={() => { setTarget(null); editor.current?.focus(); }}>Comment instead</button></div>}
      <label className="ma-comment-field"><span className="ma-social-sr">{target ? "Write a reply to " + target.displayName : "Write a comment"}</span><textarea ref={editor} value={body} onChange={event => setBody(event.target.value)} rows={2} maxLength={2000} placeholder={target ? "Write a reply…" : "Add a comment…"} required disabled={busy} /></label>
      <div className="ma-compose-foot">
        <button type="button" className="ct-feed-cancel" disabled={busy} onClick={() => { close(); setIssue(""); }}>Cancel</button>
        <button className="ma-post-comment" type="submit" disabled={busy || !body.trim()}>{busy ? "Posting…" : target ? "Post reply" : "Post comment"}</button>
      </div>
      {issue && <p className="ma-comment-error" role="alert">{issue}</p>}
    </form>}
    <span className={posted ? "ma-social-feedback" : "ma-social-sr"} role="status" aria-live="polite">{posted}{posted && <> <Link href={postPath(post) + "#comments"}>See the conversation</Link></>}</span>
  </div>;
}

/** Owner, 13 Dec 19:12: photos stay viewable in the card; a tap on the card's own space opens the post page. */
const cardControls = "a, button, input, textarea, select, label, summary, details, dialog, video, audio, form, [role='button'], [role='switch'], .sf-media, .sf-movie, .mv-player, .ac-report, .ct-feed-conversation";
export function openFromCard(target: EventTarget | null, card: Element) {
  if (!(target instanceof Element) || !card.contains(target)) return false;
  if (target.closest(cardControls)) return false;
  return !(window.getSelection()?.toString());
}

export function ConnectedPostCard({ post, priority = false, label }: { post: Post; priority?: boolean; label?: ReactNode }) {
  const router = useRouter();
  const { session } = useSession();
  // Only a true tap opens the post: a press that moved (a scroll, swipe or drag) never does.
  const press = useRef<{ x: number; y: number } | null>(null);
  const [photo, setPhoto] = useState(0);
  const [blocked, setBlockedCard] = useState(false);
  const visual = visualMedia(post.media);
  const selected = visual[photo] ?? visual[0];
  const place = [post.place?.name, post.place ? regionName(post.place.countryCode) : ""].filter(Boolean).join(", ");
  const when = postedOn(post.publishedAt ?? post.createdAt);
  const tag = captionTags(post.caption)[0];
  if (blocked) return <p className="ct-safety-gone" role="status">You blocked {post.author.displayName}. Their posts and comments are hidden. <a className="ct-text-link" href="/account/#blocked">Manage blocked accounts</a></p>;
  // experience-ok: a pointer shortcut only; keyboard users open the post with the date and caption links inside the card.
  return <article id={"post-" + post.id} className="sf-post sf-feature ct-card-open" aria-label={(post.caption || "Post") + " posted by " + post.author.displayName} onPointerDown={event => { press.current = event.isPrimary ? { x: event.clientX, y: event.clientY } : null; }}
    onPointerCancel={() => { press.current = null; }}
    onClick={event => {
      const start = press.current; press.current = null;
      if (!start || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10) return;
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
      if (openFromCard(event.target, event.currentTarget)) router.push(postPhotoPath(post, photo)); }}>
    <header className="sf-post-head">
      <Link href={profilePath(post.author)} aria-label={"Open " + post.author.displayName + "’s profile"}><span className="sf-avatar" aria-hidden="true">{initials(post.author.displayName)}</span></Link>
      <div className="sf-post-by">
        <Link href={profilePath(post.author)}>{post.author.displayName}</Link>{post.author.curated && <> <CuratedBadge /></>}
        <div>
          {place && <span>{place}</span>}
          {place && when && <span>·</span>}
          {when && <Link href={postPhotoPath(post, photo)} aria-label={"Open post from " + when}>{when}</Link>}
          {label && <><span>·</span>{label}</>}
        </div>
      </div>
      <FollowControl accountId={post.author.id} name={post.author.displayName} following={Boolean(post.authorFollowed)} />
    </header>
    <div className={selected?.kind === "video" ? "sf-watch" : "sf-listen"}>
      <FeedMedia post={post} index={photo} setIndex={setPhoto} priority={priority} />
      <PublicNarration post={post} />
    </div>
    <div className="sf-post-copy">
      <PostActions post={post} photoIndex={photo} more={<PostSafety compact postId={post.id} author={post.author} title={post.caption || "this post"} onBlocked={() => setBlockedCard(true)} />} />
      {(post.title || post.caption) && <p className="sf-caption"><Link href={profilePath(post.author)}>{post.author.displayName}</Link> <Link className="ct-caption-open" href={postPhotoPath(post, photo)}>{post.title ? post.title + (post.caption ? " · " + post.caption : "") : post.caption}</Link></p>}
      {post.stylingCredit && <p className="sf-credit">Credit · <strong>{post.stylingCredit}</strong></p>}
      <div className="sf-post-links">
        {post.collection && <Link className="sf-collection" href={collectionPath(post.collection.id)}><Icon name="collection" size={15} />{post.collection.name}</Link>}
        {tag && <Link className="sf-hashtag" href={"/explore/?q=" + encodeURIComponent("#" + tag)}>#{tag}</Link>}
        {canAsk(post) && post.ownOfferingKind !== "service" && session?.account.id !== post.author.id && !session?.account.managed && <Link className="sf-ask" href={postPath(post) + "#ask"}>Ask for this look<span className="sf-sr">: {post.caption || "this post"}</span></Link>}
      </div>
      <FeedConversation post={post} />
      {post.attached && <OfferLine post={post} offering={post.attached} photoIndex={photo} inFeed />}
      <OthersLine post={post} />
    </div>
  </article>;
}

/** A paid post between Feed posts: the ordinary post card, labelled Sponsored. */
export function InlineSponsored({ slot }: { slot: SponsoredSlot }) {
  const ref = useViewabilityBeacon<HTMLDivElement>(slot.token, slot.viewability);
  return <div ref={ref} className="ad-native" onClickCapture={event => { if (event.target instanceof Element && event.target.closest("a")) promotionEvent("click", { token: slot.token }); }}>
    <ConnectedPostCard post={slot.post} label={<SponsoredLabel by={slot.promotedBy?.displayName ?? slot.post.author.displayName} byHref={profilePath(slot.promotedBy?.id ?? slot.post.author.id)} />} />
  </div>;
}

function Results({ request, page, loading, error, reload, mode, followingCount, style, reset, narrowed }: {
  request: string; page: FeedPage | null; loading: boolean; error: string; reload: () => void;
  mode: "discover" | "following" | "surprise"; followingCount: number; style: string; reset: () => void;
  /** A filter, person or a tab other than For you is narrowing the feed (M-136: an empty unfiltered feed must not blame filters). */
  narrowed: boolean;
}) {
  const catalog = useCatalog();
  const { session, status } = useSession();
  const scope = viewerScope(session);
  const [extra, setExtra] = useState<Post[]>([]);
  const [cursor, setCursor] = useState<string | null | undefined>(undefined);
  const [moreError, setMoreError] = useState("");
  const [loadingMore, setLoadingMore] = useState(false);
  const active = useRef<AbortController | null>(null);
  // EA-049: a follow or comment refreshes only the first page. Posts opened with "Show more
  // posts" stay, with their cursor, so the member keeps their place. The old first page's posts
  // stay too: a follow re-ranks For you and the cursor continues after the later pages, so a post
  // pushed off the new first page could not be reached again. All of it is cleared only for
  // another viewer; another feed view remounts Results (it is keyed by the request).
  const [shownFirst, setShownFirst] = useState<FeedPage | null>(page);
  const [carried, setCarried] = useState<Post[]>([]);
  if (page && page !== shownFirst) {
    setShownFirst(page);
    if (shownFirst) setCarried(current => carryFirstPage(shownFirst.items, current, extra.length > 0));
  }
  useEffect(() => {
    setExtra([]); setCarried([]); setCursor(undefined); setMoreError(""); setLoadingMore(false);
    return () => { active.current?.abort(); active.current = null; };
  }, [scope]);
  const posts = feedPosts(page?.items ?? [], carried, extra);
  const next = cursor === undefined ? page?.nextCursor : cursor;
  async function more() {
    if (!next || loadingMore || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setLoadingMore(true); setMoreError("");
    try {
      const result = await api<FeedPage>(request + "&cursor=" + encodeURIComponent(next), { signal: controller.signal });
      if (controller.signal.aborted || active.current !== controller) return;
      setExtra(current => [...current, ...result.items]);
      setCursor(result.nextCursor ?? null);
    } catch (cause) { if (!controller.signal.aborted) setMoreError(errorText(cause)); }
    finally { if (active.current === controller) { active.current = null; setLoadingMore(false); } }
  }
  // M-087: the product group's spacing is an admin setting (Admin › Shop); 0 turns it off.
  const groupEvery = feedGroupEvery(catalog.data?.settings);
  // M-132: native ads between posts, never first: after post `every`, 2×every, … (Admin › Ads).
  const paid = useFeedSponsored();
  const every = paid.inlineEvery;
  const organicIds = new Set(posts.map(post => post.id));
  const inlineSlots = paid.inline.filter(slot => !organicIds.has(slot.post.id));
  const inlineAfter = (index: number) => every > 0 && (index + 1) % every === 0 && (index + 1) / every <= inlineSlots.length && index < posts.length - 1;
  const inlineIndex = (index: number) => (index + 1) / every - 1;
  return <>
    {loading && !page ? <Loading text="Opening the feed…" /> : error ? <Problem message={error} retry={reload} /> : <>
      <div className="sf-posts" id="organic-cards">{posts.map((post, index) => <Fragment key={post.id}><ConnectedPostCard post={post} priority={index === 0} />{index === Math.min(2, posts.length - 1) && <InviteNudge place="feed" />}{feedGroupAfter(index, groupEvery) && <FeedShopRail context={contextStems(posts.slice(index + 1 - groupEvery, index + 1))} />}{inlineAfter(index) && <InlineSponsored slot={inlineSlots[inlineIndex(index)]} />}</Fragment>)}</div>
      {next && <button type="button" className="sf-more-posts" aria-controls="organic-cards" disabled={loadingMore || loading} onClick={() => void more()}>{loadingMore ? "Opening more posts…" : "Show more posts"}</button>}
      {moreError && <Problem message={moreError} retry={() => void more()} />}
      {posts.length > (page?.items.length ?? 0) && <span className="sf-sr" role="status">Showing {posts.length} posts.</span>}
      {!loading && !posts.length && (mode === "following" && !session && status === "loading" ? <Loading text="Opening the feed…" /> : mode === "following" && !session ? <div className="sf-empty">
        <Icon name="makers" size={27} />
        <h2>Follow people to see their new work here</h2>
        <p>Sign in to follow people and find their latest posts in one place.</p>
        <div className="sf-empty-choices"><button type="button" onClick={signInHere}>Sign in</button><button type="button" className="sf-empty-second" onClick={reset}>Browse all posts</button></div>
      </div> : mode === "following" && !followingCount ? <div className="sf-empty">
        <Icon name="makers" size={27} />
        <h2>Whose posts do you want to see?</h2>
        <p>Follow someone to see their posts here.</p>
        <button type="button" onClick={reset}>Browse all posts</button>
      </div> : narrowed ? <div className="sf-empty">
        <Icon name="filter" size={27} />
        <h2>No posts in this view yet</h2>
        <p>{style !== allStyles ? "Nobody has shared " + style + " here yet. Try another style or return to the full feed." : "Try another filter or return to the full feed."}</p>
        <button type="button" onClick={reset}>Browse all posts</button>
      </div> : <div className="sf-empty">
        <Icon name="plus" size={27} />
        <h2>The first looks are on their way</h2>
        <p>No one has shared a post here yet. Share a look you love, or come back soon to see what people post.</p>
        <Link className="sf-empty-action" href="/studio/">Share a look</Link>
      </div>)}
    </>}
  </>;
}

function CommunityAside({ posts }: { posts: Post[] }) {
  const comments = posts.filter(post => post.latestComment).slice(0, 3);
  const collage = posts.filter(post => visualMedia(post.media).some(item => item.kind === "image")).slice(0, 4);
  return <aside aria-label="From the community" className="sf-community">
    {comments.length > 0 && <section className="sf-chat-list"><h2>Conversations</h2>{comments.map(post => {
      const comment = post.latestComment!;
      const image = visualMedia(post.media).find(item => item.kind === "image");
      const source = safeMediaUrl(tileImageUrl(image));
      return <Link key={post.id} href={postPath(post) + "#comments"} className="sf-talking">
        <div className="sf-bubble"><span className="sf-who"><b aria-hidden="true">{initials(comment.displayName).slice(0, 1)}</b><strong>{comment.displayName}</strong></span><span className="sf-thought">{comment.body}</span></div>
        {source && <img width="62" height="72" src={source} alt={post.caption || "Post"} loading="lazy" decoding="async" />}
      </Link>;
    })}</section>}
    {collage.length > 0 && <section className="sf-grid-section"><div><h2>More to explore</h2><Link href="/explore/">See all <Icon name="next" size={15} /></Link></div>
      <div className="sf-collage">{collage.map(post => {
        const image = visualMedia(post.media).find(item => item.kind === "image");
        const source = safeMediaUrl(tileImageUrl(image));
        return source ? <Link key={post.id} href={postPath(post)} aria-label={(post.caption || "Post") + " posted by " + post.author.displayName}><img src={source} width={160} height={152} loading="lazy" alt={post.caption || "Post"} /></Link> : null;
      })}</div>
    </section>}
    <FeedRail />
  </aside>;
}

function FeedContent() {
  const { session } = useSession();
  const welcome = useFirstScreen();
  const scope = viewerScope(session);
  const peopleDialog = useRef<HTMLDialogElement>(null);
  const filterDialog = useRef<HTMLDialogElement>(null);
  const dataSaver = useDataSaver();
  const [mode, setMode] = useState<"discover" | "following" | "surprise">("discover");
  const [surprise, setSurprise] = useState(0);
  // Choosing styles gives For you a new order, so pages opened in the old one start again.
  const [ranked, setRanked] = useState(0);
  const [authorId, setAuthorId] = useState("");
  // Chosen by typing, so perhaps not among the people and places that came with the feed.
  // Reset filters also empties words left in those two boxes.
  const [cleared, setCleared] = useState(0);
  const [picked, setPicked] = useState<{ person?: PickOption | null; place?: PickOption | null }>({});
  const [style, setStyle] = useState<string>(allStyles);
  const [placeId, setPlaceId] = useState("");
  const [tag, setTag] = useState("");
  const [domain, setDomain] = useState("Hair");
  const [knownPeople, setKnownPeople] = useState<PublicPerson[]>([]);
  const [knownPlaces, setKnownPlaces] = useState<Place[]>([]);
  const [knownTags, setKnownTags] = useState<string[]>([]);
  const domainId = domain === "Hair" ? "hair" : domain === "All domains" ? "all" : feedDomains.find(item => item.name === domain)?.id;
  const request = feedRequest({
    mode, seed: mode === "surprise" ? surprise : undefined, authorId: authorId || undefined,
    placeId: placeId || undefined, tag: tag || undefined, domainId,
    style: style === allStyles ? undefined : style,
  });
  const ready = mode !== "surprise" || surprise > 0;
  const feed = useResource<FeedPage>(ready ? request : null, scope);
  useEffect(() => {
    function changed(event: Event) { if (socialEventDetail(event, session)) feed.reload(); }
    window.addEventListener("matlao:follow", changed);
    window.addEventListener("matlao:comment", changed);
    return () => {
      window.removeEventListener("matlao:follow", changed);
      window.removeEventListener("matlao:comment", changed);
    };
  }, [scope, session, feed.reload]);
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get("q") || params.get("area") || params.get("style")) location.replace("/explore/" + location.search);
  }, []);
  // The address keeps Following, so signing in, a refresh and Back return to it.
  useEffect(() => { if (new URLSearchParams(location.search).get("feed") === "following") setMode("following"); }, []);
  useEffect(() => {
    if (feed.data?.people) setKnownPeople(feed.data.people);
    if (feed.data?.places) setKnownPlaces(feed.data.places);
    if (feed.data?.tags) setKnownTags(feed.data.tags);
  }, [feed.data]);
  const following = feed.data?.following ?? [];
  // Until the effect above has run (never on the server), the first answer's people stand in.
  const everyone = knownPeople.length ? knownPeople : feed.data?.people ?? [];
  const people = mode === "following" ? following : everyone;
  const selected = people.find(person => person.id === authorId) ?? knownPeople.find(person => person.id === authorId)
    ?? (authorId && picked.person?.id === authorId ? { id: authorId, displayName: picked.person.name } : undefined);
  const filterCount = [placeId, tag, style !== allStyles, domain !== "Hair"].filter(Boolean).length;
  const place = knownPlaces.find(item => item.id === placeId) ?? (placeId && picked.place?.id === placeId ? picked.place : undefined);
  function switchMode(value: "discover" | "following" | "surprise") {
    if (value === "surprise") {
      const generated = Math.floor(Math.random() * 2 ** 31);
      try {
        const storageKey = "matlao:feed-surprise-seed";
        const previous = window.sessionStorage.getItem(storageKey);
        const seed = mode === "surprise" || previous === null ? generated : Number(previous);
        const next = Number.isSafeInteger(seed) && seed > 0 ? seed : generated || 1;
        window.sessionStorage.setItem(storageKey, String(next));
        setSurprise(next);
      } catch { setSurprise(generated || 1); }
    }
    if (value === "following" && !following.some(person => person.id === authorId)) setAuthorId("");
    setMode(value);
    const address = new URL(location.href);
    if (value === "following") address.searchParams.set("feed", value); else address.searchParams.delete("feed");
    if (address.href !== location.href) history.replaceState(history.state, "", address);
  }
  function reset() {
    setCleared(times => times + 1);
    switchMode("discover");
    setDomain("Hair");
    setStyle(allStyles);
    setTag("");
    setPlaceId("");
    setAuthorId("");
  }
  const tags = [...new Set([...knownTags, ...topicTags])];
  return <div className="sf-layout">
    <section className="sf-stream" aria-label="Home feed">
      {welcome && <FirstScreen />}
      <div className="sf-feed-heading">
        {welcome ? <h2 className="sf-sr">Latest looks</h2> : <h1 className="sf-sr">Matlao feed</h1>}
        <div className="sf-modes" role="group" aria-label="Choose feed">
          <button type="button" aria-pressed={mode === "discover"} onClick={() => switchMode("discover")}>For you</button>
          <button type="button" aria-pressed={mode === "following"} onClick={() => switchMode("following")}>Following</button>
          <button type="button" aria-label="Surprise me" title="Surprise me" aria-pressed={mode === "surprise"} onClick={() => switchMode("surprise")}><Icon name="shuffle" size={18} /> <span>Surprise me</span></button>
        </div>
        <button type="button" aria-label={"Filters" + (filterCount ? " (" + filterCount + ")" : "")} aria-haspopup="dialog" className="sf-facets-trigger" onClick={() => filterDialog.current?.showModal()}>
          <Icon name="filter" size={20} /> <span>Filters</span>{filterCount > 0 && <b>{filterCount}</b>}
        </button>
      </div>
      {/* A visitor sees the promise, then real work: the rows of people wait for members (M-173). */}
      {!welcome && mode !== "following" && !selected && <nav className="sf-faces" aria-label="Open a profile or create a post">
        <Link className="sf-quick sf-add" href="/studio/"><span><Icon name="plus" size={27} /></span>Post</Link>
        {people.slice(0, 5).map(person => <Link key={person.id} title={person.displayName} aria-label={"See " + person.displayName + "’s collections"} href={profilePath(person)} className="sf-quick"><span className="sf-avatar" aria-hidden="true">{initials(person.displayName)}</span><span>{person.displayName.split(" ")[0]}</span></Link>)}
        <button type="button" className="sf-quick sf-all" onClick={() => peopleDialog.current?.showModal()} aria-haspopup="dialog" aria-label="People: filter by person or account"><span><Icon name="makers" size={23} /></span>People</button>
      </nav>}
      <dialog ref={peopleDialog} className="ma-dialog sf-creator-dialog" aria-labelledby="sf-people-label" onClick={event => { if (event.target === peopleDialog.current) peopleDialog.current.close(); }}>
        <div className="dialog-pad">
          <button className="close-dialog" type="button" aria-label="Close people filter" onClick={() => peopleDialog.current?.close()}><Icon name="x" /></button>
          <h2 id="sf-people-label">Filter by person or account</h2>
          <button type="button" className="sf-all-creators" aria-pressed={!authorId} onClick={() => { setAuthorId(""); peopleDialog.current?.close(); }}>All accounts</button>
          {people.map(person => <div className="sf-person" key={person.id}>
            <button type="button" aria-pressed={authorId === person.id} onClick={() => { setAuthorId(person.id); switchMode("discover"); peopleDialog.current?.close(); }}>
              <span className="sf-avatar" aria-hidden="true">{initials(person.displayName)}</span>
              <span><strong>{person.displayName}</strong>{person.publishedCount !== undefined && <small>{person.publishedCount} published</small>}</span>
            </button>
            <Link href={profilePath(person)} aria-label={"Open " + person.displayName + "’s profile"}>Profile <Icon name="next" size={14} /></Link>
          </div>)}
          <Link href="/people/" className="sf-browse-people">Find people <Icon name="next" size={17} /></Link>
        </div>
      </dialog>
      {selected && <button type="button" className="sf-clear-maker" aria-label={"Clear " + selected.displayName + " filter"} onClick={() => setAuthorId("")}>{selected.displayName.split(" ")[0]} <Icon name="x" size={13} /></button>}
      <dialog ref={filterDialog} className="ma-dialog sf-filter-dialog" aria-labelledby="home-filter-title" onClick={event => { if (event.target === filterDialog.current) filterDialog.current.close(); }}>
        <div className="dialog-pad">
          <button type="button" className="close-dialog" aria-label="Close feed filters" onClick={() => filterDialog.current?.close()}><Icon name="x" /></button>
          <h2 id="home-filter-title">Filter your feed</h2>
          <label>Domain <select value={domain} onChange={event => { setDomain(event.target.value); if (event.target.value !== "Hair") setStyle(allStyles); }}>{[...feedDomains.map(item => item.name), "All domains"].map(name => <option key={name}>{name}</option>)}</select></label>
          <PersonField key={"person" + cleared + (mode === "following")} value={selected ? { id: selected.id, name: selected.displayName } : null} known={people} only={mode === "following"} onChoose={person => { setPicked(current => ({ ...current, person })); setAuthorId(person?.id ?? ""); }} />
          <nav className="sf-topic-rail" aria-label="Quick topic filters"><div id="quick-chips">
            {domain === "Hair" && topicStyles.map(name => <button type="button" key={name} aria-pressed={name === style} onClick={() => setStyle(name)}>{name}</button>)}
            {topicTags.map(name => <button type="button" key={name} aria-pressed={name === tag} onClick={() => setTag(name === tag ? "" : name)}>#{name}</button>)}
          </div></nav>
          <label className="sf-data"><input type="checkbox" checked={dataSaver} onChange={event => setDataSaver(event.target.checked)} /> Data saver · use smaller photos</label>
          <PlaceField key={"place" + cleared} value={place ? { id: place.id, name: place.name } : null} known={knownPlaces} onChoose={chosen => { setPicked(current => ({ ...current, place: chosen })); setPlaceId(chosen?.id ?? ""); }} />
          <label>Hashtag<select value={tag} onChange={event => setTag(event.target.value)}><option value="">All hashtags</option>{tags.map(name => <option value={name} key={name}>#{name}</option>)}</select></label>
          <div className="sf-filter-actions">
            <button type="button" onClick={() => { setCleared(times => times + 1); setStyle(allStyles); setTag(""); setPlaceId(""); setAuthorId(""); setDomain("Hair"); }}>Reset filters</button>
            <button type="button" className="solid-control" onClick={() => filterDialog.current?.close()}>Show feed</button>
          </div>
        </div>
      </dialog>
      {(place || tag || style !== allStyles || domain !== "Hair") && <div className="sf-selected-chips" role="group" aria-label="Active filters">
        {domain !== "Hair" && <button type="button" onClick={() => setDomain("Hair")}>{domain} ×</button>}
        {place && <button type="button" onClick={() => setPlaceId("")}>{place.name} ×</button>}
        {style !== allStyles && <button type="button" onClick={() => setStyle(allStyles)}>{style} ×</button>}
        {tag && <button type="button" onClick={() => setTag("")}>#{tag} ×</button>}
      </div>}
      {!welcome && mode === "discover" && !selected && <FeaturedMembers area={place?.name} />}
      {session && mode === "discover" && !selected && filterCount === 0 && <InterestsCard asked={feed.data?.interestsAsked !== false} onSaved={() => { setRanked(value => value + 1); feed.reload(); }} />}
      <Results key={request + "#" + ranked} request={request} page={feed.data} loading={feed.loading || !ready} error={feed.error} reload={feed.reload} mode={mode} followingCount={feed.data?.followingCount ?? 0} style={style} reset={reset} narrowed={mode !== "discover" || filterCount > 0 || !!authorId} />
    </section>
    <CommunityAside posts={feed.data?.items ?? []} />
  </div>;
}

export default function ConnectedFeed() {
  const { session } = useSession();
  // A new viewer starts a fresh Feed; the session being confirmed on page load does not (M-111).
  return <FeedContent key={useCarriedScope(viewerScope(session))} />;
}
