"use client";
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import Icon from "@/components/Icon";
import type { Attachment, MediaItem, Offering, OfferingSummary, Page, Post } from "./contracts";
import type { BookingPage } from "./bookings-shared";
import { lazyPart } from "./lazy-part";
import { visualMedia } from "./media-selection";
import { postPath, safeMediaUrl } from "./mode";
import { OfferCover, offerFacts, offerRating } from "./OfferCover";
import { calm, invitation } from "./offer-words";
import { postAttachmentsPath, profileBookingPath } from "./page-paths";
import { useResource } from "./resource";
import { useSession } from "./session";
import { viewerScope } from "./social-scope";
import { reportOpened } from "./view-beacon";
import "./offer.css";

// A product or service in a post (M-220): one quiet line in the author's words, and a sheet over the
// post that opens from it. The feed stays where it was. What the sheet says loads only when it opens.

const OfferSheetBody = lazyPart(() => import("./OfferSheet").then(module => module.OfferSheetBody), "The rest didn’t load.", "Opening…");

export type OfferLineProps = {
  post: Post; offering: OfferingSummary; linkKey?: string;
  /** The photo of the post in view, shown when the offering has none of its own. */ photoIndex?: number;
  /** Set for a service somebody else attached: the whole of it is known already. */ attachment?: Attachment;
};

export function OfferLine({ post, offering, linkKey, photoIndex = 0, attachment }: OfferLineProps) {
  const { session } = useSession();
  const [open, setOpen] = useState(false);
  const place = "offer:" + post.id + ":" + offering.id;
  const href = postPath(post.id, linkKey) + "#services";
  // The step in the history says whether the sheet is open: also after Book, a profile, Back and Forward.
  // A link to "Ask for this look" (M-173) on a post with a service: asking lives in its sheet now.
  useEffect(() => {
    if (history.state?.matlaoSheet === place || (!attachment && offering.kind === "service" && location.hash === "#ask")) setOpen(true);
    const moved = () => setOpen(history.state?.matlaoSheet === place);
    window.addEventListener("popstate", moved);
    return () => window.removeEventListener("popstate", moved);
  }, [place, attachment, offering.kind]);
  function press(event: MouseEvent) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    // The phone's own Back button closes the sheet, as people expect of anything that covers the page.
    if (history.state?.matlaoSheet !== place) history.pushState({ ...history.state, matlaoSheet: place }, "");
    setOpen(true);
    if (!attachment) reportOpened(post.id);
  }
  const photo = safeMediaUrl(offering.photo?.smallUrl ?? offering.photo?.url);
  const rating = offerRating(offering.reviews);
  const facts = offerFacts(offering);
  return <>
    <a className="ct-offer-line" href={href} aria-haspopup="dialog" onClick={press}>
      {photo && <img src={photo} alt="" width={56} height={56} loading="lazy" decoding="async" />}
      <span className="ct-offer-words">
        <strong>{calm(offering.name, [offering.owner.displayName])}</strong>
        <span><b>{invitation(offering, session?.account.id === offering.accountId)}</b>{facts.map(fact => <span key={fact}> · {fact}</span>)}{rating && <span className="ct-offer-rated"> · {rating}</span>}</span>
      </span>
      <Icon name="next" size={18} />
    </a>
    {open && <OfferSheet post={post} offering={offering} linkKey={linkKey} attachment={attachment} place={place} fallback={visualMedia(post.media)[photoIndex] ?? visualMedia(post.media)[0]} onClosed={() => setOpen(false)} />}
  </>;
}

function OfferSheet({ post, offering, linkKey, attachment, place, fallback, onClosed }: Omit<OfferLineProps, "photoIndex"> & { place: string; fallback?: MediaItem; onClosed: () => void }) {
  const { session } = useSession();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const read = useResource<Page<Attachment>>(attachment ? null : postAttachmentsPath(post.id, linkKey), session?.account.id ?? "guest");
  const booking = useResource<BookingPage>(offering.kind === "service" ? profileBookingPath(offering.accountId) : null, viewerScope(session));
  const whole: Offering | undefined = attachment?.offering ?? read.data?.items.find(item => item.offering.id === offering.id)?.offering;
  const gone = Boolean(read.data && !whole);
  useLayoutEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    heading.current?.focus({ preventScroll: true });
    // Closing it before it leaves the page gives the focus back to the line.
    return () => element?.close();
  }, []);
  /** Escape, the button and a press beside the sheet: take the step back that opening it added. */
  function close() {
    onClosed();
    if (history.state?.matlaoSheet === place) history.back();
  }
  const own = (whole?.media ?? []).filter(item => item.kind === "image" && item.url);
  const photos = own.length ? own : offering.photo ? [offering.photo] : fallback?.kind === "image" && fallback.url ? [fallback] : [];
  return <dialog ref={dialog} className="ct-offer-sheet" aria-labelledby={place} onCancel={event => { event.preventDefault(); close(); }} onClick={event => { if (event.target === dialog.current && !dialog.current.querySelector("form")) close(); }}>
    <div className="ct-offer-panel">
      <button type="button" className="ct-offer-close" aria-label="Close" onClick={close}><Icon name="x" size={20} /></button>
      <OfferCover offering={offering} photos={photos} headingId={place} headingRef={heading} />
      <div className="ct-offer-body">
        <OfferSheetBody post={post} summary={offering} offering={whole} gone={gone} issue={read.error} retry={read.reload} linkKey={linkKey} attachmentId={attachment?.id} booking={booking.data} />
      </div>
    </div>
  </dialog>;
}
