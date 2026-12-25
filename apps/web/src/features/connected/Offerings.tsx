"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import Icon from "@/components/Icon";
import { api, errorText } from "./api";
import { ModerationPanel } from "./Moderation";
import { ReportPost } from "./Discussion";
import type { Attachment, MediaItem, Offering, Page, Place, Post, Thread } from "./contracts";
import { postPath, profilePath, safeMediaUrl, signInPath } from "./mode";
import { GuestCreate } from "./guest-prompt";
import { useResource } from "./resource";
import { postAttachmentsPath, profileOfferingsPath } from "./page-paths";
import { AccountRequired, useSession } from "./session";
import { Empty, Loading, Problem } from "./Shell";
import { ArchiveControl, OfferingReviews } from "./Reviews";
import "./v10-studio.css";
import "./v10-account.css";
import { useFocusReturn } from "./focus-return";
import { BookButton, BookingOptions, BookingPercentFields, bookingOptionsPath, percentText, type BookingOptionsView, offeringDuration } from "./bookings-shared";
import { CapacityFields } from "./BookingSchedule";
import { capacityBody, type CapacityDraft, type CapacityInfo } from "./booking-words";
import "./v10-post-detail.css";

// Only the form for adding a product or service needs it, and it brings Studio along (M-175).
const PlacePicker = dynamic(() => import("./Studio").then(module => module.PlacePicker), { ssr: false, loading: () => <p className="ct-field-note">Loading places…</p> });

export default function ConnectedOfferings() { return <AccountRequired><OwnOfferings /></AccountRequired>; }

function OwnOfferings() {
  const { session } = useSession();
  const resource = useResource<Page<Offering>>("/api/offerings", session!.account.id);
  const [adding, setAdding] = useState(false);
  const [receipt, setReceipt] = useState("");
  const [editing, setEditing] = useState("");
  if (session!.account.managed) return <div className="ct-page ct-narrow"><div className="ct-empty"><h1>Curated accounts don’t sell products or services.</h1><p>They can post, comment, react and follow.</p></div></div>;
  return <div className="ct-page ct-narrow"><header className="ct-heading ct-type-listing"><div><span className="ct-eyebrow">Your products and services</span><h1>What would you like to offer?</h1><p>Add a product or service, then attach it to one of your posts. People can send you an enquiry from there.</p></div></header>
    {receipt && <p className="ct-success-text" role="status">{receipt}</p>}
    {session!.capabilities.publishing && <button className="ct-button" type="button" onClick={() => setAdding(value => !value)}>{adding ? "Close form" : "Add a product or service"}</button>}
    {adding && <OfferingForm onSaved={offering => { setReceipt(offering.name + " was added to your account."); setAdding(false); resource.reload(); }} />}
    <div className="ct-section-heading"><h2>What you offer</h2><button type="button" className="ct-text-button" onClick={resource.reload} disabled={resource.loading}>Refresh</button></div>
    {resource.loading && !resource.data ? <Loading text="Opening your products and services…" /> : resource.error ? <Problem message={resource.error} retry={resource.reload} /> : !resource.data?.items.length ? <Empty title="Something worth sharing."><p>Add your first product or service. It isn’t posted to the feed or listed in the Matlao shop.</p></Empty> : <div className="ct-offering-list">{resource.data.items.map(offering => <div key={offering.id} className="ct-own-offering"><OfferingCard offering={offering} />{editing === offering.id ? <OfferingForm existing={offering} onCancel={() => setEditing("")} onSaved={saved => { setReceipt(saved.name + " was updated."); setEditing(""); resource.reload(); }} /> : <>{offering.status !== "removed" && session!.capabilities.publishing && <p className="ct-field-note"><button type="button" className="ct-text-button" onClick={() => { setEditing(offering.id); setReceipt(""); }}>Edit details and photos</button></p>}<ArchiveControl offering={offering} onChanged={resource.reload} /></>}</div>)}</div>}
  </div>;
}

