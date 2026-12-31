"use client";
import { useRef, useState, type Ref } from "react";
import type { MediaItem, OfferingSummary } from "./contracts";
import { formatPrice, offeringDuration } from "./offer-price";
import { calm } from "./offer-words";
import { PostFrame } from "./PostMedia";
import "./offer.css";

/** "from GH₵450", "6 hr", "comes to you": only what the seller has said. */
export function offerFacts(offering: Pick<OfferingSummary, "price" | "durationMinutes" | "homeVisits">): string[] {
  return [offering.price && "from " + formatPrice(offering.price), offering.durationMinutes && offeringDuration(offering.durationMinutes), offering.homeVisits && "comes to you"].filter((fact): fact is string => Boolean(fact));
}

/** "★ 4.9 (23)", or nothing before the first review. */
export function offerRating(reviews: OfferingSummary["reviews"]) {
  if (!reviews?.count) return null;
  return <span role="img" aria-label={`${reviews.average} out of 5 stars from ${reviews.count} ${reviews.count === 1 ? "review" : "reviews"}`}>★ {reviews.average} ({reviews.count})</span>;
}

/** The photos fill the top, and the name and price stand on them, as on a story. Without a photo the words stand alone. */
export function OfferCover({ offering, photos, headingId, headingRef, level: Heading = "h2" }: { offering: OfferingSummary; photos: MediaItem[]; headingId?: string; headingRef?: Ref<HTMLHeadingElement>; level?: "h2" | "h3" }) {
  const rail = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const name = calm(offering.name, [offering.owner.displayName]);
  const { price, durationMinutes, homeVisits } = offering;
  function show(index: number) {
    const element = rail.current;
    element?.scrollTo({ left: index * element.clientWidth, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }
  return <header className={"ct-offer-cover" + (photos.length ? "" : " is-plain")}>
    {photos.length > 0 && <div ref={rail} className="ct-offer-rail" {...(photos.length > 1 ? { tabIndex: 0, role: "group", "aria-label": "Photos of " + name } : {})} onScroll={event => { const { scrollLeft, clientWidth } = event.currentTarget; setAt(Math.round(scrollLeft / Math.max(1, clientWidth))); }}>
      {photos.map((photo, index) => <PostFrame key={photo.id} item={photo} label={"Photo " + (index + 1) + " of " + name} lazy={index > 0} />)}
    </div>}
    {photos.length > 1 && <div className="ct-offer-steps" role="group" aria-label="Choose a photo">
      {photos.map((photo, index) => <button key={photo.id} type="button" aria-label={"Photo " + (index + 1) + " of " + photos.length} aria-current={index === at || undefined} onClick={() => show(index)}><span /></button>)}
    </div>}
    <div className="ct-offer-title">
      <Heading id={headingId} ref={headingRef} tabIndex={headingRef ? -1 : undefined}>{name}</Heading>
      {(price || durationMinutes || homeVisits) && <p>{price && <span>From <strong>{formatPrice(price)}</strong></span>}{(durationMinutes || homeVisits) && <span>{[durationMinutes && "About " + offeringDuration(durationMinutes), homeVisits && "Comes to you"].filter(Boolean).join(" · ")}</span>}</p>}
      {photos.some(photo => photo.madeWithAi) && <small>Made with AI</small>}
    </div>
  </header>;
}
