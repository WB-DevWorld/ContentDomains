"use client";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import Icon from "@/components/Icon";
import { api, errorText } from "./api";
import { ModerationPanel } from "./StaffModeration";
import { ReportPost } from "./Discussion";
import type { Attachment, Offering, Page, Place, Post, Thread } from "./contracts";
import { postPath, profilePath, signInPath } from "./mode";
import { GuestCreate } from "./guest-prompt";
import { lazyPart } from "./lazy-part";
import { useResource } from "./resource";
import { postAttachmentsPath } from "./page-paths";
import { useSession } from "./session";
import { Loading, Problem } from "./Shell";
import { OfferingReviews } from "./Reviews";
import "./v10-studio.css";
import "./v10-account.css";
import { useFocusReturn } from "./focus-return";
import { BookButton, BookingOptions, KnownBookingOptions, bookingNote, useBookingFees, useMakerLinkKey, type BookingPage } from "./bookings-shared";
import { formatPrice, offeringDuration } from "./offer-price";
import { OfferCover, offerRating } from "./OfferCover";
import { OfferLine } from "./OfferLine";
import { calm, callName, firstWords, offerPlaces, summaryOf } from "./offer-words";
import { PostFrame } from "./PostMedia";
import { bookPath, nextFreeTime } from "./maker-link";
import { FreeTimes, OtherClock } from "./maker-page";
import "./v10-post-detail.css";

// Visitors never add or attach anything, so that code loads only for the person whose post it is (M-180).
const OwnAttachment = lazyPart(() => import("./OwnOfferings").then(module => module.OwnAttachment), "Attaching a product or service didn’t load.");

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
 * The post page's Services tab: a service-area filter, the author's own offering told in full, then a
 * line for everybody else who attached a similar service (v10 look/Services.tsx, redrawn in M-220).
 */
export function PostOfferings({ post, linkKey, onCount }: { post: Post; linkKey?: string; onCount?: (count: number) => void }) {
  const { session, status } = useSession();
  const here = postPath(post.id, linkKey) + "#services";
  const selectId = useId();
  const [areaId, setAreaId] = useState("");
  const attachments = useResource<Page<Attachment>>(postAttachmentsPath(post.id, linkKey), session?.account.id ?? "guest");
  const owner = session?.account.id === post.accountId;
  const items = attachments.data?.items ?? [];
  useEffect(() => { if (attachments.data) onCount?.(attachments.data.items.length); }, [attachments.data, onCount]);
  const own = items.find(item => item.kind === "own");
  const others = items.filter(item => item.kind !== "own");
  const areas = new Map<string, Place>();
  for (const item of items) for (const place of [item.offering.place, ...item.offering.serviceAreas]) if (place) areas.set(areaKey(place), place);
  const desired = areaId ? areas.get(areaId) : undefined;
  const covers = (offering: Offering) => !desired || [offering.place, ...offering.serviceAreas].some(place => place && areaKey(place) === areaKey(desired));
  const matches = others.filter(item => covers(item.offering));
  const outside = own && desired && own.offering.kind === "service" && !covers(own.offering);
  return <BookingOptions offerings={items.map(item => item.offering)}><section className="ld-services ct-post-offerings" aria-label="Products and services">
    {owner && <OwnAttachment postId={post.id} current={own} onChanged={attachments.reload} />}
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
      {own && <div id="original-service">
        {outside && <p className="ct-field-note">Outside your selected area · {desired!.name}</p>}
        <OfferStory offering={own.offering} postId={post.id} returnTo={here} linkKey={linkKey} />
      </div>}
      {matches.length > 0 ? <div className="ld-alternative-offers">
        <h3>{desired ? "Others in " + desired.name : "Others who do this"}</h3>
        <p className="ld-alternative-intro">The photos in this post are {post.author.displayName}’s work. Ask the others to show you theirs.</p>
        <ul className="ld-offerlist">{matches.map(item => <li key={item.id}><OtherOffer post={post} attachment={item} linkKey={linkKey} /></li>)}</ul>
      </div> : (desired || !own) && <div className="ld-empty" role="status">
        {desired ? <>No other providers on this post list {desired.name} as a service area. <button className="ld-link-button" type="button" onClick={() => setAreaId("")}>Show all service areas</button></>
          : "Nothing is attached to this post."}
      </div>}
      {status === "guest" && (own || matches.length > 0) && <GuestCreate to={here} />}
    </>}
  </section></BookingOptions>;
}

/** A service somebody else attached: the same line as in the feed, with their name. */
function OtherOffer({ post, attachment, linkKey }: { post: Post; attachment: Attachment; linkKey?: string }) {
  const bookable = Boolean(useBookingFees(attachment.offering.id));
  return <OfferLine post={post} offering={summaryOf(attachment.offering, bookable)} attachment={attachment} linkKey={linkKey} />;
}

/**
 * One product or service, told as part of the post (M-220): its photos with the name and price on them,
 * who does it, when they are free, their own words, what clients said, and one main step. The sheet over
 * the feed, the post's Services and the maker's page all show this; the sheet draws the cover itself.
 */
