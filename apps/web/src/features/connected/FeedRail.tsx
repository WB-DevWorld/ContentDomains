"use client";
import Link from "next/link";
import { Component, useEffect, useState, type ReactNode } from "react";
import Icon from "@/components/Icon";
import type { Post } from "./contracts";
import { tileImageUrl, visualMedia } from "./media-selection";
import { postPath, profilePath, safeMediaUrl } from "./mode";
import { postExploreTitle } from "./PostActions";
import { promotionEvent, useViewabilityBeacon } from "./promotion-beacon";
import { SponsoredLabel } from "./ads";
import { nextInvite, useInvites } from "./InviteFriends";
import { permitted, productPrice, useCatalog, useMarket } from "./shop-catalog";
import { productPath } from "./shop-helpers";
import { useResource } from "./resource";
import { useSession } from "./session";
import { viewerScope } from "./social-scope";

// The Feed's right-hand column on wide screens (owner, 14 Dec, M-107). Like YouTube's side
// column: up to two cards that stay in view while the feed scrolls. Running Promote
// campaigns come first, labelled "Sponsored" and measured with the same signed tokens as
// Explore slots (M-058). When none is running, Matlao's own offers fill the space, labelled
// "From Matlao", so the column never sits empty. The column is hidden below 900 px.

export type SponsoredSlot = { campaignId: string; token: string; promotedBy: { id: string; displayName: string } | null; viewability: { percent: number; ms: number }; post: Post };
export type HouseOffer = { id: string; href: string; title: string; text: string; cta: string; icon: "gift" | "rankings" | "bag" | "activity"; image?: string | null; price?: string };

/** A rail problem must never take the feed down with it: render nothing instead. */
class RailQuiet extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? null : this.props.children; }
}

/** Matlao's own offers, in order, to fill whatever paid cards leave free. */
export function houseOffers(input: { invite: { left: number | null } | null; product: { id: string; title: string; image: string | null; price: string } | null; signedIn: boolean; /** What is sold where this person is (M-235); everything when it is left out. */ sales?: readonly string[] }, room: number): HouseOffer[] {
  const offers: HouseOffer[] = [];
  if (input.invite) offers.push({ id: "invite", href: "/account/#invite", icon: "gift", title: "Invite a friend to Matlao",
    text: input.invite.left === null ? "Send your invite link and see here when friends join." : input.invite.left === 1 ? "You have 1 invite left." : `You have ${input.invite.left} invites left.`, cta: "Send an invite" });
  if (input.product) offers.push({ id: "shop-" + input.product.id, href: productPath(input.product.id), icon: "bag", title: input.product.title, text: "From the Matlao shop", cta: "View", image: input.product.image, price: input.product.price });
  const sold = (sale: string) => input.sales?.includes(sale) ?? true;
  if (input.signedIn && sold("promotions")) offers.push({ id: "promote", href: "/promote/", icon: "activity", title: "Get your post seen", text: "Promote a public post and it can show here and in Explore, labelled Sponsored.", cta: "Promote a post" });
  if (sold("plans")) offers.push({ id: "plans", href: "/plans/", icon: "rankings", title: "Get more from Matlao", text: "Compare plans for more storage, products and a featured spot.", cta: "See plans" });
  return offers.slice(0, Math.max(0, room));
}

