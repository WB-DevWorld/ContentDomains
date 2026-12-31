"use client";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import Icon from "@/components/Icon";
import type { AttachedOffering, Attachment, MediaItem, Offering, Page, Post } from "./contracts";
import type { BookingPage } from "./bookings-shared";
import { lazyPart } from "./lazy-part";
import { visualMedia } from "./media-selection";
import { postPath, safeMediaUrl } from "./mode";
import { OfferCover } from "./OfferCover";
import { addedBy, attribution, calm, initialsOf, similarServices } from "./offer-words";
import { formatPrice } from "./offer-price";
import { postAttachmentsPath, profileBookingPath } from "./page-paths";
import { Receipt } from "./Receipt";
import { useResource } from "./resource";
import { useSession } from "./session";
import { viewerScope } from "./social-scope";
import { reportOpened } from "./view-beacon";
import "./offer.css";

// A product or service in a post (M-220). The post comes first: at the foot of its card one quiet row says
// what the service is and whose, which may be somebody else than the author. It opens a sheet over the
// post, which names the provider, leads to their profile, and leads into the post it was found in.

const OfferSheetBody = lazyPart(() => import("./OfferSheet").then(module => module.OfferSheetBody), "The rest didn’t load.", "Opening…");

export type OfferLineProps = {
  post: Post; offering: AttachedOffering; linkKey?: string;
  /** The photo of the post in view, shown when the author's own offering has none. */ photoIndex?: number;
  /** Set for a service its provider added: the whole of it is known already. */ attachment?: Attachment;
  /** Its provider took it off here: the list it stands in is read again. */ onTakenOff?: () => void;
  /** In a list of posts: the sheet then leads into the post. */ inFeed?: boolean;
};

/** Where the history step of an open sheet is kept; `asking` opens the message with it. */
type SheetStep = { matlaoSheet?: string; matlaoAsking?: boolean } | null;

export function OfferLine({ post, offering, linkKey, photoIndex = 0, attachment, inFeed = false, onTakenOff }: OfferLineProps) {
  const [open, setOpen] = useState(false);
  /** Its provider has just taken it off this post. */
  const [off, setOff] = useState(false);
  const place = "offer:" + post.id + ":" + offering.id;
  const href = postPath(post.id, linkKey) + "#services";
  const mayAsk = !attachment && !offering.recommended && offering.kind === "service";
  // The step in the history says whether the sheet is open: also after Book, a profile, Back and Forward.
  useEffect(() => {
    const here = () => (history.state as SheetStep)?.matlaoSheet === place;
    // A link to "Ask for this look" (M-173) on a post with the author's service: asking lives in its
    // sheet now. The mark leaves the address, so Back and a reload find the plain post.
    if (mayAsk && location.hash === "#ask") {
      history.replaceState(history.state, "", location.pathname + location.search);
      history.pushState({ ...history.state, matlaoSheet: place, matlaoAsking: true }, "");
    }
    if (here()) setOpen(true);
    const moved = () => setOpen(here());
    window.addEventListener("popstate", moved);
    return () => window.removeEventListener("popstate", moved);
  }, [place, mayAsk]);
  function press(event: MouseEvent) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    // The phone's own Back button closes the sheet, as people expect of anything that covers the page.
    if ((history.state as SheetStep)?.matlaoSheet !== place) history.pushState({ ...history.state, matlaoSheet: place, matlaoAsking: false }, "");
    setOpen(true);
    if (!attachment) reportOpened(post.id);
  }
  const photo = safeMediaUrl(offering.photo?.smallUrl ?? offering.photo?.url);
  const visual = visualMedia(post.media);
  // Only the author's own photos may stand for the author's own service; never for somebody else's.
  const fallback = attachment || offering.recommended ? undefined : visual[photoIndex] ?? visual[0];
  if (off) return onTakenOff ? null : <Receipt words="Your service is off this post." />;
  return <>
    <a className="ct-offer-line" href={href} aria-haspopup="dialog" onClick={press}>
      {photo ? <img src={photo} alt="" width={44} height={44} loading="lazy" decoding="async" /> : <span className="ct-offer-mark" aria-hidden="true">{initialsOf(offering.owner.displayName)}</span>}
      <span className="ct-offer-words">
        <span className="ct-offer-what"><strong><span className="sf-sr">{offering.kind === "product" ? "Product: " : "Service: "}</span>{calm(offering.name, [offering.owner.displayName])}</strong>{offering.price && <span>from <b>{formatPrice(offering.price)}</b></span>}</span>
        <span className="ct-offer-who"><span>{(attachment ? addedBy(attachment.offering) : attribution(offering, post.author.displayName)).map((part, index) => <span key={part}>{index > 0 && <span className="sf-sr">, </span>}{part}</span>)}</span></span>
      </span>
      <Icon name="next" size={16} />
    </a>
    {open && <OfferSheet post={post} offering={offering} linkKey={linkKey} attachment={attachment} place={place} fallback={fallback} inFeed={inFeed} onClosed={() => setOpen(false)} onTakenOff={() => { setOff(true); onTakenOff?.(); }} />}
  </>;
}

