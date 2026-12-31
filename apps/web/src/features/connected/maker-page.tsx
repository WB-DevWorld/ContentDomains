"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import Icon from "@/components/Icon";
import { slotText } from "./booking-words";
import type { BookingPage } from "./bookings-shared";
import type { Offering, Post, PublicProfile } from "./contracts";
import { makerPagePath, nextFreeTime } from "./maker-link";
import { postPath, safeMediaUrl } from "./mode";
import { offersLabel } from "./offer-words";
import { useInvites } from "./InviteFriends";
import { withReferral } from "./referral";
import { ReviewSummary, type ReviewTotals } from "./Reviews";
import { reportShare } from "./view-beacon";
import "./maker-page.css";

// What a profile adds for someone who offers services or products (M-202): the page a stylist
// sends to clients. Looks, prices, free times and reviews on the address the profile already has.

/** Under the name: the three things a client asks first, and one button to what they offer. */
export function MakerSummary({ reviews, booking, offered }: { reviews: ReviewTotals | null; booking: BookingPage | null; offered: Offering[] }) {
  const next = nextFreeTime(booking);
  return <div className="mp-summary">
    {Boolean(reviews?.count) && <a className="mp-fact" href="#reviews"><ReviewSummary summary={reviews!} /></a>}
    {next && <p className="mp-fact">Next free time: <strong>{slotText(next, booking!.timeZone)}</strong></p>}
    <a className="ct-button" href="#products">{offersLabel(offered)}</a>
  </div>;
}

const FIRST_LOOKS = 6;

/** The latest looks, photo first. The collections further down hold all of them. */
export function MakerLooks({ posts }: { posts: Post[] }) {
  const [all, setAll] = useState(false);
  if (!posts.length) return null;
  const shown = all ? posts : posts.slice(0, FIRST_LOOKS);
  return <section className="mp-section" aria-labelledby="mp-looks">
    <h2 id="mp-looks">Latest looks</h2>
    <ul className="mp-looks">{shown.map((post, index) => {
      const title = post.title?.trim() || post.caption.trim() || "Look";
      const photo = post.media.find(item => item.kind === "image" && item.status === "ready" && item.url);
      const source = safeMediaUrl(photo?.smallUrl ?? photo?.url);
      return <li key={post.id}><Link href={postPath(post)}>
        <span className="mp-photo">{source
          ? <img src={source} alt={photo?.description ?? ""} width={photo?.smallWidth ?? photo?.width} height={photo?.smallHeight ?? photo?.height} loading={index < 3 ? undefined : "lazy"} fetchPriority={index < 2 ? "high" : undefined} decoding="async" />
          : <span className="mp-no-photo">{post.media.some(item => item.kind === "video") ? "Video" : "No photo yet"}</span>}</span>
        <span className="mp-title">{title}</span>
      </Link></li>;
    })}</ul>
    {!all && posts.length > FIRST_LOOKS && <button type="button" className="ct-button ct-button-soft" onClick={() => setAll(true)}>Show {posts.length - FIRST_LOOKS} more {posts.length - FIRST_LOOKS === 1 ? "look" : "looks"}</button>}
  </section>;
}

/** The next three free times of one service, each a link that opens the booking with that time filled in. */
export function FreeTimes({ offering, times, timeZone, href }: { offering: Offering; times: string[]; timeZone: string; href: (at: string) => string }) {
  if (!times.length) return null;
  return <div className="mp-times" role="group" aria-label={"Next free times for " + offering.name}>
    <span className="mp-times-label">Next free times</span>
    <ul>{times.slice(0, 3).map(at => <li key={at}><Link href={href(at)}>{slotText(at, timeZone)}</Link></li>)}</ul>
  </div>;
}

/** Said only to someone whose own clock shows another hour than the seller's. */
export function OtherClock({ timeZone, sample }: { timeZone: string; sample: string }) {
  const [differs, setDiffers] = useState(false);
  useEffect(() => {
    try { setDiffers(slotText(sample, Intl.DateTimeFormat().resolvedOptions().timeZone) !== slotText(sample, timeZone)); } catch { /* the device does not say */ }
  }, [timeZone, sample]);
  return differs ? <p className="ct-field-note">Free times are in {timeZone.replace(/_/g, " ")} time.</p> : null;
}

