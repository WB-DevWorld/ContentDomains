"use client";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import Icon from "@/components/Icon";
import { api, errorText } from "./api";
import { ModerationPanel } from "./StaffModeration";
import { ReportPost } from "./Discussion";
import type { Attachment, Offering, Page, Place, Post, Thread } from "./contracts";
import { postPath, profilePath, safeMediaUrl, signInPath } from "./mode";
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
import { BookButton, BookingOptions, KnownBookingOptions, offeringDuration, useMakerLinkKey, type BookingPage } from "./bookings-shared";
import { bookPath, nextFreeTime } from "./maker-link";
import { FreeTimes, OtherClock } from "./maker-page";
import "./v10-post-detail.css";

// Visitors never add or attach anything, so that code loads only for the person whose post it is (M-180).
const OwnAttachment = lazyPart(() => import("./OwnOfferings").then(module => module.OwnAttachment), "Attaching a product or service didn’t load.");

/** "GH₵320" for a minor-unit amount, like v10's Services card. */
export function offeringPrice(price: { minor: number; currency: string }) {
  const whole = price.minor % 100 === 0;
  try { return new Intl.NumberFormat("en-GH", { style: "currency", currency: price.currency, minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 }).format(price.minor / 100); }
  catch { return price.currency + " " + (price.minor / 100).toFixed(2).replace(/\.00$/u, ""); }
}

export { offeringDuration };

/** v10's From / Approx. time facts; "Ask the provider" where the provider gave none. */
export function OfferingFacts({ offering }: { offering: Offering }) {
  if (!offering.price && !offering.durationMinutes && !offering.homeVisits) return null;
  return <dl className="ld-facts">
    <div><dt>From</dt><dd>{offering.price ? offeringPrice(offering.price) : "Ask the provider"}</dd></div>
    {offering.kind === "service" && <div><dt>Approx. time</dt><dd>{offering.durationMinutes ? offeringDuration(offering.durationMinutes) : "Ask the provider"}</dd></div>}
    {offering.homeVisits && <div><dt>Home visits</dt><dd>Comes to you</dd></div>}
  </dl>;
}

function areaKey(place: Place) { return place.id || place.name; }

/**
 * The post page's Services tab, after v10 (look/Services.tsx): a service-area filter, the
 * creator's own offering pinned first, then other providers who attached a similar service.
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
      {own && <>
        <a className="ld-pinned-credit" href="#original-service">
          <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7"><path d="m14 3 7 7-3 1-4 4-.5 4L5 10.5l4-.5 4-4 1-3ZM9 15l-6 6" /></svg>
          <span>Pinned · Posted by {post.author.displayName}
            <small>{own.offering.name} · {[own.offering.place, ...own.offering.serviceAreas].filter(Boolean).map(place => place.name).filter((name, index, all) => all.indexOf(name) === index).join(", ")}</small>
            {outside && <small>Outside your selected area · {desired!.name}</small>}
          </span>
        </a>
        <div id="original-service"><PostOfferCard offering={own.offering} postId={post.id} original returnTo={here} linkKey={linkKey} /></div>
      </>}
      {matches.length > 0 ? <div className="ld-alternative-offers">
        <h3>{desired ? "Other providers in " + desired.name : "Other providers"}</h3>
        <p className="ld-alternative-intro">These providers offer a similar service. Ask to see their own work. The post stays credited to {post.author.displayName}.</p>
        <ul className="ld-offerlist">{matches.map(item => <li key={item.id}><PostOfferCard offering={item.offering} postId={post.id} attachmentId={item.id} returnTo={here} linkKey={linkKey} /></li>)}</ul>
      </div> : <div className="ld-empty" role="status">
        {desired ? <>No other providers on this post list {desired.name} as a service area. <button className="ld-link-button" type="button" onClick={() => setAreaId("")}>Show all service areas</button></>
          : own ? "No other providers have attached a service to this post yet." : "No products or services are attached to this post yet. Nothing here is required to enjoy the post."}
      </div>}
      {status === "guest" && (own || matches.length > 0) && <GuestCreate to={here} />}
    </>}
  </section></BookingOptions>;
}

/** One offering on a post, in v10's provider card: who and where, what, Enquire and Report. */
export function PostOfferCard({ offering, postId, attachmentId, original, returnTo, linkKey, hideOwner, booking, makerKey }: { /** On the maker's own page: their free times, and their link's key when the client came by it (M-202). */ booking?: BookingPage | null; makerKey?: string | null; offering: Offering; postId?: string; attachmentId?: string; original?: boolean; returnTo?: string; linkKey?: string; hideOwner?: boolean }) {
  const { session } = useSession();
  const cameBy = useMakerLinkKey(offering.accountId, makerKey);
  const image = offering.media.find(item => item.kind === "image");
  const source = safeMediaUrl(image?.smallUrl ?? image?.url);
  const where = [offering.place?.name, ...offering.serviceAreas.map(place => place.name)].filter((name, index, all) => name && all.indexOf(name) === index).join(", ");
  return <article className={"ld-offer" + (original ? " ld-original" : "")} aria-label={(offering.kind === "service" ? "Service" : "Product") + " from " + offering.owner.displayName}>
    {!hideOwner && <Link href={profilePath(offering.owner.id)} className="ld-makerlink">
      <span className="ld-offer-avatar" aria-hidden="true">{initialsOf(offering.owner.displayName)}</span>
      <span><strong>{offering.owner.displayName}</strong><span className="ld-offerloc"><Icon name="pin" size={13} />{where || offering.place.name}</span></span>
    </Link>}
    <div className="ld-offer-main">
      <div>
        <span className="ld-offer-kind">{offering.kind === "service" ? "Service" : "Product"}</span>
        <h3>{offering.name}</h3>
        <OfferingFacts offering={offering} />
        {offering.description && <p className="ld-offer-text ct-preserve-text">{offering.description}</p>}
      </div>
      {source && <img src={source} alt="" loading="lazy" decoding="async" />}
    </div>
    {booking && session?.account.id !== offering.accountId && <FreeTimes offering={offering} times={booking.times[offering.id] ?? []} timeZone={booking.timeZone} href={at => bookPath(offering, { linkKey: cameBy, at })} />}
    <div className="ld-offer-actions">
      <BookButton offering={offering} linkKey={makerKey} />
      <EnquiryButton offering={offering} postId={postId} returnTo={returnTo} />
      {attachmentId && postId && <ReportPost postId={postId} attachmentId={attachmentId} label={"Report " + offering.name} returnTo={returnTo} linkKey={linkKey} />}
    </div>
    <OfferingReviews offeringId={offering.id} sellerId={offering.accountId} />
    <ModerationPanel kind="offering" id={offering.id} />
  </article>;
}

