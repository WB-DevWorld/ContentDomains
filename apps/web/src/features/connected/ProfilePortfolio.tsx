"use client";
import Link from "next/link";
import Icon from "@/components/Icon";
import { GuestActions } from "./guest-prompt";
import { useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { api, ApiError, errorText } from "./api";
import type { MediaItem, Offering, Page, Post, ProfileCover, PublicProfile } from "./contracts";
import { POST_PHOTO_SIZES } from "./media-selection";
import { collectionPath, postPath, profilePath } from "./mode";
import { AskPerson } from "./AskForLook";
import { FollowControl, PostActions } from "./PostActions";
import { useView } from "./view-beacon";
import { useResource } from "./resource";
import { profileBookingPath, profileOfferingsPath, profilePagePath, profileReviewsPath } from "./page-paths";
import { useSession } from "./session";
import { socialEventDetail, viewerScope } from "./social-scope";
import { initials, Loading, Problem } from "./Shell";
import { InviteNudge } from "./InviteFriends";
import "./v10-social.css";
import "./v10-profile.css";
import { CuratedBadge } from "./Curated";
import { useDataSaver } from "./data-saver";
import { OrganizationTypeBadge } from "./OrganizationBanner";
import { ModerationPanel } from "./StaffModeration";
import { ReportMember } from "./Discussion";
import { ProfileOfferings } from "./Offerings";
import { BlockAccount, setBlocked } from "./Safety";
import { SellerReviews, type SellerReviewList } from "./Reviews";
import type { BookingPage } from "./bookings-shared";
import { linkKeyOf, rememberLinkKey } from "./maker-link";
import { MakerLooks, MakerSummary, ShareProfile, ShareYourPage } from "./maker-page";
import { PlanHint } from "./plan-hint";
import { Portrait } from "./Portrait";
import { openToEveryone } from "./visibility";
import { sells } from "./sales";

function useSocialRefresh(reload: () => void) {
  const { session } = useSession();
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

function safeHref(href: string | undefined) {
  if (!href) return undefined;
  try {
    const url = new URL(href);
    if (url.protocol !== "https:" && url.protocol !== "http:") return undefined;
    if (url.username || url.password) return undefined;
    return url.href;
  } catch { return undefined; }
}

function unavailable(message: string) {
  return /not found/i.test(message);
}

/** Photos the visitor sees first are asked for before the scripts (M-229); the others when they come near. */
const inOrder = (first: boolean) => (first ? { fetchPriority: "high" as const } : { loading: "lazy" as const, decoding: "async" as const });

function WorkCover({ post, first }: { post: Post; first: boolean }) {
  const image = post.media.find((item) => item.kind === "image" && item.status === "ready" && item.url);
  if (image?.url) return <img src={image.url} srcSet={image.smallUrl ? `${image.smallUrl} ${image.smallWidth ?? 720}w, ${image.url} ${Math.min(image.width ?? 1600, 1600)}w` : undefined} sizes={image.smallUrl ? POST_PHOTO_SIZES : undefined} alt="" width={image.width} height={image.height} {...inOrder(first)} />;
  if (post.media.some((item) => item.kind === "video" && item.status === "ready")) return <span className="ct-work-fallback">Video</span>;
  if (post.media.some((item) => item.status === "pending" || item.status === "uploaded" || item.status === "processing")) {
    return <span className="ct-work-fallback">This photo is being prepared.</span>;
  }
  if (post.media.some((item) => item.status === "failed")) return <span className="ct-work-fallback">This photo is unavailable.</span>;
  return <span className="ct-work-fallback">No photo yet.</span>;
}

export function CollectionPostGrid({ posts, linkKey }: { posts: Post[]; /** The key of the private link the collection was opened with. */ linkKey?: string }) {
  return <div className="ct-collection-posts">
    {posts.map((post, index) => {
      const title = post.caption || post.collection?.name || "Post";
      return <article key={post.id} className="ct-work">
        <Link className="ct-work-link" href={postPath(post, linkKey)}>
          <div className="ct-work-img"><WorkCover post={post} first={index < 2} /></div>
          <h3>{title}</h3>
          {post.place?.name && <small>{post.place.name}</small>}
          <small>Published by {post.author.displayName}</small>
        </Link>
        <PostActions post={post} linkKey={linkKey} />
      </article>;
    })}
  </div>;
}

function AlbumCover({ name, covers, lowData, first }: { name: string; covers: ProfileCover[]; lowData: boolean; first: boolean }) {
  const shown = covers.slice(0, lowData ? 1 : 3);
  const count = String(Math.max(shown.length, 1));
  return <div className="ct-album-cover" data-count={count} aria-hidden="true">
    {shown.length ? shown.map((cover, index) => <img key={cover.url} src={cover.url} alt="" width={cover.width} height={cover.height} {...(first && index === 2 ? {} : inOrder(first))} />) : <span className="ct-album-fallback">{initials(name)}</span>}
  </div>;
}

/** Tells the owner that other people cannot open their profile picture. Only their own press makes it public. */
function PortraitNotice({ profile, editing, onChoose, onOpened }: { profile: PublicProfile; editing: boolean; onChoose: () => void; onOpened: () => void }) {
  const { session } = useSession();
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [opened, setOpened] = useState<string | null>(null);
  const done = useRef<HTMLParagraphElement>(null);
  const id = profile.editable?.portraitAssetId;
  useEffect(() => { if (opened) done.current?.focus(); }, [opened]);
  if (!session || !id || editing || profile.editable?.hiddenByMatlao) return null;
  if (opened === id) return <p className="ct-success-text" role="status" ref={done} tabIndex={-1}>Everyone can see your profile picture now.</p>;
  if (!profile.editable?.portraitHidden) return null;
  async function open() {
    if (!session || !id || busy) return;
    setBusy(true); setIssue("");
    try {
      await api("/api/accounts/" + encodeURIComponent(profile.account.id) + "/profile", { method: "PATCH", csrfToken: session.csrfToken, body: { portraitAssetId: id, makePortraitPublic: true } });
      setOpened(id); onOpened();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <div className="ct-info ct-portrait-ask" role="group" aria-label="Your profile picture">
    <p><strong>Other people see your initials, not this picture.</strong> The photo you chose is not public.</p>
    <div className="ct-profile-actions">
      <button className="ct-button" type="button" disabled={busy} onClick={() => void open()}>{busy ? "Saving…" : "Make this photo public"}</button>
      <button className="ct-button ct-button-soft" type="button" disabled={busy} onClick={onChoose}>Choose another</button>
    </div>
    {issue && <p className="ct-error-text" role="alert">{issue}</p>}
  </div>;
}

function ProfileEditor({ profile, atPortrait, onSaved }: { profile: PublicProfile; /** Opened to choose another picture. */ atPortrait: boolean; onSaved: () => void }) {
  const { session } = useSession();
  const editable = profile.editable;
  const label = useId();
  const [handle, setHandle] = useState(editable?.handle ?? "");
  const [displayName, setDisplayName] = useState(editable?.displayName ?? profile.account.displayName);
  const [bio, setBio] = useState(editable?.bio ?? "");
  const [portraitAssetId, setPortrait] = useState<string | null>(editable?.portraitAssetId ?? null);
  const saved = editable?.portraitAssetId ?? null;
  // A photo other people cannot open. The library says so; the server's own answer counts too.
  const [closed, setClosed] = useState<string | null>(editable?.portraitHidden ? saved : null);
  const [answer, setAnswer] = useState<{ id: string; use: boolean } | null>(null);
  const portraits = useRef<HTMLFieldSetElement>(null);
  const question = useRef<HTMLDivElement>(null);
  useEffect(() => { if (atPortrait) portraits.current?.focus(); }, [atPortrait]);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const library = useResource<{ items: MediaItem[] }>(session ? "/api/media" : null, session?.account.id ?? "guest");
  if (!editable || !session) return null;
  const photos = (library.data?.items ?? []).filter((item) => item.kind === "image" && item.status === "ready" && item.url);
  // A new upload may be opened by everyone, but nobody has been shown it yet: that is asked about too (M-231).
  const hidden = (id: string | null) => {
    if (id === null) return false;
    const photo = photos.find((item) => item.id === id);
    return id === closed || !openToEveryone(photo?.privacy) || (id !== saved && !photo?.shownPublicly);
  };
  const agreed = answer?.use === true && answer.id === portraitAssetId;
  const asking = hidden(portraitAssetId) && answer?.id !== portraitAssetId;
  const toQuestion = () => requestAnimationFrame(() => question.current?.focus());
  function pick(id: string | null) {
    setPortrait(id); setAnswer(null);
    if (hidden(id)) toQuestion();
  }
  function reply(use: boolean) {
    if (!portraitAssetId) return;
    setAnswer({ id: portraitAssetId, use });
    if (use) { toQuestion(); return; }
    setPortrait(saved);
    requestAnimationFrame(() => (portraits.current?.querySelector<HTMLElement>('[aria-pressed="true"]') ?? portraits.current)?.focus());
  }
  const count = Array.from(bio).length;
  const limit = editable.bioLimit;
  const canWriteBio = limit !== 0;
  const bioHelp = count.toLocaleString("en-US") + " of " + limit.toLocaleString("en-US") + " characters. " + (editable.linksAllowed ? "Website addresses starting with https:// or http:// become links." : "Website addresses appear as plain text.");
  async function save(body: { displayName?: string; handle?: string | null; bio?: string; portraitAssetId?: string | null; makePortraitPublic?: true }) {
    if (!session || !editable || busy) return;
    setBusy(true);
    setIssue("");
    try {
      await api("/api/accounts/" + encodeURIComponent(profile.account.id) + "/profile", {
        method: "PATCH",
        csrfToken: session.csrfToken,
        body,
      });
      onSaved();
    } catch (error) {
      // Its privacy changed somewhere else since the library was read: ask here as well.
      if (error instanceof ApiError && error.code === "portrait_not_public") { setClosed(portraitAssetId); setAnswer(null); toQuestion(); }
      else setIssue(errorText(error));
      setBusy(false);
    }
  }
  const nameLocked = Boolean(editable.nameChangeAvailableAt);
  const nameChanged = Boolean(editable.nameEditable) && !nameLocked && displayName.trim() !== (editable.displayName ?? profile.account.displayName);
  const identity = { ...(nameChanged ? { displayName: displayName.trim() } : {}), handle: handle.trim() ? handle.trim() : null, portraitAssetId, ...(agreed ? { makePortraitPublic: true as const } : {}) };
  function submit(event: { preventDefault(): void }) {
    event.preventDefault();
    if (asking && portraitAssetId !== saved) { question.current?.focus(); return; }
    void save(canWriteBio ? { ...identity, bio } : identity);
  }
  return <form className="ct-profile-editor" onSubmit={submit}>
    {editable.nameEditable && <>
      <label htmlFor={label + "-name"}>Name</label>
      <input id={label + "-name"} value={displayName} onChange={(event) => setDisplayName(event.target.value)} maxLength={60} disabled={nameLocked} autoComplete="nickname" aria-describedby={label + "-name-help"} />
      <small id={label + "-name-help"}>{nameLocked
        ? `You can change your name again on ${new Date(editable.nameChangeAvailableAt!).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}.`
        : "How your name appears on Matlao. 2–60 characters. You can change it once every 14 days."}</small>
    </>}
    <label htmlFor={label + "-handle"}>Handle</label>
    <input id={label + "-handle"} value={handle} onChange={(event) => setHandle(event.target.value)} autoCapitalize="off" autoCorrect="off" spellCheck={false} placeholder="yourname" aria-describedby={label + "-handle-help"} />
    <small id={label + "-handle-help"}>3–30 characters, starting with a letter. Letters, numbers and underscores. A handle you give up stays held for you for 30 days.</small>
    {canWriteBio && <div className="ct-bio-fields">
      <label htmlFor={label + "-bio"}>About you</label>
      <textarea id={label + "-bio"} value={bio} rows={4} onChange={(event) => setBio(event.target.value)} aria-describedby={label + "-bio-help"} placeholder="What would you like people to know about you?" />
      <small id={label + "-bio-help"}>{bioHelp}</small>
    </div>}
    {!canWriteBio && <p>Profile bios are available with Plus and above.{editable.bioHidden ? " Your saved bio is hidden on this plan." : ""}</p>}
    <fieldset ref={portraits} tabIndex={-1}>
      <legend>Portrait</legend>
      <p>Everyone can see your profile picture. Choose a ready photo from your library, or leave the initials.</p>
      {library.loading && !library.data ? <p role="status">Opening your library…</p> : library.error ? <Problem message={library.error} retry={library.reload} /> : photos.length ? <div className="ct-portrait-choices">
        <button type="button" aria-pressed={portraitAssetId === null} onClick={() => pick(null)}>Initials</button>
        {photos.map((photo) => <button type="button" key={photo.id} aria-pressed={portraitAssetId === photo.id} onClick={() => pick(photo.id)}><img src={photo.url} alt={photo.fileName || "Library photo"} /></button>)}
      </div> : <p>Your library has no ready photo yet. <Link href="/library/">Open your media library</Link></p>}
      {(asking || agreed) && <div className="ct-info ct-portrait-ask" role="group" aria-label="Your profile picture" ref={question} tabIndex={-1}>
        {agreed ? <p>This photo becomes public when you save your profile.</p> : <>
          <p>Your profile picture is seen by everyone, and this photo is not public yet. Make it public?</p>
          <div className="ct-profile-actions">
            <button className="ct-button" type="button" onClick={() => reply(true)}>Use this photo</button>
            <button className="ct-button ct-button-soft" type="button" onClick={() => reply(false)}>Choose another</button>
          </div>
        </>}
      </div>}
    </fieldset>
    {issue && <p role="alert">{issue}<PlanHint message={issue} /></p>}
    <div className="ct-profile-actions">
      <button className="ct-button" type="submit" disabled={busy || (canWriteBio && count > limit)}>{busy ? "Saving…" : "Save profile"}</button>
      {!canWriteBio && editable.bio ? <button className="ct-button ct-button-soft" type="button" disabled={busy} onClick={() => void save({ bio: "" })}>Remove saved bio</button> : null}
    </div>
  </form>;
}

function PortfolioView({ accountId, owner = false }: { accountId: string; owner?: boolean }) {
  const { session } = useSession();
  const lowData = useDataSaver();
  const [editing, setEditing] = useState(false);
  const [atPortrait, setAtPortrait] = useState(false);
  // After Block the API stops serving this profile, so the page shows a blocked state at once.
  const [blockedNow, setBlockedNow] = useState<{ id: string; name: string } | null>(null);
  const [chosen, setChosen] = useState<ProfileChoice | null>(null);
  const [more, setMore] = useState<PublicProfile["collections"]>([]);
  const [cursor, setCursor] = useState<string | null | undefined>(undefined);
  const [moreBusy, setMoreBusy] = useState(false);
  const [moreError, setMoreError] = useState("");
  const result = useResource<PublicProfile>(profilePagePath(accountId), viewerScope(session));
  // All parts in one round (M-202): the order of the page depends on whether there is something to offer.
  const offerings = useResource<Page<Offering>>(profileOfferingsPath(accountId), viewerScope(session));
  const booking = useResource<BookingPage>(profileBookingPath(accountId), viewerScope(session));
  const reviews = useResource<SellerReviewList>(profileReviewsPath(accountId), viewerScope(session));
  // Only the first opening waits for them: "Try again" on one part must not take the page away.
  const opened = useRef("");
  useEffect(() => { if (!offerings.loading) opened.current = accountId; }, [offerings.loading, accountId]);
  // A client who came by the maker's own link (/people/…/?book=<key>) books by it too.
  const makerKey = linkKeyOf(useSearchParams().get("book"));
  useEffect(() => { if (makerKey) rememberLinkKey(accountId, makerKey); }, [accountId, makerKey]);
  useSocialRefresh(result.reload);
  const profile = result.data;
  useEffect(() => {
    setMore([]);
    setCursor(profile?.nextCursor ?? null);
    setMoreError("");
    setEditing(false);
  }, [profile]);
  const own = Boolean(session && profile && session.account.id === profile.account.id && profile.editable);
  // M-125: a visit to someone else's profile counts for that member's insights.
  useView("profile_viewed", profile && !owner && session?.account.id !== profile.account.id ? profile.account.id : null, "profile");
  async function showMore() {
    if (!cursor || moreBusy) return;
    setMoreBusy(true);
    setMoreError("");
    try {
      const page = await api<PublicProfile>("/api/accounts/" + encodeURIComponent(accountId) + "/profile?cursor=" + encodeURIComponent(cursor));
      setMore((current) => {
        const seen = new Set([...current, ...(profile?.collections ?? [])].map((item) => item.id));
        return [...current, ...page.collections.filter((item) => !seen.has(item.id))];
      });
      setCursor(page.nextCursor ?? null);
    } catch (error) {
      setMoreError(errorText(error));
    } finally { setMoreBusy(false); }
  }
  if (blockedNow) return <BlockedProfile id={blockedNow.id} name={blockedNow.name} onUnblocked={() => { setBlockedNow(null); result.reload(); }} />;
  if (result.loading && !profile) return <Loading text="Opening the profile…" />;
  if (result.error && unavailable(result.error)) {
    return <section className="ct-portfolio"><h1>This profile is unavailable.</h1><Link className="ct-portfolio-back" href="/">Return to feed</Link></section>;
  }
  if (result.error) return <Problem message={result.error} retry={result.reload} />;
  if (!profile) return null;
  if (profile.deactivated) return <DeactivatedProfile notice={profile.deactivated} />;
  if (offerings.loading && !offerings.data && opened.current !== accountId) return <Loading text="Opening the profile…" />;
  const collections = [...profile.collections, ...more];
  const offered = (offerings.data?.items ?? []).filter(item => item.status === "active");
  // Someone who offers something leads with looks and prices; everyone else with their collections.
  const maker = offered.length > 0;
  const collectionsBlock = <section className="ct-collections-block" aria-label="Profile collections">
    <h2>Collections</h2>
    {!collections.length && (own ? <><p>Choose a collection when you add your first post.</p><Link className="ct-button" href="/studio/">Create a post</Link></> : <p>No published collections yet.</p>)}
    {collections.length > 0 && <div className="ct-albums">
      {collections.map((collection, index) => <Link key={collection.id} className="ct-album" href={collectionPath(collection.id)}>
        <AlbumCover name={collection.name} covers={collection.covers} lowData={lowData} first={!maker && index === 0} />
        <div className="ct-album-summary">
          <div>
            <h3>{collection.name}</h3>
            <small>{collection.publishedCount} {collection.publishedCount === 1 ? "post" : "posts"}</small>
          </div>
          <span className="ct-open-album">Open collection</span>
        </div>
      </Link>)}
    </div>}
    {cursor && <button type="button" className="ct-button ct-button-soft" onClick={() => void showMore()} disabled={moreBusy}>{moreBusy ? "Opening…" : "Show more collections"}</button>}
    {moreError && <Problem message={moreError} retry={() => void showMore()} />}
  </section>;
  return <div className="ct-portfolio">
    <Link className="ct-portfolio-back" href={owner ? "/explore/" : "/"}><span aria-hidden="true">‹</span> {owner ? "Explore" : "Back to feed"}</Link>
    <header className="ct-portfolio-head">
      <div className="ct-portrait">
        <Portrait url={profile.account.portraitUrl} name={profile.account.displayName} size={112} />
      </div>
      <div>
        <div className="ct-portfolio-top">
          <div>
            <h1>{profile.account.displayName}</h1>{profile.account.curated && <CuratedBadge />}{profile.account.organizationType && <OrganizationTypeBadge type={profile.account.organizationType} />}{profile.editable?.hiddenByMatlao && <p className="ct-info">Matlao hid your profile photo and bio from other people. You still see them here.</p>}
            {profile.account.handle && <p className="ct-handle">@{profile.account.handle}</p>}
          </div>
          {own ? <button type="button" className="ct-button" onClick={() => { setAtPortrait(false); setEditing((open) => !open); }} aria-expanded={editing}>{editing ? "Close editor" : "Edit profile"}</button> : <div className="ct-portfolio-actions"><FollowControl accountId={profile.account.id} name={profile.account.displayName} following={profile.followedByViewer} />
          <ShareProfile account={profile.account} linkKey={makerKey} />
          {!own && <ProfileMenu id={profile.account.id} name={profile.account.displayName} onChoose={setChosen} />}</div>}
        </div>
        {!own && chosen && <ProfileAction action={chosen} id={profile.account.id} name={profile.account.displayName} onBlocked={() => setBlockedNow({ id: profile.account.id, name: profile.account.displayName })} />}
        {!own && !session?.account.managed && profile.account.takesAsks && <AskPerson person={profile.account} soft={maker} />}
        {own && <PortraitNotice profile={profile} editing={editing} onChoose={() => { setAtPortrait(true); setEditing(true); }} onOpened={result.reload} />}
        {own && editing && profile.editable && <ProfileEditor profile={profile} atPortrait={atPortrait} onSaved={() => { setEditing(false); result.reload(); }} />}
        <p className="ct-portfolio-counts">
          <span><strong>{profile.followerCount}</strong> {profile.followerCount === 1 ? "follower" : "followers"}</span>
          <span><strong>{profile.followingCount}</strong> following</span>
          <span><strong>{profile.collectionCount}</strong> {profile.collectionCount === 1 ? "collection" : "collections"}</span>
          <span><strong>{profile.postCount}</strong> {profile.postCount === 1 ? "post" : "posts"}</span>
        </p>
        {(profile.bio.length > 0 || own) && <div className="ct-portfolio-bio">
          {profile.bio.map((part, index) => {
            const href = safeHref(part.href);
            return href ? <a key={index} href={href} target="_blank" rel="noopener noreferrer ugc">{part.text}</a> : <span key={index}>{part.text}</span>;
          })}
          {own && profile.editable?.bioHidden && <p>Your saved bio is hidden on this plan.</p>}
        </div>}
        <div className="ct-portfolio-place">
          <p>{profile.account.location}</p>
          {own && <Link href="/account/">Account settings</Link>}
        </div>
        {!own && maker && <MakerSummary reviews={reviews.data?.summary ?? null} booking={booking.data} offered={offered} />}
        {own && (maker ? <ShareYourPage profile={profile} booking={booking.data} hasService={offered.some(item => item.kind === "service")} /> : <InviteNudge place="profile" />)}
      </div>
    </header>
    {maker ? <MakerLooks posts={profile.posts} /> : collectionsBlock}
    <ProfileOfferings accountId={profile.account.id} name={profile.account.displayName} own={own} list={offerings} booking={booking.data} makerKey={makerKey} />
    <SellerReviews sellerId={profile.account.id} reviews={reviews} />
    {maker && collectionsBlock}
    {own && <section className="ct-me-pages" aria-labelledby="ct-me-pages"><h2 id="ct-me-pages">Your pages</h2><nav className="mn-me-links ct-me-links" aria-labelledby="ct-me-pages">
      <Link href="/account/#invite"><Icon name="gift" size={19} /> Invite friends</Link>
      <Link href="/people/"><Icon name="makers" size={19} /> People</Link>
      <Link href="/listings/"><Icon name="bag" size={19} /> Your products and services</Link>
      <Link href="/activity/"><Icon name="activity" size={19} /> Activity</Link>
      <Link href="/library/"><Icon name="collection" size={19} /> Media library</Link>
      <Link href="/saved/"><Icon name="saved" size={19} /> Saved posts</Link>
      {session && !session.account.managed && <Link href="/plans/"><Icon name="user" size={19} /> {session.account.plan !== "Free" ? "Manage membership" : sells(session, "plans") ? "Upgrade" : "Membership"}</Link>}
      {session && sells(session, "promotions") && <Link href="/promote/"><Icon name="discover" size={19} /> Promote a post</Link>}
      <Link href="/rankings/"><Icon name="rankings" size={19} /> Rankings</Link>
    </nav></section>}
  </div>;
}

export function ConnectedProfile({ profileId }: { profileId?: string }) {
  const asked = useSearchParams().get("id");
  const id = profileId ?? asked;
  if (!id) return <div className="ct-page"><p>Open a profile from a post.</p></div>;
  return <div className="ct-page"><PortfolioView key={id} accountId={id} /></div>;
}

function OwnerWelcome() {
  return <section className="ct-account-welcome">
    <h1>Your profile</h1>
    <p>Sign in to see your posts, collections, products and services in one place.</p>
    <GuestActions to="/me/" />
  </section>;
}

export function ConnectedOwnerPortfolio() {
  const { session, status, error, refresh } = useSession();
  if (status === "loading") return <div className="ct-page"><Loading text="Opening your profile…" /></div>;
  if (status === "error") return <div className="ct-page"><Problem message={error} retry={refresh} /></div>;
  if (!session) return <div className="ct-page"><OwnerWelcome /></div>;
  return <div className="ct-page"><PortfolioView accountId={session.account.id} owner /></div>;
}

/** Shown right after Block: no Follow, posts, collections or offerings, and an Unblock that undoes it in place. */
function BlockedProfile({ id, name, onUnblocked }: { id: string; name: string; onUnblocked: () => void }) {
  const { session } = useSession();
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  async function unblock() {
    if (!session || busy) return;
    setBusy(true); setIssue("");
    try { await setBlocked(id, false, session.csrfToken); onUnblocked(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <section className="ct-portfolio ct-portfolio-blocked" aria-labelledby="ct-blocked-title">
    <Link className="ct-portfolio-back" href="/"><span aria-hidden="true">‹</span> Back to feed</Link>
    <h1 id="ct-blocked-title">You blocked {name}</h1>
    <p role="status">You will not see each other’s posts or comments, they cannot follow you or send you enquiries, and any follows between you have ended.</p>
    {issue && <Problem message={issue} />}
    <div className="ct-actions"><button type="button" className="ct-button ct-button-soft" disabled={busy} onClick={() => void unblock()}>{busy ? "Unblocking…" : "Unblock " + name}</button><Link className="ct-text-link" href="/account/#blocked">Blocked accounts</Link></div>
  </section>;
}

type ProfileChoice = "report" | "block" | "moderate";

/** v10's ••• on someone else's profile, beside Follow. What it opens appears in place, under the name. */
function ProfileMenu({ id, name, onChoose }: { id: string; name: string; onChoose: (choice: ProfileChoice | null) => void }) {
  const { session, status } = useSession();
  const menuId = useId();
  const [menu, setMenu] = useState(false);
  const around = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  // As the phone's More: a press beside it closes it and leaves the focus where the press puts it; Escape goes back to the button.
  useEffect(() => {
    if (!menu) return;
    const away = (event: PointerEvent) => { if (!around.current?.contains(event.target as Node)) setMenu(false); };
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") { setMenu(false); button.current?.focus(); } };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", key); };
  }, [menu]);
  const staff = session?.capabilities.editorialReview === true;
  if (!session) return status === "loading" ? null : <ReportMember kind="profile" id={id} label="•••" title={"Report " + name + "’s profile"} />;
  function choose(value: ProfileChoice) { onChoose(value); setMenu(false); }
  return <div ref={around} className="ct-profile-menu" onBlur={event => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setMenu(false); }}>
    <button ref={button} type="button" className="ct-more-button" aria-label={"More for " + name} aria-expanded={menu} aria-controls={menuId} onClick={() => { setMenu(value => !value); onChoose(null); }}>•••</button>
    {menu && <div id={menuId} className="ct-profile-menu-list" role="group" aria-label={"Actions for " + name}>
      <button type="button" onClick={() => choose("report")}>Report this profile</button>
      <button type="button" onClick={() => choose("block")}>Block {name}</button>
      {staff && <button type="button" onClick={() => choose("moderate")}>Moderate</button>}
    </div>}
  </div>;
}

function ProfileAction({ action, id, name, onBlocked }: { action: ProfileChoice; id: string; name: string; onBlocked: () => void }) {
  const panel = useRef<HTMLDivElement>(null);
  // Report puts the cursor in its first field; the others start at the panel, so the keyboard follows.
  useEffect(() => { if (action !== "report") panel.current?.focus(); }, [action]);
  return <div className="ct-profile-action" ref={panel} tabIndex={-1}>
    {action === "report" && <ReportMember startOpen kind="profile" id={id} label="Report this profile" title={"Report " + name + "’s profile"} />}
    {action === "block" && <BlockAccount startOpen accountId={id} name={name} onChanged={blocked => { if (blocked) onBlocked(); }} />}
    {action === "moderate" && <ModerationPanel startOpen kind="profile" id={id} />}
  </div>;
}

/**
 * M-100: what everyone else sees for a deactivated account. A self-deactivation reads as the
 * owner's choice; a moderation deactivation names the rules and the possible review. An account
 * suspended in AccessLobby (M-149) is only "unavailable": visitors are not told why.
 */
function DeactivatedProfile({ notice }: { notice: NonNullable<PublicProfile["deactivated"]> }) {
  const moderation = notice.by === "moderation", unavailable = notice.by === "unavailable";
  return <div className="ct-page"><section className={"dz-deactivated" + (moderation ? " dz-deactivated-moderation" : "")} role="status" aria-labelledby="dz-deactivated-title">
    <span className="dz-deactivated-mark" aria-hidden="true">{moderation ? "!" : "–"}</span>
    <h1 id="dz-deactivated-title">{moderation ? "Account deactivated by Matlao" : unavailable ? "Account unavailable" : "Account deactivated"}</h1>
    <p>{unavailable ? "This profile and its posts can’t be seen right now." : notice.message}</p>
    {unavailable ? null : moderation
      ? <p className="ct-muted">Its posts and profile are hidden while it is under review. See the <Link href="/rules/">community rules</Link>.</p>
      : <p className="ct-muted">Its owner chose to hide it. They can bring it back at any time.</p>}
    <Link className="ct-button ct-button-soft" href="/explore/">Explore Matlao</Link>
  </section></div>;
}
