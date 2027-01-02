"use client";
import { FeaturePost } from "./Featured";
import Link from "next/link";
import Icon from "@/components/Icon";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import RichText, { RichView } from "@/features/studio/RichText";
import { api, errorText } from "./api";
import { narrationPlaybackProps } from "./audio-guard";
import type { Post } from "./contracts";
import { PublicNarration, SpokenWords } from "./NarrationPlayer";
import "./v10-feed.css";
import "./v10-post-media.css";
import "./v10-social.css";
import { Discussion } from "./Discussion";
import { PostSafety } from "./Safety";
import { PostOfferings } from "./Offerings";
import { OfferLine } from "./OfferLine";
import { lazyPart } from "./lazy-part";
import { VISIBILITY_LABEL } from "./visibility";
import { WhenNear } from "./WhenNear";
import { postPhotoPath, selectedVisualIndex, tileImageUrl, visualMedia } from "./media-selection";
import { collectionPath, postPath, profilePath, publicationMessage, safeMediaUrl } from "./mode";
import { FollowControl, PostActions, postExploreTitle } from "./PostActions";
import { AskForLook } from "./AskForLook";
import { PostMedia } from "./PostMedia";
import { primeResource, useResource } from "./resource";
import { useView } from "./view-beacon";
import { postPagePath, postPageParts, postRelatedPath } from "./page-paths";
import { useSession } from "./session";
import { JustPublished } from "./InviteFriends";
import { socialEventDetail, viewerScope } from "./social-scope";
import { initials, Loading, Problem } from "./Shell";
import { CuratedBadge } from "./Curated";
import "./v10-post-detail.css";
import { PlanHint } from "./plan-hint";
import { PostQuickQuestion } from "./QuickQuestion";
import { styleCategories } from "./domains";
import { publicDay } from "./public-day";
import { sells } from "./sales";

// Staff tools load only for staff (M-175).
const ModerationPanel = lazyPart(() => import("./Moderation").then(module => module.ModerationPanel), "The staff tools didn’t load.");
const StaffArticlePanel = lazyPart(() => import("./StaffArticle").then(module => module.StaffArticlePanel), "The article tools didn’t load.");

// The author's own control, and the shop's suggestion under the post (M-180).
const CreatorWords = lazyPart(() => import("./TranscriptEditor").then(module => module.CreatorWords), "The transcript tools didn’t load.");
const PostPrivacy = lazyPart(() => import("./CollectionPrivacy").then(module => module.PostPrivacy), "The setting for who can see this didn’t load.");
const PostShopSuggestions = lazyPart(() => import("./ShopRails").then(module => module.PostShopSuggestions));

type PostTab = "comments" | "services";

function tabForHash(): PostTab {
  return location.hash === "#services" || location.hash === "#original-service" ? "services" : "comments";
}

/** The first line of the caption is the heading; the rest is shown below it, never twice. */
function detailHeading(post: Post) {
  const caption = post.caption.trim();
  // A creator's own title (M-105) heads the post; the whole caption then follows it.
  if (post.title?.trim()) return { title: post.title.trim(), rest: caption };
  const first = caption.split(/\n/u)[0].trim();
  if (!caption) return { title: postExploreTitle(post), rest: "" };
  if (first.length <= 110) return { title: first, rest: caption.slice(first.length).trim() };
  return { title: first.slice(0, 100).replace(/\s+\S*$/u, "") + "…", rest: caption };
}