function initialsOf(name: string) {
  return name.split(/\s+/u).filter(Boolean).slice(0, 2).map(part => part[0]).join("").toUpperCase();
}

/** v10's inline enquiry (EnquiryButton): "Enquire" opens a short message form in place, never a popup. */
export function EnquiryButton({ offering, postId, returnTo }: { offering: Offering; postId?: string; returnTo?: string }) {
  const { session } = useSession();
  const fieldId = useId();
  const [open, setOpen] = useState(false);
  const { trigger: enquire, close: closeEnquiry } = useFocusReturn(setOpen);
  const [message, setMessage] = useState("");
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
      setSent(result.enquiry.id); setOpen(false); setMessage(""); request.current = null;
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  if (session?.account.id === offering.accountId) return <span className="ct-field-note">Yours</span>;
  if (!session) return <a className="ac-button" href={signInPath(returnTo ?? (postId ? postPath(postId) + "#services" : "/"))}>Sign in to enquire</a>;
  if (session.account.managed) return <span className="ct-field-note">Curated accounts don’t send enquiries.</span>;
  if (!session.capabilities.enquiries) return <span className="ct-field-note">Enquiries are temporarily unavailable.</span>;
  if (sent) return <p className="ac-inquire-sent" role="status">Enquiry sent to {offering.owner.displayName}. <Link className="ac-text" href={"/activity/?thread=" + encodeURIComponent(sent)}>Open enquiry</Link></p>;
  return <div className="ac-inquire">
    {open ? <form onSubmit={event => void send(event)} onKeyDown={event => { if (event.key === "Escape" && !busy) closeEnquiry(); }}>
      <label htmlFor={fieldId}>Message to {offering.owner.displayName}</label>
      <textarea id={fieldId} autoFocus required rows={3} maxLength={5000} value={message} onChange={event => setMessage(event.target.value)} disabled={busy} placeholder={"Ask about " + offering.name} />
      <small>Your enquiry goes to {offering.owner.displayName}. Their reply arrives in Activity.</small>
      <div className="ac-chips">
        <button className="ac-button" type="submit" disabled={busy || !message.trim()}>{busy ? "Sending…" : "Send enquiry"}</button>
        <button type="button" disabled={busy} onClick={closeEnquiry}>Cancel</button>
      </div>
      {issue && <Problem message={issue} />}
    </form> : <button ref={enquire} type="button" className="ac-button" onClick={() => { setIssue(""); setOpen(true); }}>Enquire</button>}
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
      : <KnownBookingOptions services={booking?.services ?? {}}><ul className="ld-offerlist ct-profile-offerlist">{items.map(item => <li key={item.id}><PostOfferCard offering={item} hideOwner returnTo={here} booking={booking} makerKey={makerKey} /></li>)}</ul></KnownBookingOptions>}
    {!own && next && <OtherClock timeZone={booking!.timeZone} sample={next} />}
    {!own && items.length > 0 && <p className="ld-alternative-intro">Enquiries go to {name}. Their reply arrives in Activity.</p>}
    {!own && items.length > 0 && status === "guest" && <GuestCreate to={here} />}
  </section>;
}
