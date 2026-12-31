"use client";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import Icon from "@/components/Icon";
import { api, errorText } from "./api";
import { ModerationPanel } from "./StaffModeration";
import { ReportPost } from "./Discussion";
import type { Attachment, Attachments, Offering, Page, Place, Post, Thread } from "./contracts";
import { postPath, profilePath, signInPath } from "./mode";
import { GuestCreate } from "./guest-prompt";
import { lazyPart } from "./lazy-part";
import { Receipt } from "./Receipt";
import { useResource } from "./resource";
import { postAttachmentsPath, profileBookingPath } from "./page-paths";
import { useSession } from "./session";
import { viewerScope } from "./social-scope";
import { Loading, Problem } from "./Shell";
import { OfferingReviews } from "./Reviews";
import "./v10-studio.css";
import "./v10-account.css";
import { useFocusReturn } from "./focus-return";
import { BookButton, BookingOptions, KnownBookingOptions, useBookingFees, useMakerLinkKey, type BookingPage } from "./bookings-shared";
import { bookingNote, formatPrice, offeringDuration } from "./offer-price";
import { OfferCover, offerRating } from "./OfferCover";
import { OfferLine } from "./OfferLine";
import { calm, callName, firstWords, initialsOf, offerPlaces, offersLabel, summaryOf } from "./offer-words";
import { PostFrame } from "./PostMedia";
import { bookPath, nextFreeTime } from "./maker-link";
import { LongText } from "./LongText";
import { FreeTimes, OtherClock } from "./maker-page";
import { PushOffer } from "./PushOffer";
import "./v10-post-detail.css";

// Visitors never add or attach anything, so that code loads only for the person whose post it is (M-180).
const OwnAttachment = lazyPart(() => import("./OwnOfferings").then(module => module.OwnAttachment), "Attaching a product or service didn’t load.");
const AddMyService = lazyPart(() => import("./OtherServices").then(module => module.AddMyService), "Adding your service didn’t load.");
const OthersSwitch = lazyPart(() => import("./OtherServices").then(module => module.OthersSwitch), "This setting didn’t load.");

export { formatPrice as offeringPrice, offeringDuration } from "./offer-price";

/** v10's From / Approx. time facts; "Ask the provider" where the provider gave none. */
export function OfferingFacts({ offering }: { offering: Offering }) {
  if (!offering.price && !offering.durationMinutes && !offering.homeVisits) return null;
  return <dl className="ld-facts">
    <div><dt>From</dt><dd>{offering.price ? formatPrice(offering.price) : "Ask the provider"}</dd></div>
    {offering.kind === "service" && <div><dt>Approx. time</dt><dd>{offering.durationMinutes ? offeringDuration(offering.durationMinutes) : "Ask the provider"}</dd></div>}
    {offering.homeVisits && <div><dt>Home visits</dt><dd>Comes to you</dd></div>}
  </dl>;
}

function areaKey(place: Place) { return place.id || place.name; }

/**
 * The post page's Services tab: a service-area filter, what the author chose told in full (their own, or
 * somebody else's service they recommend), then a line for every provider who added a similar service
 * (v10 look/Services.tsx, redrawn in M-220).
 */