/** Comments and Services side by side with the post on wide screens, after v10. */
function PostPanel({ post, linkKey, onChanged }: { post: Post; linkKey?: string; /** What the post shows has changed. */ onChanged: () => void }) {
  const [tab, setTab] = useState<PostTab>("comments");
  const [serviceCount, setServiceCount] = useState<number | null>(null);
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    function read() {
      setTab(tabForHash());
      if (["#comments", "#services", "#original-service"].includes(location.hash)) requestAnimationFrame(() => panel.current?.scrollIntoView({ block: "start" }));
    }
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, [post.id]);
  function select(next: PostTab) {
    if (location.hash !== "#" + next) history.replaceState(history.state, "", "#" + next);
    setTab(next);
    document.getElementById("ld-tab-" + next)?.focus({ preventScroll: true });
  }
  function keys(event: KeyboardEvent<HTMLButtonElement>) {
    const next: PostTab | null = event.key === "Home" ? "comments" : event.key === "End" ? "services"
      : event.key === "ArrowLeft" || event.key === "ArrowRight" ? (tab === "comments" ? "services" : "comments") : null;
    if (!next) return;
    event.preventDefault();
    select(next);
  }
  return <section className="ld-panel" aria-label="Post conversation and services" ref={panel}>
    <div className="ld-tabs" role="tablist" aria-label="Post activity">
      {(["comments", "services"] as const).map(name => <button key={name} id={"ld-tab-" + name} type="button" role="tab" aria-selected={tab === name} aria-controls={"ld-pane-" + name} tabIndex={tab === name ? 0 : -1} onClick={() => select(name)} onKeyDown={keys}>
        {name === "comments" ? "Comments" : "Services"}{name === "services" && serviceCount !== null && <span>{serviceCount}<span className="ma-social-sr"> attached</span></span>}
      </button>)}
    </div>
    <div className="ld-pane" id="ld-pane-comments" role="tabpanel" tabIndex={0} aria-labelledby="ld-tab-comments" hidden={tab !== "comments"}><Discussion postId={post.id} linkKey={linkKey} authorId={post.author.id} /></div>
    <div className="ld-pane" id="ld-pane-services" role="tabpanel" tabIndex={0} aria-labelledby="ld-tab-services" hidden={tab !== "services"}>
      <PostOfferings post={post} linkKey={linkKey} shown={tab === "services"} onCount={setServiceCount} onChanged={onChanged} />
    </div>
  </section>;
}

function relatedCover(post: Post) {
  const image = post.media.find(item => item.kind === "image" && item.status === "ready" && item.url);
  const source = safeMediaUrl(tileImageUrl(image));
  return image && source ? <img src={source} alt="" width={image.width ?? 4} height={image.height ?? 5} loading="lazy" decoding="async" /> : <span className="ld-related-empty">{post.media.some(item => item.kind === "video") ? "Video" : "No photo"}</span>;
}

/** More from this creator, more like this and something different (GET /posts/:id/related). */
function RelatedPosts({ postId }: { postId: string }) {
  const { session } = useSession();
  const related = useResource<{ groups: { kind: string; title: string; items: Post[] }[] }>(postRelatedPath(postId), viewerScope(session));
  if (!related.data?.groups.length) return null;
  return <div className="ld-related">
    {related.data.groups.map(group => <section key={group.kind} aria-label={group.title}>
      <h2>{group.title}</h2>
      <div className="ld-related-grid">
        {group.items.map(item => <Link key={item.id} href={postPath(item)}>
          {relatedCover(item)}
          <strong>{detailHeading(item).title}</strong>
          <small>{item.author.displayName}{item.place ? " · " + item.place.name : ""}</small>
        </Link>)}
      </div>
    </section>)}
  </div>;
}

/** The creator sets or changes the style Feed and Explore filter by, also on posts made before styles worked (M-146). */
function PostStyle({ post, onSaved }: { post: Post; onSaved: () => void }) {
  const { session } = useSession();
  const [style, setStyle] = useState(post.styleCategory ?? "");
  const [kept, setKept] = useState(style);
  const field = useRef<HTMLSelectElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [state, setState] = useState<"" | "saving" | "saved">("");
  const [issue, setIssue] = useState("");
  async function save() {
    if (state === "saving") return;
    const next = style;
    setState("saving"); setIssue("");
    try {
      await api("/api/posts/" + encodeURIComponent(post.id) + "/style", { method: "PATCH", csrfToken: session!.csrfToken, body: { styleCategory: next || null } });
      setKept(next); setState("saved"); onSaved();
      // The Save button goes away: keep the place of someone still on it.
      if (document.activeElement === button.current) field.current?.focus({ preventScroll: true });
    } catch (error) { setState(""); setIssue(errorText(error)); }
  }
  return <div><dt><label htmlFor="post-style">Style</label></dt><dd>
    <select id="post-style" ref={field} value={style} aria-disabled={state === "saving" || undefined} onChange={event => { if (state === "saving") return; setStyle(event.target.value); setState(""); setIssue(""); }}><option value="">No style</option>{styleCategories.map(name => <option key={name}>{name}</option>)}</select>
    {/* Saved by a button: arrow keys change a closed list at once, and each step would publish a style. */}
    {style !== kept && <button ref={button} type="button" className="ct-text-button" aria-disabled={state === "saving" || undefined} onClick={() => void save()}>{state === "saving" ? "Saving…" : "Save style"}</button>}
    <span role="status">{state === "saved" ? " Saved" : ""}</span>{issue && <span role="alert"> {issue}</span>}
  </dd></div>;
}

