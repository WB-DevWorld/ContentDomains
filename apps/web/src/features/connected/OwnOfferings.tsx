"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api, errorText } from "./api";
import { ModerationPanel } from "./StaffModeration";
import type { Attachment, MediaItem, Offering, Page, Place } from "./contracts";
import { safeMediaUrl } from "./mode";
import { WhenShop } from "./WhenShop";
import { lazyPart } from "./lazy-part";
import { offeringTerms } from "./offering-terms";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { Empty, Loading, Problem } from "./Shell";
import { ArchiveControl, OfferingReviews } from "./Reviews";
import { EnquiryButton, OfferingFacts } from "./Offerings";
import "./v10-studio.css";
import "./v10-account.css";
import { BookingPercentFields, bookingOptionsPath, percentText, type BookingOptionsView } from "./bookings-shared";
import { CapacityFields } from "./BookingSchedule";
import { capacityBody, type CapacityDraft, type CapacityInfo } from "./booking-words";
import "./v10-post-detail.css";

// A member's own products and services: the list, the form, and attaching one to a post.

// Only the form for adding a product or service needs it, and it brings Studio along (M-175).
const PlacePicker = lazyPart(() => import("./Studio").then(module => module.PlacePicker), "The list of places didn’t load.", "Loading places…");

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
    {adding && <OfferingForm onSaved={offering => { setReceipt(offering.name + " was added to your account."); setAdding(false); resource.reload(); }} onKept={resource.reload} />}
    <div className="ct-section-heading"><h2>What you offer</h2><button type="button" className="ct-text-button" onClick={resource.reload} disabled={resource.loading}>Refresh</button></div>
    {resource.loading && !resource.data ? <Loading text="Opening your products and services…" /> : resource.error ? <Problem message={resource.error} retry={resource.reload} /> : !resource.data?.items.length ? <Empty title="Something worth sharing."><p>Add your first product or service. It isn’t posted to the feed<WhenShop> or listed in the Matlao shop</WhenShop>.</p></Empty> : <div className="ct-offering-list">{resource.data.items.map(offering => <div key={offering.id} className="ct-own-offering"><OfferingCard offering={offering} />{editing === offering.id ? <OfferingForm existing={offering} onKept={resource.reload} onCancel={() => setEditing("")} onSaved={saved => { setReceipt(saved.name + " was updated."); setEditing(""); resource.reload(); }} /> : <>{offering.status !== "removed" && session!.capabilities.publishing && <p className="ct-field-note"><button type="button" className="ct-text-button" onClick={() => { setEditing(offering.id); setReceipt(""); }}>Edit details and photos</button></p>}<ArchiveControl offering={offering} onChanged={resource.reload} /></>}</div>)}</div>}
  </div>;
}