export function PostOfferings({ post, linkKey, shown, onCount, onChanged }: { post: Post; linkKey?: string; /** Its tab is open. */ shown: boolean; onCount?: (count: number) => void; /** The post itself says what it shows, so it is read again too. */ onChanged?: () => void }) {
  const { session, status } = useSession();
  const here = postPath(post.id, linkKey) + "#services";
  const selectId = useId();
  const [areaId, setAreaId] = useState("");
  const attachments = useResource<Attachments>(postAttachmentsPath(post.id, linkKey), session?.account.id ?? "guest");
  /** Said where it stays: what was pressed is gone once the list is read again. */
  const [receipt, setReceipt] = useState("");
  const done = (words: string) => { setReceipt(words); changed(); };
  const takenOff = () => done("Your service is off this post.");
  const changed = () => { attachments.reload(); onChanged?.(); };
  const owner = session?.account.id === post.accountId;
  const items = attachments.data?.items ?? [];
  useEffect(() => { if (attachments.data) onCount?.(attachments.data.items.length); }, [attachments.data, onCount]);
  // The author's choice first, whoever's service it is.
  const chosen = items.find(item => item.kind !== "third_party_service");
  // The free times are one read for the author's choice alone, made once somebody looks at the services (M-111).
  // Afterwards it stays, so that going back to the comments does not take the times away.
  const [looked, setLooked] = useState(shown);
  if (shown && !looked) setLooked(true);
  const booking = useResource<BookingPage>(looked && chosen?.offering.kind === "service" && chosen.offering.accountId !== session?.account.id ? profileBookingPath(chosen.offering.accountId) : null, viewerScope(session));
  const free = chosen && booking.data?.times[chosen.offering.id]?.[0];
  const others = items.filter(item => item.kind === "third_party_service");
  const areas = new Map<string, Place>();
  for (const item of items) for (const place of [item.offering.place, ...item.offering.serviceAreas]) if (place) areas.set(areaKey(place), place);
  const desired = areaId ? areas.get(areaId) : undefined;
  const covers = (offering: Offering) => !desired || [offering.place, ...offering.serviceAreas].some(place => place && areaKey(place) === areaKey(desired));
  const matches = others.filter(item => covers(item.offering));
  const published = post.status === "published" && (post.visibility ?? "public") === "public";
  // One service for each provider on a post: whoever has one here takes it off in its own sheet.
  const mayAdd = Boolean(session) && !owner && !session!.account.managed && session!.capabilities.publishing && attachments.data?.othersMayAdd === true && !items.some(item => item.offering.accountId === session!.account.id);
  const outside = chosen && desired && chosen.offering.kind === "service" && !covers(chosen.offering);
  return <BookingOptions offerings={items.map(item => item.offering)}><section className="ld-services ct-post-offerings" aria-label="Products and services">
    {owner && <OwnAttachment postId={post.id} current={chosen} onChanged={changed} />}
    {attachments.loading && !attachments.data ? <Loading text="Opening services…" /> : attachments.error ? <Problem message={attachments.error} retry={attachments.reload} /> : <>
      {areas.size > 1 && <div className="ld-filterhead">
        <label htmlFor={selectId}>Desired service area</label>
        <div className="ld-area-select">
          <select id={selectId} value={desired ? areaId : ""} onChange={event => setAreaId(event.target.value)}>
            <option value="">All service areas</option>
            {[...areas.entries()].sort((x, y) => x[1].name.localeCompare(y[1].name, "en")).map(([key, place]) => <option key={key} value={key}>{place.name}</option>)}
          </select>
          <Icon name="down" size={18} />
        </div>
      </div>}
      {chosen && <div id="original-service">
        {outside && <p className="ct-field-note">Outside your selected area · {desired!.name}</p>}
        <OfferStory offering={chosen.offering} attachment={chosen} author={post.author} onTakenOff={takenOff} postId={post.id} returnTo={here} linkKey={linkKey} booking={booking.data} />
        {free && <OtherClock timeZone={booking.data!.timeZone} sample={free} />}
      </div>}
      {matches.length > 0 ? <div className="ld-alternative-offers">
        <h3>{desired ? "Similar services in " + desired.name : "Similar services"}</h3>
        <p className="ld-alternative-intro">{matches.length > 1 ? "These providers" : "This provider"} added their own service here. The post is by {post.author.displayName}, and its photos may not be their work, so ask to see some.</p>
        <ul className="ld-offerlist">{matches.map(item => <li key={item.id}><OtherOffer post={post} attachment={item} linkKey={linkKey} onTakenOff={takenOff} /></li>)}</ul>
      </div> : (desired || !chosen) && <div className="ld-empty" role="status">
        {desired ? <>No other providers on this post list {desired.name} as a service area. <button className="ld-link-button" type="button" onClick={() => setAreaId("")}>Show all service areas</button></>
          : "Nothing is attached to this post."}
      </div>}
      <Receipt words={receipt} />
      {mayAdd && <AddMyService postId={post.id} author={post.author.displayName} onOpened={() => setReceipt("")} onAdded={() => done("Your service is on this post now.")} />}
      {owner && published && ["Pro", "Max", "Ultra"].includes(session!.account.plan) && attachments.data?.othersMayAdd !== undefined && <OthersSwitch postId={post.id} allow={attachments.data.othersMayAdd} onChanged={changed} />}
      {status === "guest" && (chosen || matches.length > 0) && <GuestCreate to={here} />}
    </>}
  </section></BookingOptions>;
}