export default function ConnectedPost({ postId }: { postId?: string }) {
  const search = useSearchParams();
  // The readable address holds no id parameter; its page passes the id (M-175).
  const id = postId ?? search.get("id");
  const key = search.get("key");
  const query = search.toString();
  const { session } = useSession();
  const scope = viewerScope(session);
  // One request brings the post with its comments, attachments and related posts (M-111).
  const result = useResource<{ post: Post }>(id ? postPagePath(id, key) : null, scope, {
    onLoad: page => { for (const [path, data] of postPageParts(page, key)) primeResource(path, data); },
  });
  const staff = session?.capabilities.editorialReview === true;
  const post = result.data?.post;
  const owner = Boolean(post && session?.account.id === post.accountId);
  // M-091: someone else's public post can be promoted only while its creator allows it, so ask first.
  const promotable = useResource<{ allowed: boolean }>(session && post && !owner && post.status === "published" && !post.visibility ? "/api/promotions/posts/" + encodeURIComponent(post.id) : null, scope);
  const canPromote = (owner || promotable.data?.allowed === true) && sells(session, "promotions");
  // M-125: a view of someone else's published public post counts for its creator's insights.
  useView("post_viewed", post && !owner && post.status === "published" && !post.visibility ? post.id : null, "post");
  const [copied, setCopied] = useState("");
  const visualCount = post ? visualMedia(post.media).length : 0;
  const [photo, setPhoto] = useState(0);
  // The address chooses the first photo shown; browsing then keeps it in step (see PostMedia).
  useEffect(() => { setPhoto(selectedVisualIndex(query, visualCount)); }, [id, visualCount]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    function changed(event: Event) {
      const detail = socialEventDetail(event, session);
      if (detail && (detail.postId === id || detail.accountId === post?.author.id)) result.reload();
    }
    window.addEventListener("matlao:comment", changed);
    window.addEventListener("matlao:follow", changed);
    return () => {
      window.removeEventListener("matlao:comment", changed);
      window.removeEventListener("matlao:follow", changed);
    };
  }, [scope, session, id, post?.author.id, result.reload]);
  useEffect(() => {
    if (post?.status !== "processing") return;
    const timer = setInterval(() => { if (!document.hidden) result.reload(); }, 10000);
    return () => clearInterval(timer);
  }, [post?.status, result.reload]);
  // The words of a voice note usually follow within a minute or two; they then appear without a refresh.
  // So does a new article its creator asked for (M-233).
  const wordsComing = post?.status === "published" && (post.narration?.transcriptPending === true || post.words?.articleRewriting === true);
  useEffect(() => {
    if (!wordsComing) return;
    let asked = 0;
    const timer = setInterval(() => { if (document.hidden) return; if (++asked > 10) clearInterval(timer); else result.reload(); }, 30000);
    return () => clearInterval(timer);
  }, [wordsComing, result.reload]);
  async function copy() {
    if (!post || post.status !== "published") return;
    const selected = photo;
    const path = postPhotoPath(post, selected, key ?? undefined);
    try { await navigator.clipboard.writeText(new URL(path, location.origin).href); setCopied("Link copied."); }
    catch { setCopied("Copy the address from your browser to share this post."); }
  }
  const missing = Boolean(result.error && /not found/i.test(result.error));
  const place = post?.place ? [post.place.name, post.place.parentName].filter(Boolean).join(", ") : "";
  return <div className="ld-page ct-post-detail">
    <Link href="/" className="ld-back"><span aria-hidden="true">‹</span> Back to feed</Link>
    {!id ? <div className="ct-empty"><h1>Open a post from the feed.</h1><Link className="ct-button" href="/">Explore posts</Link></div>
      : result.loading && !post ? <Loading text="Opening the post…" />
      : missing ? <div className="ct-empty"><h1>This post is unavailable.</h1><p>It may have been removed or made private.</p><Link className="ct-button" href="/">Return to feed</Link></div>
      : result.error ? <Problem message={result.error} retry={result.reload} />
      : post ? <>
      {post.status !== "published" && <div className="ct-info" role="status"><strong>{publicationMessage(post.status)}</strong>{post.processingMessage && (post.status === "hidden" || post.status === "returned") && <p>Reason: {post.processingMessage}</p>}<p>This post is not visible in the public feed.</p><button type="button" className="ct-text-button" onClick={result.reload} disabled={result.loading}>Check status</button></div>}
      <div className={"ld-post-layout" + (post.status === "published" ? "" : " ld-single")}>
        <article className="ld-post" aria-labelledby="ld-post-title">
          <header className="ld-author">
            <Link href={profilePath(post.author)} className="ld-author-link">
              <span className="ct-avatar" aria-hidden="true">{initials(post.author.displayName)}</span>
              <span><strong><span className="ld-credit">Posted by </span>{post.author.displayName}</strong>{post.author.curated && <> <CuratedBadge /></>}<small>{place}</small></span>
            </Link>
            {post.status === "published" && !owner && <FollowControl accountId={post.author.id} name={post.author.displayName} following={Boolean(post.authorFollowed)} />}
          </header>
          <PostMedia items={post.media} authorName={post.author.displayName} caption={post.caption} index={photo} onIndex={setPhoto} />
          <PublicNarration post={post} words="below" />
          <div className="ld-post-body">
            {owner && post.status === "published" && <JustPublished postId={post.id} />}
            {post.status === "published" && <PostActions post={post} photoIndex={photo} linkKey={key ?? undefined} more={!owner && <PostSafety compact postId={post.id} linkKey={key ?? undefined} author={post.author} title={detailHeading(post).title} />} />}
            {/* With the author’s own service attached, its line below leads to booking and asking (M-220). */}
            {post.ownOfferingKind !== "service" && <AskForLook post={post} linkKey={key ?? undefined} />}
            <h1 id="ld-post-title" className="ld-title">{detailHeading(post).title}</h1>
            {detailHeading(post).rest && <p className="ld-caption ct-preserve-text">{detailHeading(post).rest}</p>}
            <SpokenWords key={post.id} post={post} />
            {owner && post.narrationVisibility === "public" && <CreatorWords key={"words-" + post.id} post={post} onSaved={result.reload} />}
            {Boolean(post.hashtags?.length) && <p className="ld-tags">{post.hashtags!.map(tag => <Link key={tag} href={"/explore/?q=" + encodeURIComponent("#" + tag)}>#{tag}</Link>)}</p>}
            {post.stylingCredit && <p className="ld-credit">Credit · <strong>{post.stylingCredit}</strong></p>}
            {post.attached && post.status === "published" && <OfferLine post={post} offering={post.attached} photoIndex={photo} linkKey={key ?? undefined} />}
            {post.collection && <div className="ld-post-destinations"><Link href={collectionPath(post.collection.id)} className="ld-collection-link"><Icon name="collection" size={16} />{post.collection.name}</Link></div>}
            {owner && post.narrationVisibility === "private" && safeMediaUrl(post.narration?.url) && <section className="ct-narration"><h2>Your private recording</h2><p>Playback is private to your account.</p><audio src={safeMediaUrl(post.narration?.url)} controls preload="none" {...narrationPlaybackProps} />{post.narration?.transcript && <details><summary>Your transcript</summary><p className="ct-preserve-text">{post.narration.transcript}</p></details>}<CreatorWords key={"words-" + post.id} post={post} onSaved={result.reload} /></section>}
            {owner && post.privateContext && <details className="ct-context"><summary>Your private context</summary><RichView value={post.privateContext} /></details>}
            {owner && post.status === "published" && <FeaturePost postId={post.id} />}
            {post.status === "published" && !post.visibility && canPromote && <p className="ld-promote-owner"><Link className="ct-button ct-button-soft" href={"/promote/?post=" + encodeURIComponent(post.id)}>Promote this post</Link></p>}
            {post.article && <PostArticle post={post} owner={owner} onSaved={result.reload} />}
            <PostQuickQuestion postId={post.id} owner={owner} />
            {!post.article && post.articlePending && <details className="ld-post-notes ct-article"><summary>Read the full explanation</summary><p className="ct-muted">{owner ? "Your article is on its way, from the AI writer or the Matlao team. We’ll let you know when it’s ready to check." : "The article for this post is on its way."}</p></details>}
            <details className="ld-post-notes">
              <summary>Post details</summary>
              <dl>
                {place && <div><dt>Post location</dt><dd>{place}</dd></div>}
                {post.collection && <div><dt>Collection</dt><dd>{post.collection.name}</dd></div>}
                {owner ? <PostStyle key={post.id} post={post} onSaved={result.reload} /> : post.styleCategory && <div><dt>Style</dt><dd><Link href={"/explore/?style=" + encodeURIComponent(post.styleCategory)}>{post.styleCategory}</Link></dd></div>}
                {post.stylingCredit && <div><dt>Credit</dt><dd>{post.stylingCredit}</dd></div>}
                {post.publishedAt && <div><dt>{post.status === "published" ? "Published" : "Submitted"}</dt><dd>{publicDay(post.publishedAt)}</dd></div>}
                {post.visibility && <div><dt>Who can see it</dt><dd>{VISIBILITY_LABEL[post.visibility]}</dd></div>}
              </dl>
              {post.status === "published" && <button className="ct-text-button" type="button" onClick={() => void copy()}>Copy link</button>}
              {post.status === "published" && !post.visibility && canPromote && <Link className="ct-text-button" href={"/promote/?post=" + encodeURIComponent(post.id)}>Promote this post</Link>}
              {copied && <p className="ct-success-text" role="status">{copied}</p>}
              {owner && post.status === "published" && <PostPrivacy postId={post.id} current={post.privacy ?? { visibility: "public" }} onChanged={result.reload} />}
              {owner && <DeletePost postId={post.id} />}
            </details>
            {staff && <ModerationPanel kind="post" id={post.id} />}
            {staff && !owner && <StaffArticlePanel postId={post.id} onChanged={result.reload} />}
          </div>
        </article>
        {post.status === "published" && <PostPanel post={post} linkKey={key ?? undefined} onChanged={result.reload} />}
      </div>
      {/* M-075: after comments and services, a platform suggestion only when products fit this post. */}
      {post.status === "published" && <WhenNear><PostShopSuggestions post={post} /></WhenNear>}
      {post.status === "published" && <RelatedPosts postId={post.id} />}
    </> : null}
  </div>;
}

// The owner deletes their post. Its narration then becomes deletable from the
// Library; it can never move to another post (M-015).
function DeletePost({ postId }: { postId: string }) {
  const { session } = useSession();
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  async function remove() {
    if (!session) return;
    setBusy(true); setIssue("");
    try {
      await api<{ deleted: boolean }>("/api/posts/" + encodeURIComponent(postId), { method: "DELETE", csrfToken: session.csrfToken });
      router.push("/library/");
    } catch (error) { setIssue(errorText(error)); setBusy(false); }
  }
  return <section className="ct-delete-post" aria-label="Delete this post">
    {!confirming ? <button className="ct-text-button" type="button" onClick={() => setConfirming(true)}>Delete post</button> : <div className="ct-info" role="alert"><strong>Delete this post?</strong><p>It leaves Matlao straight away and cannot be restored. Its narration stays in your Library, where you can delete it. A narration is never reused on another post.</p><div className="ct-actions"><button className="ct-button" type="button" disabled={busy} onClick={() => void remove()}>{busy ? "Deleting…" : "Delete post"}</button><button className="ct-button ct-button-soft" type="button" disabled={busy} onClick={() => setConfirming(false)}>Keep post</button></div></div>}
    {issue && <p className="ct-error-text" role="alert">{issue}<PlanHint message={issue} /></p>}
  </section>;
}

// M-018: an AI-assisted article is labelled for everyone. The creator can edit it once
// the post is live; the label then says the creator edited it.
function articleLabel(post: Post, owner = false) {
  // The creator sees who wrote each part (M-025): AI work is the AI writer's, never staff's.
  if (owner && post.articleSources?.length) return articleHistory(post.articleSources);
  if (post.articleOrigin === "ai_assisted") return post.articleEditedAt ? "AI-assisted article, edited by the creator" : "AI-assisted article";
  if (post.articleOrigin === "human_reviewed") return post.articleEditedAt ? "Reviewed article, edited by the creator" : "Reviewed article";
  return "";
}

// The creator's own history. It never mentions staff (M-027): article work reads as the AI writer's.
const SOURCE_LABELS: Record<string, string> = { ai: "written by the AI writer", regenerated: "rewritten by the AI writer", creator: "edited by you" };
function articleHistory(sources: string[]) {
  const parts = sources.map((source, index) => {
    const label = source === "ai" && index > 0 ? "rewritten by the AI writer" : SOURCE_LABELS[source] ?? "updated by the AI writer";
    return index === 0 ? label.charAt(0).toUpperCase() + label.slice(1) : label;
  });
  return parts.join(", then ");
}

function countWords(text: string) {
  return text.split(/\s+/u).filter(word => /[\p{L}\p{N}]/u.test(word)).length;
}

function PostArticle({ post, owner, onSaved }: { post: Post; owner: boolean; onSaved: () => void }) {
  const { session } = useSession();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(post.article ?? "");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const label = articleLabel(post, owner);
  const editable = owner && post.status === "published" && typeof post.version === "number";
  const words = countWords(text);
  async function approve() {
    if (!session || typeof post.version !== "number") return;
    setBusy(true); setIssue("");
    try { await api<{ post: Post }>("/api/posts/" + encodeURIComponent(post.id) + "/article/approve", { method: "POST", csrfToken: session.csrfToken, body: { version: post.version } }); onSaved(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  async function save() {
    if (!session || typeof post.version !== "number") return;
    setBusy(true); setIssue("");
    try {
      await api<{ post: Post }>("/api/posts/" + encodeURIComponent(post.id) + "/article", { method: "PATCH", csrfToken: session.csrfToken, body: { article: text.trim(), version: post.version } });
      setEditing(false); onSaved();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  // v10: the article sits behind "Read the full explanation", above Post details.
  return <details className="ld-post-notes ct-article" open={editing || undefined}><summary>Read the full explanation</summary>{label && <p><small className="ct-article-label">{label}</small></p>}
    {!editing ? <>
      <RichView value={post.article ?? ""} />
      {editable && <div className="ct-actions"><button className="ct-text-button" type="button" onClick={() => { setText(post.article ?? ""); setEditing(true); }}>Edit article</button>{!post.articleApprovedAt && !post.words?.articleRewriting && <button className="ct-text-button" type="button" disabled={busy} onClick={() => void approve()}>Approve article</button>}</div>}
      {owner && post.articleApprovedAt && <p className="ct-field-note">You approved this article. The AI writer can no longer change it, unless you ask for a new one.</p>}
      {editable && !post.articleApprovedAt && <p className="ct-field-note">Until you approve or edit it, the AI writer may improve this article and its search keywords.</p>}
      {!editing && issue && <p className="ct-error-text" role="alert">{issue}<PlanHint message={issue} /></p>}
    </> : <form className="ct-article-editor" onSubmit={event => { event.preventDefault(); void save(); }}>
      <p className="ct-field-note">At least 300 words, from what you said and know. Do not add facts you are unsure of.</p>
      <RichText label="Article" value={text} onChange={setText} maxLength={50000} rows={14} />
      <p className="ct-field-note" role="status">{words} {words === 1 ? "word" : "words"}{words < 300 ? ", " + (300 - words) + " more needed" : ""}</p>
      {issue && <p className="ct-error-text" role="alert">{issue}<PlanHint message={issue} /></p>}
      <div className="ct-actions"><button className="ct-button" type="submit" disabled={busy || words < 300}>{busy ? "Saving…" : "Save article"}</button><button className="ct-button ct-button-soft" type="button" disabled={busy} onClick={() => { setEditing(false); setIssue(""); }}>Cancel</button></div>
    </form>}
  </details>;
}