function useShare(account: PublicProfile["account"], linkKey: string | null) {
  // Only a member's own link carries their invite key, so a friend who joins from it counts as theirs (M-090).
  const { data: invites } = useInvites();
  const [canShare, setCanShare] = useState(false);
  const [status, setStatus] = useState("");
  const [manual, setManual] = useState("");
  useEffect(() => setCanShare(typeof navigator.share === "function"), []);
  const link = () => withReferral(new URL(makerPagePath(account, linkKey), location.origin).href, invites?.referralKey ?? null);
  async function copy() {
    setStatus(""); setManual("");
    try { await navigator.clipboard.writeText(link()); setStatus("Link copied."); reportShare(account.id); }
    catch { setManual(link()); setStatus("Select and copy this link."); }
  }
  async function share() {
    if (!canShare) return copy();
    setStatus(""); setManual("");
    try { await navigator.share({ title: account.displayName + " on Matlao", url: link() }); reportShare(account.id); }
    catch (error) { if (!(error instanceof Error && error.name === "AbortError")) await copy(); }
  }
  const feedback = (status || manual) && <p className="mp-feedback" role="status">{status}{manual && <input readOnly value={manual} aria-label="Link to this page" onFocus={event => event.target.select()} />}</p>;
  return { canShare, copy, share, feedback };
}

/** Share on somebody's profile, beside Follow. */
export function ShareProfile({ account, linkKey }: { account: PublicProfile["account"]; linkKey: string | null }) {
  const { share, feedback } = useShare(account, linkKey);
  return <>
    <button type="button" className="ct-button ct-button-soft mp-share" aria-label={"Share " + account.displayName + "’s page"} onClick={() => void share()}>Share</button>
    {feedback}
  </>;
}

/** On the maker's own profile: the link to give to clients, and the one thing still missing from the page. */
export function ShareYourPage({ profile, booking, hasService }: { profile: PublicProfile; booking: BookingPage | null; hasService: boolean }) {
  const { canShare, copy, share, feedback } = useShare(profile.account, booking?.linkKey ?? null);
  const bookable = Object.keys(booking?.services ?? {}).length > 0;
  const showsTimes = Object.keys(booking?.times ?? {}).length > 0;
  if (!profile.postCount) return <aside className="mp-share-card" aria-labelledby="mp-share">
    <h2 id="mp-share">Your page for clients</h2>
    <p>It opens to everyone once you publish your first look.</p>
    <Link className="ct-button" href="/studio/">Add a look</Link>
  </aside>;
  return <aside className="mp-share-card" aria-labelledby="mp-share">
    <h2 id="mp-share">Your page for clients</h2>
    <p>Send clients this page, or add its link to your WhatsApp or Instagram profile. They see your looks, prices and reviews{showsTimes ? ", and your next free times" : ""}.{booking?.linkKey ? " Clients who book from your link never cost you a Matlao fee." : ""}</p>
    <div className="mp-share-buttons">
      {canShare && <button type="button" className="ct-button" onClick={() => void share()}>Share your page</button>}
      <button type="button" className={"ct-button" + (canShare ? " ct-button-soft" : "")} onClick={() => void copy()}>Copy link</button>
    </div>
    {feedback}
    {booking && hasService && !showsTimes && <p className="mp-missing"><Icon name="info" size={16} /><span>{booking.closed
      ? <>Matlao is not taking bookings right now. Clients can still send you an enquiry.</>
      : booking.paused
      ? <>New bookings are paused until you pay what you owe Matlao. <Link href="/bookings/?tab=setup">See what you owe</Link></>
      : bookable && booking.hoursPlan && !booking.hoursSet ? <>Clients can book any time you are not booked. Showing your next free times is part of {booking.hoursPlan}. <Link href="/plans/">See plans</Link></>
      : bookable && booking.hoursSet ? <>Nothing is free in the coming days, so clients see no free times yet.</>
      : bookable ? <>Clients can book, but see no free times yet. <Link href="/bookings/?tab=setup">Set your opening hours</Link></>
      : <>Clients can only send an enquiry for now. <Link href="/bookings/?tab=setup">Take bookings</Link></>}</span></p>}
  </aside>;
}