function SponsoredCard({ slot }: { slot: SponsoredSlot }) {
  const ref = useViewabilityBeacon<HTMLElement>(slot.token, slot.viewability);
  const { post } = slot;
  const title = postExploreTitle(post);
  // A photo, or a clip's still frame, as in Explore.
  const visual = visualMedia(post.media);
  const photo = visual.find(item => item.kind === "image");
  const clip = visual.find(item => item.kind === "video" && item.posterUrl);
  const image = photo ? safeMediaUrl(tileImageUrl(photo)) : clip ? safeMediaUrl(clip.posterUrl) : "";
  return <article ref={ref} className="sf-ad" aria-label={"Sponsored: " + title + " by " + post.author.displayName}>
    <Link href={postPath(post.id)} className="sf-ad-link" onClick={() => promotionEvent("click", { token: slot.token })}>
      {image ? <img src={image} alt="" width={300} height={200} loading="lazy" decoding="async" /> : <span className="sf-ad-noimage" aria-hidden="true" />}
      <strong>{title}</strong>
    </Link>
    <p className="sf-ad-by">{post.author.displayName}</p>
    <p className="sf-ad-label"><SponsoredLabel by={slot.promotedBy?.displayName ?? post.author.displayName} byHref={profilePath(slot.promotedBy?.id ?? post.author.id)} />{slot.promotedBy && <span> · Promoted by <Link href={profilePath(slot.promotedBy.id)}>{slot.promotedBy.displayName}</Link></span>}</p>
  </article>;
}

function HouseCard({ offer }: { offer: HouseOffer }) {
  return <article className="sf-ad sf-ad-house" aria-label={"From Matlao: " + offer.title}>
    <Link href={offer.href} className="sf-ad-link">
      {offer.image ? <img src={offer.image} alt="" width={300} height={200} loading="lazy" decoding="async" /> : <span className="sf-ad-icon" aria-hidden="true"><Icon name={offer.icon} size={22} /></span>}
      <strong>{offer.title}</strong>
    </Link>
    <p className="sf-ad-by">{offer.price ? offer.price + " · " : ""}{offer.text}</p>
    <p className="sf-ad-label"><span>From Matlao</span> · <Link href={offer.href}>{offer.cta}</Link></p>
  </article>;
}

/**
 * One read for every paid card on the Feed (M-132): the column on wide screens takes the
 * first `railSlots`, and the rest sit between posts. Phones show them between posts only.
 * Feed and column call this with the same address, so the read is shared, not repeated.
 */
export function useFeedSponsored() {
  const { session } = useSession();
  const scope = viewerScope(session);
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 901px)");
    const sync = () => setWide(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);
  const paid = useResource<{ sponsored: SponsoredSlot[]; railSlots?: number; inlineEvery?: number }>("/api/feed/sponsored?inline=1", scope);
  const all = paid.data?.sponsored ?? [];
  const railSlots = Math.min(2, paid.data?.railSlots ?? 2);
  return { wide, loading: paid.loading, rail: wide ? all.slice(0, railSlots) : [], inline: wide ? all.slice(railSlots) : all, inlineEvery: paid.data?.inlineEvery ?? 0 };
}

function Rail() {
  const { session } = useSession();
  const feed = useFeedSponsored();
  const { wide } = feed;
  const paid = { loading: feed.loading, data: { sponsored: feed.rail } };
  const invites = useInvites();
  const catalog = useCatalog();
  const market = useMarket();
  const [origin, setOrigin] = useState("");
  useEffect(() => { setOrigin(location.origin); }, []);
  if (!wide || paid.loading) return null;
  const sponsored = (paid.data?.sponsored ?? []).slice(0, 2);
  const invite = nextInvite(invites.data, origin);
  const pick = permitted(catalog.data, market).find(product => product.image && product.stock > 0) ?? null;
  const house = sponsored.length ? [] : houseOffers({
    invite: invite ? { left: invite.left } : null,
    product: pick ? { id: pick.id, title: pick.title, image: pick.image, price: productPrice(pick) } : null,
    signedIn: Boolean(session),
    sales: session?.capabilities.sales,
  }, 2);
  if (!sponsored.length && !house.length) return null;
  return <section className="sf-ads" aria-label={sponsored.length ? "Sponsored" : "From Matlao"}>
    {sponsored.map(slot => <SponsoredCard key={slot.campaignId} slot={slot} />)}
    {house.map(offer => <HouseCard key={offer.id} offer={offer} />)}
  </section>;
}

export function FeedRail() {
  return <RailQuiet><Rail /></RailQuiet>;
}