export function OfferStory({ offering, postId, attachmentId, returnTo, linkKey, hideOwner, booking, makerKey, bookable, inSheet = false }: {
  offering: Offering; postId?: string; attachmentId?: string; returnTo?: string; linkKey?: string; hideOwner?: boolean;
  /** On the maker's own page and in the sheet: their free times (M-202). */ booking?: BookingPage | null;
  /** Their link's key, when the client came by it. */ makerKey?: string | null;
  /** The post already said it takes bookings. */ bookable?: boolean; inSheet?: boolean;
}) {
  const story = <Story offering={offering} postId={postId} attachmentId={attachmentId} returnTo={returnTo} linkKey={linkKey} hideOwner={hideOwner} booking={booking} makerKey={makerKey} bookable={bookable} inSheet={inSheet} />;
  return inSheet ? <KnownBookingOptions services={booking?.services ?? {}}>{story}</KnownBookingOptions> : story;
}

function Story({ offering, postId, attachmentId, returnTo, linkKey, hideOwner, booking, makerKey, bookable = false, inSheet }: Parameters<typeof OfferStory>[0]) {
  const { session } = useSession();
  const cameBy = useMakerLinkKey(offering.accountId, makerKey);
  const fees = useBookingFees(offering.id);
  const mine = session?.account.id === offering.accountId;
  const places = offerPlaces(offering);
  const names = [offering.owner.displayName, ...places];
  const takes = Boolean(fees) || bookable;
  const video = offering.media.find(item => item.kind === "video" && item.url);
  const rating = offerRating(offering.reviews);
  return <article className="ct-offer-story" aria-label={calm(offering.name, names) + " from " + offering.owner.displayName}>
    {!inSheet && <OfferCover offering={summaryOf(offering, takes)} photos={offering.media.filter(item => item.kind === "image" && item.url)} level="h3" />}
    <div className="ct-offer-told">
      {!hideOwner ? <div className="ct-offer-by">
        <Link href={profilePath(offering.owner.id)} className="ld-makerlink">
          <span className="ld-offer-avatar" aria-hidden="true">{initialsOf(offering.owner.displayName)}</span>
          <span><strong>{offering.owner.displayName}</strong><span className="ld-offerloc">{places.join(", ")}</span></span>
        </Link>
        {rating && <span className="ct-offer-rated">{rating}</span>}
      </div> : rating && <p className="ct-offer-rated">{rating}</p>}
      {offering.description && <p className="ct-offer-said ct-preserve-text">{calm(offering.description, names)}</p>}
      {booking && !mine && <FreeTimes offering={offering} times={booking.times[offering.id] ?? []} timeZone={booking.timeZone} href={at => bookPath(offering, { linkKey: cameBy, at })} />}
      {video && <PostFrame item={video} label={"Video of " + calm(offering.name, names)} lazy />}
      <OfferingReviews offeringId={offering.id} sellerId={offering.accountId} summary={offering.reviews} preview={inSheet} />
      {attachmentId && postId && <ReportPost postId={postId} attachmentId={attachmentId} label={"Report " + offering.name} returnTo={returnTo} linkKey={linkKey} />}
      <ModerationPanel kind="offering" id={offering.id} />
    </div>
    <div className={"ct-offer-actions" + (takes ? " has-booking" : "")}>
      {mine ? <Link className="ac-button" href="/listings/">Edit your {offering.kind}</Link> : <>
        <BookButton offering={offering} linkKey={makerKey} plain known={bookable} />
        <EnquiryButton offering={offering} postId={postId} returnTo={returnTo} asking={inSheet && !attachmentId && location.hash === "#ask"} />
        {(fees || !session) && <small className="ct-offer-note">{fees ? bookingNote(fees, offering.price) + " " : ""}{!session && "You’ll sign in first."}</small>}
      </>}
    </div>
  </article>;
}

function initialsOf(name: string) {
  return name.split(/\s+/u).filter(Boolean).slice(0, 2).map(part => part[0]).join("").toUpperCase();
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
  if (sent) return <p className="ac-inquire-sent" role="status">Sent to {offering.owner.displayName}. Their reply arrives in Activity. <Link className="ac-text" href={"/activity/?thread=" + encodeURIComponent(sent)}>Open your message</Link></p>;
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
    <div className="ct-section-heading"><h2 id="profile-offerings-heading">{own ? "Your products and services" : "Products and services"}</h2>{own && <Link className="ct-text-link" href="/listings/">Manage</Link>}</div>
    {list.loading && !list.data ? <Loading text="Opening products and services…" /> : list.error ? <Problem message={list.error} retry={list.reload} />
      : !items.length ? <p className="ct-muted">Add a product or service, then attach it to a post. <Link className="ct-text-link" href="/listings/">Add one</Link></p>
      : <KnownBookingOptions services={booking?.services ?? {}}><ul className="ld-offerlist ct-profile-offerlist">{items.map(item => <li key={item.id}><OfferStory offering={item} hideOwner returnTo={here} booking={booking} makerKey={makerKey} /></li>)}</ul></KnownBookingOptions>}
    {!own && next && <OtherClock timeZone={booking!.timeZone} sample={next} />}
    {!own && items.length > 0 && <p className="ld-alternative-intro">Your messages go to {name}. Their reply arrives in Activity.</p>}
    {!own && items.length > 0 && status === "guest" && <GuestCreate to={here} />}
  </section>;
}