/** Below that, in the feed: other providers added a service here. One line of words that opens the post at its services. */
export function OthersLine({ post }: { post: Post }) {
  if (!post.otherServices) return null;
  return <Link className="ct-offer-others" href={postPath(post.id) + "#services"}><span>{similarServices(post.otherServices)}</span><Icon name="next" size={16} /></Link>;
}

function OfferSheet({ post, offering, linkKey, attachment, place, fallback, inFeed, onClosed, onTakenOff }: Omit<OfferLineProps, "photoIndex" | "onTakenOff"> & { place: string; fallback?: MediaItem; onClosed: () => void; onTakenOff: () => void }) {
  const { session } = useSession();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [asking] = useState(() => Boolean((history.state as SheetStep)?.matlaoAsking));
  const read = useResource<Page<Attachment>>(attachment ? null : postAttachmentsPath(post.id, linkKey), session?.account.id ?? "guest");
  const booking = useResource<BookingPage>(offering.kind === "service" ? profileBookingPath(offering.accountId) : null, viewerScope(session));
  const found = attachment ?? read.data?.items.find(item => item.offering.id === offering.id);
  const whole: Offering | undefined = found?.offering;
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
    if ((history.state as SheetStep)?.matlaoSheet === place) history.back();
  }
  /** Escape while writing a message, a report or a review puts only that away, or nothing: never the words with the sheet. */
  function keepWriting(event: KeyboardEvent) {
    if (event.key === "Escape" && event.target instanceof Element && event.target.closest("form")) event.preventDefault();
  }
  const own = (whole?.media ?? []).filter(item => item.kind === "image" && item.url);
  const photos = own.length ? own : offering.photo ? [offering.photo] : fallback?.kind === "image" && fallback.url ? [fallback] : [];
  return <dialog ref={dialog} className="ct-offer-sheet" aria-labelledby={place} onKeyDown={keepWriting} onCancel={event => { event.preventDefault(); close(); }} onClick={event => { if (event.target === dialog.current && !dialog.current.querySelector("form")) close(); }}>
    <div className="ct-offer-panel">
      <button type="button" className="ct-offer-close" aria-label="Close" onClick={close}><Icon name="x" size={20} /></button>
      <OfferCover offering={offering} photos={photos} headingId={place} headingRef={heading} />
      <div className="ct-offer-body">
        <OfferSheetBody post={post} summary={offering} offering={whole} gone={gone} issue={read.error} retry={read.reload} linkKey={linkKey} attachment={found} booking={booking.data} asking={asking} inFeed={Boolean(inFeed)} onTakenOff={() => { close(); onTakenOff(); }} />
      </div>
    </div>
  </dialog>;
}