/** Adds an offering, or edits one (`existing`): kind and place stay as created. */
function OfferingForm({ onSaved, onKept, existing: given, onCancel }: { onSaved(offering: Offering): void; /** Saved, but its booking fee was refused, so the form stays open. */ onKept(): void; existing?: Offering; onCancel?(): void }) {
  const { session } = useSession();
  // Once the service itself is saved, the form edits that service: sending it again must neither
  // add a second one nor change the version it was opened with.
  const [kept, setKept] = useState<Offering>();
  const existing = kept ?? given;
  const library = useResource<Page<MediaItem>>("/api/media", session!.account.id);
  const [kind, setKind] = useState<"product" | "service">(existing?.kind ?? "product");
  const [name, setName] = useState(existing?.name ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [price, setPrice] = useState(existing?.price ? String(existing.price.minor / 100) : "");
  const [priceLeft, setPriceLeft] = useState(false);
  const priceField = useRef<HTMLInputElement>(null);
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
  const priceTerms = offeringTerms(price, "", "");
  const priceMinor = typeof priceTerms === "string" ? null : priceTerms.priceMinor;
  // Said beside the field once the person has left it, not while they are still typing.
  const priceProblem = priceLeft && typeof priceTerms === "string" ? priceTerms : "";
  const duration = (() => { const terms = offeringTerms("", hours, minutes); return typeof terms === "string" ? null : terms.durationMinutes; })();
  async function saveBookingFees(offeringId: string, wanted: boolean, had: boolean) {
    const path = "/api/bookings/services/" + encodeURIComponent(offeringId);
    if (wanted) await api(path, { method: "PUT", csrfToken: session!.csrfToken, body: { salonPercent: salonPercent.trim() || null, homePercent: homePercent.trim() || null, ...(capacityDraft && seller.data?.capacity.allowed ? { capacity: capacityBody(capacityDraft) } : {}) } });
    else if (had) await api(path, { method: "DELETE", csrfToken: session!.csrfToken });
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || !name.trim() || !description.trim() || !place || !images.length || !permission) return;
    if (typeof priceTerms === "string") { setIssue(""); setPriceLeft(true); priceField.current?.focus(); return; }
    const terms = offeringTerms(price, kind === "service" ? hours : "", kind === "service" ? minutes : "");
    if (typeof terms === "string") { setIssue(terms); return; }
    if (isService && !(terms.priceMinor && terms.priceMinor > 0)) { setIssue("Add the price of this service. Bookings and fees are worked out from it."); return; }
    const wantsBookings = Boolean(salonPercent.trim() || homePercent.trim());
    const value = { kind, name: name.trim(), description: description.trim(), placeId: place.id, imageIds: images, ...terms, ...(kind === "service" ? { serviceAreaIds: [place.id], ...(homeVisits ? { homeVisits: true } : {}) } : {}), ...(videoAllowed && videoId ? { videoId } : {}) };
    const payload = JSON.stringify(value);
    if (request.current?.payload !== payload) request.current = { payload, id: crypto.randomUUID() };
    setBusy(true); setIssue("");
    const fees = async (offering: Offering, had: boolean) => {
      if (isService) {
        try { await saveBookingFees(offering.id, wantsBookings, had); }
        catch (error) { setKept(offering); onKept(); setIssue(`${offering.name} is saved, but its booking fee is not: ${errorText(error)}`); return; }
      }
      onSaved(offering);
    };
    try {
      if (existing) {
        const edited = await api<{ offering: Offering }>("/api/offerings/" + encodeURIComponent(existing.id), { method: "PATCH", csrfToken: session!.csrfToken, body: { version: existing.version, name: value.name, description: value.description, imageIds: value.imageIds, ...terms, ...(isService ? { homeVisits } : {}), ...(videoAllowed && videoId ? { videoId } : {}) } });
        await fees(edited.offering, Boolean(existingFees)); return;
      }
      const result = await api<{ offering: Offering }>("/api/offerings", { method: "POST", csrfToken: session!.csrfToken, body: { ...value, clientRequestId: request.current.id } });
      await fees(result.offering, false);
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <form className="ct-form-section ct-offering-form" onSubmit={event => void save(event)}><fieldset className="ct-form-fields" disabled={busy}>
    {existing ? <p className="ct-field-note">{existing.kind === "service" ? "Service" : "Product"} in {existing.place.name}. To change the type or place, archive this one and add a new one.</p> : <label className="ct-field">What are you adding?<select value={kind} onChange={event => setKind(event.target.value as "product" | "service")}><option value="product">Product</option><option value="service">Service</option></select></label>}
    <label className="ct-field">Name<input value={name} maxLength={160} onChange={event => setName(event.target.value)} required /></label><label className="ct-field">Description<textarea rows={5} value={description} maxLength={12000} onChange={event => setDescription(event.target.value)} required /></label>
    <div className="ct-offering-terms">
      <div className="ct-price-field"><label className="ct-field">{isService ? <>Price, GHS</> : <>From price, GHS <span className="ct-optional">Optional</span></>}<input ref={priceField} inputMode="decimal" value={price} onChange={event => { setPrice(event.target.value); setPriceLeft(false); }} onBlur={() => setPriceLeft(true)} placeholder="e.g. 320" required={isService} aria-invalid={Boolean(priceProblem)} aria-describedby={priceProblem ? "ct-offering-price-problem" : undefined} /></label>{priceProblem && <p id="ct-offering-price-problem" className="ct-error-text" role="alert">{priceProblem}</p>}</div>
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

function OfferingCard({ offering, postId }: { offering: Offering; postId?: string }) {
  const image = offering.media.find(item => item.kind === "image");
  const source = safeMediaUrl(image?.url);
  return <article className="ct-offering-card">{source && <img src={source} alt={offering.name} loading="lazy" />}<div className="ct-offering-copy"><span className="ct-eyebrow">{offering.kind === "service" ? "Service available" : "Product"}</span><h3>{offering.name}</h3><OfferingFacts offering={offering} /><p className="ct-offering-provider">Offered by {offering.owner.displayName} · {offering.place.name}</p><p className="ct-preserve-text">{offering.description}</p>{offering.kind === "service" && offering.serviceAreas.length > 0 && <p className="ct-field-note">Available in {offering.serviceAreas.map(place => place.name).join(", ")}</p>}{postId && <EnquiryButton offering={offering} postId={postId} />}<OfferingReviews offeringId={offering.id} sellerId={offering.accountId} /><ModerationPanel kind="offering" id={offering.id} /></div></article>;
}

export function OwnAttachment({ postId, current, onChanged }: { postId: string; current?: Attachment; onChanged(): void }) {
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