/** A service its provider added: the same line as in the feed, with their name. */
function OtherOffer({ post, attachment, linkKey, onTakenOff }: { post: Post; attachment: Attachment; linkKey?: string; onTakenOff: () => void }) {
  const bookable = Boolean(useBookingFees(attachment.offering.id));
  return <OfferLine post={post} offering={summaryOf(attachment.offering, bookable)} attachment={attachment} linkKey={linkKey} onTakenOff={onTakenOff} />;
}

/**
 * One product or service, told as part of the post (M-220): its photos with the name and price on them,
 * who does it, when they are free, their own words, what clients said, and one main step. The sheet over
 * the feed, the post's Services and the maker's page all show this; the sheet draws the cover itself.
 */
export function OfferStory(props: StoryProps) {
  const story = <Story {...props} />;
  return props.inSheet ? <KnownBookingOptions services={props.booking?.services ?? {}}>{story}</KnownBookingOptions> : story;
}

type StoryProps = {
  offering: Offering; postId?: string; returnTo?: string; linkKey?: string; hideOwner?: boolean;
  /** How it is in the post, and whose post that is. */ attachment?: Attachment; author?: Post["author"];
  /** Their free times (M-202), where the page has read them. */ booking?: BookingPage | null;
  /** Their link's key, when the client came by it. */ makerKey?: string | null;
  /** The post already said it takes bookings. */ bookable?: boolean; inSheet?: boolean;
  /** Back from signing in to ask: the message is open. */ asking?: boolean;
  /** In a sheet over a list of posts: the way into the post. */ postHref?: string;
  /** Its provider took it off the post. */ onTakenOff?: () => void;
};

function Story({ offering, postId, attachment, author, returnTo, linkKey, hideOwner, booking, makerKey, bookable = false, inSheet = false, asking, postHref, onTakenOff }: StoryProps) {
  const { session } = useSession();
  const cameBy = useMakerLinkKey(offering.accountId, makerKey);
  const fees = useBookingFees(offering.id);
  const mine = session?.account.id === offering.accountId;
  const places = offerPlaces(offering);
  const names = [offering.owner.displayName, ...places];
  const takes = Boolean(fees) || bookable;
  const video = offering.media.find(item => item.kind === "video" && item.url);
  const rating = offerRating(offering.reviews);
  const recommended = attachment?.kind === "recommended";
  const added = attachment?.kind === "third_party_service";
  const others = attachment?.recommendedBy ?? 0;
  return <article className="ct-offer-story" aria-label={calm(offering.name, names) + " from " + offering.owner.displayName}>
    {!inSheet && <OfferCover offering={summaryOf(offering, takes)} photos={offering.media.filter(item => item.kind === "image" && item.url)} level="h3" />}
    <div className="ct-offer-told">
      {!hideOwner ? <div className="ct-offer-by">
        <Link href={profilePath(offering.owner.id)} className="ld-makerlink">
          <span className="ld-offer-avatar" aria-hidden="true">{initialsOf(offering.owner.displayName)}</span>
          <span><small>Offered by</small><strong>{offering.owner.displayName}</strong><span className="ld-offerloc">{places.join(", ")}</span></span>
          <span className="ct-offer-visit">View profile</span>
        </Link>
      </div> : null}
      {rating && <p className="ct-offer-rated">{rating}</p>}
      {author && (recommended || added || postHref) && <p className={"ct-offer-shared" + (recommended ? "" : " is-plain")}>
        {recommended && <span>{attachment.paid ? <><strong>Paid partnership.</strong> {author.displayName} is paid or given something to share this.</>
          : others > 1 ? <><strong>Recommended by {others} people on Matlao</strong>, {author.displayName} among them.</> : <strong>Recommended by {author.displayName}</strong>}</span>}
        {added && <span>{mine ? "You" : offering.owner.displayName} added this to {author.displayName}’s post. The photos there may not be {mine ? "your" : "their"} work.</span>}
        {postHref && <Link href={postHref}>{recommended ? "View their post" : "View the post"}</Link>}
      </p>}
      {offering.description && <LongText className="ct-offer-said" text={calm(offering.description, names)} about={calm(offering.name, names)} />}
      {booking && !mine && <FreeTimes offering={offering} times={booking.times[offering.id] ?? []} timeZone={booking.timeZone} href={at => bookPath(offering, { linkKey: cameBy, at })} />}
      {video && <PostFrame item={video} label={"Video of " + calm(offering.name, names)} lazy />}
      <OfferingReviews offeringId={offering.id} sellerId={offering.accountId} summary={offering.reviews} preview={inSheet} />
      {offering.kind === "service" && (mine || offering.recommendable) && session && !session.account.managed && session.capabilities.publishing && <Link className="ct-offer-share" href={"/studio/?service=" + encodeURIComponent(offering.id)}><Icon name="plus" size={18} />{mine ? "Show this in a post" : "Recommend this in a post"}</Link>}
      {(recommended || added) && mine && postId && <TakeOff postId={postId} chosenByAuthor={recommended} author={author?.displayName ?? "the author"} onDone={onTakenOff} />}
      {attachment && attachment.kind !== "own" && !mine && postId && <ReportPost postId={postId} attachmentId={attachment.id} label={"Report " + offering.name} returnTo={returnTo} linkKey={linkKey} />}
      <ModerationPanel kind="offering" id={offering.id} />
    </div>
    <div className={"ct-offer-actions" + (takes ? " has-booking" : "")}>
      {mine ? <Link className="ac-button" href="/listings/">Edit your {offering.kind}</Link> : <>
        <BookButton offering={offering} linkKey={makerKey} plain known={bookable} />
        <EnquiryButton offering={offering} postId={postId} returnTo={returnTo} asking={asking} />
        {(fees || !session) && <small className="ct-offer-note">{fees ? bookingNote(fees, offering.price) + " " : ""}{!session && "You’ll sign in first."}</small>}
      </>}
    </div>
  </article>;
}