/** Turns the form's price and time into the API's fields (M-081), or explains what is wrong. */
export function offeringTerms(price: string, hours: string, minutes: string): { priceMinor: number | null; priceCurrency?: string; durationMinutes: number | null } | string {
  const cleanPrice = price.replace(/[,\s]/gu, "").replace(/^GH[S₵¢]?/iu, "");
  let priceMinor: number | null = null;
  if (cleanPrice) {
    if (!/^\d{1,7}(\.\d{1,2})?$/u.test(cleanPrice)) return "Enter the price as a number, like 320 or 45.50.";
    priceMinor = Math.round(Number(cleanPrice) * 100);
    if (priceMinor > 100_000_000) return "Enter a price up to GHS 1,000,000.";
  }
  let durationMinutes: number | null = null;
  if (hours.trim() || minutes.trim()) {
    if (!/^\d{0,2}$/u.test(hours.trim()) || !/^\d{0,3}$/u.test(minutes.trim())) return "Enter the time in whole hours and minutes.";
    durationMinutes = Number(hours.trim() || 0) * 60 + Number(minutes.trim() || 0);
    if (durationMinutes < 5 || durationMinutes > 2880) return "Enter an approximate time from 5 minutes to 48 hours.";
  }
  return { priceMinor, ...(priceMinor === null ? {} : { priceCurrency: "GHS" }), durationMinutes };
}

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