/** The viewer's own service on somebody else's post. It is theirs, so they can take it off again. */
function TakeOff({ postId, author, chosenByAuthor, onDone }: { postId: string; author: string; /** They recommended it; otherwise the provider added it. */ chosenByAuthor: boolean; onDone?: () => void }) {
  const { session } = useSession();
  const [sure, setSure] = useState(false);
  const { trigger, close } = useFocusReturn(setSure);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [off, setOff] = useState(false);
  async function takeOff() {
    if (busy) return;
    setBusy(true); setIssue("");
    try {
      await api("/api/posts/" + encodeURIComponent(postId) + "/attachment", { method: "DELETE", csrfToken: session!.csrfToken });
      setOff(true); onDone?.();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  if (off) return <p className="ct-success-text" role="status">Your service is off this post.</p>;
  return <div className="ct-offer-takeoff">
    {sure ? <div role="group" aria-label="Take your service off this post">
      <p>{chosenByAuthor ? author + " is told, and cannot put it back in this post." : "You can add it again later."}</p>
      <div className="ac-chips"><button type="button" className="ac-button" autoFocus disabled={busy} onClick={() => void takeOff()}>{busy ? "Taking it off…" : "Take it off"}</button><button type="button" disabled={busy} onClick={close}>Keep it</button></div>
    </div> : <button ref={trigger} type="button" className="ct-text-button" onClick={() => setSure(true)}>Take your service off this post</button>}
    {!sure && chosenByAuthor && <p className="ct-field-note">To stop all recommendations, open <Link className="ct-text-link" href="/account/#settings">Settings</Link>.</p>}
    {issue && <Problem message={issue} />}
  </div>;
}

/** Asking opens a short message in place, never a popup (v10), with words that can be sent as they are (M-220). */
export function EnquiryButton({ offering, postId, returnTo, asking = false }: { offering: Offering; postId?: string; returnTo?: string; /** Back from signing in to ask: the message is open. */ asking?: boolean }) {
  const { session } = useSession();
  const fieldId = useId();
  const [open, setOpen] = useState(asking);
  const { trigger: enquire, close: closeEnquiry } = useFocusReturn(setOpen);
  const [message, setMessage] = useState(() => firstWords(offering));
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [sent, setSent] = useState("");
  const request = useRef<{ payload: string; id: string } | null>(null);
  async function send(event: FormEvent) {
    event.preventDefault();
    if (!session || !message.trim() || busy) return;
    const value = { offeringId: offering.id, ...(postId ? { postId } : {}), message: message.trim() };
    const payload = JSON.stringify(value);
    if (request.current?.payload !== payload) request.current = { payload, id: crypto.randomUUID() };
    setBusy(true); setIssue("");
    try {
      const result = await api<{ enquiry: Thread }>("/api/enquiries", { method: "POST", csrfToken: session.csrfToken, body: { ...value, clientRequestId: request.current.id } });
      setSent(result.enquiry.id); setOpen(false); setMessage(firstWords(offering)); request.current = null;
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  const ask = "Ask " + callName(offering.owner);
  if (session?.account.id === offering.accountId) return <span className="ct-field-note">Yours</span>;
  if (!session) return <a className="ac-button" href={signInPath(returnTo ?? (postId ? postPath(postId) + "#services" : "/"))}>{ask}</a>;
  if (session.account.managed) return <span className="ct-field-note">Curated accounts don’t send messages.</span>;
  if (!session.capabilities.enquiries) return <span className="ct-field-note">Messages are temporarily unavailable.</span>;
  if (sent) return <><p className="ac-inquire-sent" role="status">Sent to {offering.owner.displayName}. Their reply arrives in Activity. <Link className="ac-text" href={"/activity/?thread=" + encodeURIComponent(sent)}>Open your message</Link></p><PushOffer about="enquiry" /></>;
  return <div className="ac-inquire">
    {open ? <form onSubmit={event => void send(event)} onKeyDown={event => { if (event.key !== "Escape") return; event.preventDefault(); /* not the sheet around it */ if (!busy) closeEnquiry(); }}>
      <label htmlFor={fieldId}>Message to {offering.owner.displayName}</label>
      <textarea id={fieldId} autoFocus required rows={3} maxLength={5000} value={message} onChange={event => setMessage(event.target.value)} disabled={busy} />
      <small>Only {offering.owner.displayName} sees this. Their reply arrives in Activity.</small>
      <div className="ac-chips">
        <button className="ac-button" type="submit" disabled={busy || !message.trim()}>{busy ? "Sending…" : "Send"}</button>
        <button type="button" disabled={busy} onClick={closeEnquiry}>Cancel</button>
      </div>
      {issue && <Problem message={issue} />}
    </form> : <button ref={enquire} type="button" className="ac-button" onClick={() => { setIssue(""); setOpen(true); }}>{ask}</button>}
  </div>;
}

/**
 * A member's products and services on their profile (v10 "Products and services"). Anyone can
 * see another member's active offerings and enquire; the owner sees theirs with a link to manage them.
 * The profile reads the list and the booking part with its own (M-202).
 */
export function ProfileOfferings({ accountId, name, own, list, booking, makerKey }: { accountId: string; name: string; own: boolean; list: { data: Page<Offering> | null; error: string; loading: boolean; reload: () => void }; booking: BookingPage | null; makerKey: string | null }) {
  const { status } = useSession();
  const next = nextFreeTime(booking);
  const here = "/profile/?id=" + encodeURIComponent(accountId) + "#products";
  const items = (list.data?.items ?? []).filter(item => item.status === "active");
  if (!own && list.data && !items.length) return null;
  return <section className="ld-services ct-profile-offerings" id="products" aria-labelledby="profile-offerings-heading">
    <div className="ct-section-heading"><h2 id="profile-offerings-heading">{own ? "Your products and services" : items.length ? offersLabel(items) : "Products and services"}</h2>{own && <Link className="ct-text-link" href="/listings/">Manage</Link>}</div>
    {list.loading && !list.data ? <Loading text="Opening products and services…" /> : list.error ? <Problem message={list.error} retry={list.reload} />
      : !items.length ? <p className="ct-muted">Add a product or service, then attach it to a post. <Link className="ct-text-link" href="/listings/">Add one</Link></p>
      : <KnownBookingOptions services={booking?.services ?? {}}><ul className="ld-offerlist ct-profile-offerlist">{items.map(item => <li key={item.id}><OfferStory offering={item} hideOwner returnTo={here} booking={booking} makerKey={makerKey} /></li>)}</ul></KnownBookingOptions>}
    {!own && next && <OtherClock timeZone={booking!.timeZone} sample={next} />}
    {!own && items.length > 0 && <p className="ld-alternative-intro">Your messages go to {name}. Their reply arrives in Activity.</p>}
    {!own && items.length > 0 && status === "guest" && <GuestCreate to={here} />}
  </section>;
}