/** Adds an offering, or edits one (`existing`): kind and place stay as created. */
function OfferingForm({ onSaved, existing, onCancel }: { onSaved(offering: Offering): void; existing?: Offering; onCancel?(): void }) {
  const { session } = useSession();
  const library = useResource<Page<MediaItem>>("/api/media", session!.account.id);
  const [kind, setKind] = useState<"product" | "service">(existing?.kind ?? "product");
  const [name, setName] = useState(existing?.name ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [price, setPrice] = useState(existing?.price ? String(existing.price.minor / 100) : "");
  const [hours, setHours] = useState(existing?.durationMinutes ? String(Math.floor(existing.durationMinutes / 60)) : "");
  const [minutes, setMinutes] = useState(existing?.durationMinutes ? String(existing.durationMinutes % 60) : "");
  const [place, setPlace] = useState<Place | null>(existing?.place ?? null);
  const [images, setImages] = useState<string[]>(existing?.media.filter(item => item.kind === "image").map(item => item.id) ?? []);
  const [videoId, setVideoId] = useState(existing?.media.find(item => item.kind === "video")?.id ?? "");
  const [homeVisits, setHomeVisits] = useState(Boolean(existing?.homeVisits));
  const [permission, setPermission] = useState(Boolean(existing));
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const request = useRef<{ payload: string; id: string } | null>(null);
  const videoAllowed = ["Pro", "Max", "Ultra"].includes(session!.account.plan);
  const ready = (library.data?.items ?? []).filter(item => item.status === "ready");
  // Services carry their booking fee as a share of the price (owner, 21 Dec 2026, M-133).
  const isService = (existing?.kind ?? kind) === "service";
  const booking = useResource<BookingOptionsView>(isService ? (existing ? bookingOptionsPath([existing.id]) : "/api/bookings/options") : null, "public");
  const existingFees = existing ? booking.data?.services[existing.id] : undefined;
  const [salonPercent, setSalonPercent] = useState("");
  const [homePercent, setHomePercent] = useState("");
  const [feesTouched, setFeesTouched] = useState(false);
  // How many clients at once (M-169): the seller's people are one number for all services.
  const seller = useResource<{ capacity: CapacityInfo; services: { offeringId: string; clientsAtOnce: number; peoplePerClient: number }[] }>(isService ? "/api/bookings/seller" : null, session!.account.id);
  const [capacityDraft, setCapacityDraft] = useState<CapacityDraft | null>(null);
  const savedCapacity = seller.data?.services.find(item => item.offeringId === existing?.id);
  const capacity = capacityDraft ?? { teamSize: String(seller.data?.capacity.teamSize ?? 1), clientsAtOnce: String(savedCapacity?.clientsAtOnce ?? 1), peoplePerClient: String(savedCapacity?.peoplePerClient ?? 1) };
  useEffect(() => {
    if (feesTouched || !existingFees) return;
    setSalonPercent(percentText(existingFees.salonFeeBps)); setHomePercent(percentText(existingFees.homeFeeBps));
  }, [existingFees, feesTouched]);
  const priceMinor = (() => { const terms = offeringTerms(price, "", ""); return typeof terms === "string" ? null : terms.priceMinor; })();
  const duration = (() => { const terms = offeringTerms("", hours, minutes); return typeof terms === "string" ? null : terms.durationMinutes; })();
  async function saveBookingFees(offeringId: string, wanted: boolean, had: boolean) {
    const path = "/api/bookings/services/" + encodeURIComponent(offeringId);
    if (wanted) await api(path, { method: "PUT", csrfToken: session!.csrfToken, body: { salonPercent: salonPercent.trim() || null, homePercent: homePercent.trim() || null, ...(capacityDraft && seller.data?.capacity.allowed ? { capacity: capacityBody(capacityDraft) } : {}) } });
    else if (had) await api(path, { method: "DELETE", csrfToken: session!.csrfToken });
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || !name.trim() || !description.trim() || !place || !images.length || !permission) return;
    const terms = offeringTerms(price, kind === "service" ? hours : "", kind === "service" ? minutes : "");
    if (typeof terms === "string") { setIssue(terms); return; }
    if (isService && !(terms.priceMinor && terms.priceMinor > 0)) { setIssue("Add the price of this service. Bookings and fees are worked out from it."); return; }
    const wantsBookings = Boolean(salonPercent.trim() || homePercent.trim());
    const value = { kind, name: name.trim(), description: description.trim(), placeId: place.id, imageIds: images, ...terms, ...(kind === "service" ? { serviceAreaIds: [place.id], ...(homeVisits ? { homeVisits: true } : {}) } : {}), ...(videoAllowed && videoId ? { videoId } : {}) };
    const payload = JSON.stringify(value);
    if (request.current?.payload !== payload) request.current = { payload, id: crypto.randomUUID() };
    setBusy(true); setIssue("");
    try {
      if (existing) {
        const edited = await api<{ offering: Offering }>("/api/offerings/" + encodeURIComponent(existing.id), { method: "PATCH", csrfToken: session!.csrfToken, body: { version: existing.version, name: value.name, description: value.description, imageIds: value.imageIds, ...terms, ...(isService ? { homeVisits } : {}), ...(videoAllowed && videoId ? { videoId } : {}) } });
        if (isService) await saveBookingFees(edited.offering.id, wantsBookings, Boolean(existingFees));
        onSaved(edited.offering); return;
      }
      const result = await api<{ offering: Offering }>("/api/offerings", { method: "POST", csrfToken: session!.csrfToken, body: { ...value, clientRequestId: request.current.id } });
      // A failed fee leaves the service saved; sending the form again reuses the same service.
      if (isService) await saveBookingFees(result.offering.id, wantsBookings, false);
      onSaved(result.offering);
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <form className="ct-form-section ct-offering-form" onSubmit={event => void save(event)}><fieldset className="ct-form-fields" disabled={busy}>
    {existing ? <p className="ct-field-note">{existing.kind === "service" ? "Service" : "Product"} in {existing.place.name}. To change the type or place, archive this one and add a new one.</p> : <label className="ct-field">What are you adding?<select value={kind} onChange={event => setKind(event.target.value as "product" | "service")}><option value="product">Product</option><option value="service">Service</option></select></label>}
    <label className="ct-field">Name<input value={name} maxLength={160} onChange={event => setName(event.target.value)} required /></label><label className="ct-field">Description<textarea rows={5} value={description} maxLength={12000} onChange={event => setDescription(event.target.value)} required /></label>
    <div className="ct-offering-terms">
      <label className="ct-field">{isService ? <>Price, GHS</> : <>From price, GHS <span className="ct-optional">Optional</span></>}<input inputMode="decimal" value={price} onChange={event => setPrice(event.target.value)} placeholder="e.g. 320" required={isService} /></label>
      {(existing?.kind ?? kind) === "service" && <fieldset className="ct-offering-duration"><legend>Approximate time <span className="ct-optional">Optional</span></legend><label>Hours<input inputMode="numeric" value={hours} onChange={event => setHours(event.target.value)} placeholder="0" /></label><label>Minutes<input inputMode="numeric" value={minutes} onChange={event => setMinutes(event.target.value)} placeholder="0" /></label></fieldset>}
    </div>
    <p className="ct-field-note">{isService ? "Shown on posts as “From GHS …” and “Approx. time”. A service needs a price; leave the time empty and people will see “Ask the provider”." : "Shown on posts as “From GHS …”. Leave it empty and people will see “Ask the provider”."}</p>
    {isService && <label className="ct-check"><input type="checkbox" checked={homeVisits || Boolean(homePercent.trim())} disabled={Boolean(homePercent.trim())} onChange={event => setHomeVisits(event.target.checked)} /><span>I can go to the client’s home</span></label>}
    {isService && <fieldset className="ct-form-fields bk-offering-fees"><legend className="ct-small-heading">Booking fee <span className="ct-optional">Optional</span></legend>
      <p className="ct-field-note">Let clients book this service by paying a share of the price upfront. Leave both empty to take enquiries only.</p>
      {priceMinor && priceMinor > 0 && booking.data?.percentRange
        ? <BookingPercentFields price={{ minor: priceMinor, currency: "GHS" }} salon={salonPercent} home={homePercent} onSalon={value => { setFeesTouched(true); setSalonPercent(value); }} onHome={value => { setFeesTouched(true); setHomePercent(value); }} range={booking.data.percentRange} homeMustExceedSalon={booking.data.percentRange.homeMustExceedSalon !== false} />
        : booking.error ? <Problem message={booking.error} retry={booking.reload} /> : <p className="ct-field-note">Enter the price first.</p>}
      {(salonPercent.trim() || homePercent.trim()) && (seller.data ? <><h3 className="ct-small-heading">Clients at the same time</h3><CapacityFields info={seller.data.capacity} draft={capacity} onChange={setCapacityDraft} minutes={duration} /></>
        : seller.error ? <Problem message={seller.error} retry={seller.reload} /> : <p className="ct-field-note">Opening your booking settings…</p>)}
      <p className="ct-field-note">Clients can book once you’ve set where you get paid, and your opening hours, in <Link className="ct-text-link" href="/bookings/?tab=setup">Bookings</Link>.</p>
    </fieldset>}
    <h2 className="ct-small-heading">Choose at least one photo</h2><p className="ct-field-note">Use up to eight ready photos from <Link className="ct-text-link" href="/library/">your library</Link>. Photos added here become visible with it.</p>
    {library.loading && !library.data ? <Loading text="Opening your photos…" /> : library.error ? <Problem message={library.error} retry={library.reload} /> : <div className="ct-asset-choices">{ready.filter(item => item.kind === "image").map(item => <label className={"ct-asset-choice" + (images.includes(item.id) ? " selected" : "")} key={item.id}><input type="checkbox" checked={images.includes(item.id)} disabled={!images.includes(item.id) && images.length >= 8} onChange={event => setImages(previous => event.target.checked ? [...previous, item.id] : previous.filter(id => id !== item.id))} /><span>{item.fileName || "Photo"}</span></label>)}</div>}
    {videoAllowed && <label className="ct-field">Video <span className="ct-optional">Optional</span><select value={videoId} onChange={event => setVideoId(event.target.value)}><option value="">No video</option>{ready.filter(item => item.kind === "video").map(item => <option key={item.id} value={item.id}>{item.fileName || "Video"}</option>)}</select></label>}
    {!existing && <><h2 className="ct-small-heading">{kind === "service" ? "Where this service is available" : "Where this product is offered"}</h2><PlacePicker value={place} onChange={setPlace} /></>}
    <label className="ct-check"><input type="checkbox" checked={permission} onChange={event => setPermission(event.target.checked)} required /><span>I have permission to publish these photos and any selected video with it.</span></label>{issue && <Problem message={issue} />}<button className="ct-button" type="submit" disabled={busy || !name.trim() || !description.trim() || !place || !images.length || !permission}>{existing ? (busy ? "Saving changes…" : "Save changes") : busy ? "Adding…" : "Add to my account"}</button>{onCancel && <button className="ct-button ct-button-soft" type="button" disabled={busy} onClick={onCancel}>Cancel</button>}
  </fieldset></form>;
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
            {[...areas.entries()].sort((x, y) => x[1].name.localeCompare(y[1].name)).map(([key, place]) => <option key={key} value={key}>{place.name}</option>)}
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
export function PostOfferCard({ offering, postId, attachmentId, original, returnTo, linkKey, hideOwner }: { offering: Offering; postId?: string; attachmentId?: string; original?: boolean; returnTo?: string; linkKey?: string; hideOwner?: boolean }) {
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
    <div className="ld-offer-actions">
      <BookButton offering={offering} />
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

function OwnAttachment({ postId, current, onChanged }: { postId: string; current?: Attachment; onChanged(): void }) {
  const { session } = useSession();
  const [open, setOpen] = useState(false);
  const resource = useResource<Page<Offering>>(open ? "/api/offerings" : null, session!.account.id);
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [receipt, setReceipt] = useState("");
  async function change(remove = false) {
    if (busy || (!remove && !selected)) return;
    setBusy(true); setIssue(""); setReceipt("");
    try {
      if (remove) await api("/api/posts/" + encodeURIComponent(postId) + "/attachment", { method: "DELETE", csrfToken: session!.csrfToken });
      else await api("/api/posts/" + encodeURIComponent(postId) + "/attachment", { method: "POST", csrfToken: session!.csrfToken, body: { offeringId: selected } });
      setReceipt(remove ? "Removed from this post. It stays in your products and services." : "Attached to this post."); onChanged(); setOpen(false);
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  const eligible = (resource.data?.items ?? []).filter(item => item.status === "active" && (item.kind === "product" || item.kind === "service"));
  return <div className="ct-monetize"><button className="ct-button ct-button-soft" type="button" onClick={() => setOpen(value => !value)}>{open ? "Close Monetize" : current ? "Manage attached product or service" : "Monetize"}</button>
    {open && <div className="ct-monetize-panel"><h3>Attach a product or service</h3><p className="ct-field-note">On Free, your first few services can be attached; larger plans list more.</p>{resource.loading && !resource.data ? <Loading text="Opening your products and services…" /> : resource.error ? <Problem message={resource.error} retry={resource.reload} /> : eligible.length ? <><label className="ct-field">Product or service<select value={selected} onChange={event => setSelected(event.target.value)}><option value="">Choose a product or service</option>{eligible.map(item => <option value={item.id} key={item.id}>{item.name} · {item.kind}</option>)}</select></label><button type="button" className="ct-button" disabled={busy || !selected} onClick={() => void change()}>{busy ? "Saving…" : "Attach to this post"}</button></> : <p className="ct-muted">Add a product or service first.</p>}<p><Link className="ct-text-link" href="/offerings/">Add or view your products & services ↗</Link></p>{current && <button type="button" className="ct-text-button" disabled={busy} onClick={() => void change(true)}>Remove current attachment</button>}</div>}
    {issue && <Problem message={issue} />}{receipt && <p className="ct-success-text" role="status">{receipt}</p>}
  </div>;
}

function OfferingCard({ offering, postId }: { offering: Offering; postId?: string }) {
  const image = offering.media.find(item => item.kind === "image");
  const source = safeMediaUrl(image?.url);
  return <article className="ct-offering-card">{source && <img src={source} alt={offering.name} loading="lazy" />}<div className="ct-offering-copy"><span className="ct-eyebrow">{offering.kind === "service" ? "Service available" : "Product"}</span><h3>{offering.name}</h3><OfferingFacts offering={offering} /><p className="ct-offering-provider">Offered by {offering.owner.displayName} · {offering.place.name}</p><p className="ct-preserve-text">{offering.description}</p>{offering.kind === "service" && offering.serviceAreas.length > 0 && <p className="ct-field-note">Available in {offering.serviceAreas.map(place => place.name).join(", ")}</p>}{postId && <EnquiryButton offering={offering} postId={postId} />}<OfferingReviews offeringId={offering.id} sellerId={offering.accountId} /><ModerationPanel kind="offering" id={offering.id} /></div></article>;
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
 */
export function ProfileOfferings({ accountId, name, own }: { accountId: string; name: string; own: boolean }) {
  const { session, status } = useSession();
  const here = "/profile/?id=" + encodeURIComponent(accountId) + "#products";
  const list = useResource<Page<Offering>>(profileOfferingsPath(accountId), session?.account.id ?? "guest");
  const items = (list.data?.items ?? []).filter(item => item.status === "active");
  if (!own && list.data && !items.length) return null;
  return <section className="ld-services ct-profile-offerings" id="products" aria-labelledby="profile-offerings-heading">
    <div className="ct-section-heading"><h2 id="profile-offerings-heading">{own ? "Your products and services" : "Products and services"}</h2>{own && <Link className="ct-text-link" href="/listings/">Manage</Link>}</div>
    {list.loading && !list.data ? <Loading text="Opening products and services…" /> : list.error ? <Problem message={list.error} retry={list.reload} />
      : !items.length ? <p className="ct-muted">Add a product or service, then attach it to a post. <Link className="ct-text-link" href="/listings/">Add one</Link></p>
      : <BookingOptions offerings={items}><ul className="ld-offerlist ct-profile-offerlist">{items.map(item => <li key={item.id}><PostOfferCard offering={item} hideOwner returnTo={here} /></li>)}</ul></BookingOptions>}
    {!own && items.length > 0 && <p className="ld-alternative-intro">Enquiries go to {name}. Their reply arrives in Activity.</p>}
    {!own && items.length > 0 && status === "guest" && <GuestCreate to={here} />}
  </section>;
}
