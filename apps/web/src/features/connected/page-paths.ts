// The exact addresses each part of a page asks for, in one place so a combined page answer
// can hand each part its data (M-111). A mismatch would only cost an extra request.
import { allStyles, topicStyles } from "./domains.ts";

const enc = encodeURIComponent;

export const postPagePath = (postId: string, key?: string | null) => "/api/posts/" + enc(postId) + "/page" + (key ? "?key=" + enc(key) : "");
export const postCommentsPath = (postId: string, key?: string | null) => "/api/posts/" + enc(postId) + "/comments?limit=50" + (key ? "&key=" + enc(key) : "");
export const postAttachmentsPath = (postId: string, key?: string | null) => "/api/posts/" + enc(postId) + "/attachments" + (key ? "?key=" + enc(key) : "");
export const postRelatedPath = (postId: string) => "/api/posts/" + enc(postId) + "/related";

type PostPage = { post: { id: string }; comments?: unknown; attachments?: unknown; related?: unknown };

/** The parts of a combined post-page answer, as [their own address, their data]. Missing parts are left out. */
export function postPageParts(page: PostPage, key?: string | null): [string, unknown][] {
  const id = page.post.id;
  const parts: [string, unknown][] = [];
  if (page.comments) parts.push([postCommentsPath(id, key), page.comments]);
  if (page.attachments) parts.push([postAttachmentsPath(id, key), page.attachments]);
  if (page.related) parts.push([postRelatedPath(id), page.related]);
  return parts;
}

export const profilePagePath = (accountId: string) => "/api/accounts/" + enc(accountId) + "/profile";
export const profileOfferingsPath = (accountId: string) => "/api/offerings?accountId=" + enc(accountId);
export const profileReviewsPath = (accountId: string) => "/api/accounts/" + enc(accountId) + "/reviews";
/** Fees and next free times of all their services (M-202), instead of one read for the fees once the services are known. */
export const profileBookingPath = (accountId: string) => "/api/bookings/sellers/" + enc(accountId);
/** Somebody else's service to recommend in a post (M-220). */
export const findServicePath = (typed: string) => "/api/offerings/find?q=" + enc(typed);
/** `key`: of the private link the collection was opened with. */
export const collectionPagePath = (id: string, key?: string | null) => "/api/collections/" + enc(id) + (key ? "?key=" + enc(key) : "");
export const PUBLIC_COLLECTIONS_PATH = "/api/collections/public";
export const SHOP_PATH = "/api/shop";
/** The bag asks for sold-out products too: one that is in it still has a name and a photo. */
export const SHOP_BAG_PATH = "/api/shop?stock=any";
export const shopProductPath = (productId: string) => "/api/shop/products/" + enc(productId);

/** What Explore's address asks for. A link may write the style in any case; an unknown one stays as written and finds nothing. */
export function exploreChoice(search: { get(name: string): string | null }) {
  const asked = (search.get("style") ?? "").trim();
  const style = topicStyles.find(name => name.toLowerCase() === asked.toLowerCase()) ?? asked;
  // The highest price the server takes is a million.
  const price = search.get("maxPrice") ?? "";
  const maxPrice = /^[1-9]\d{0,6}$/.test(price) ? String(Math.min(1_000_000, Number(price))) : "";
  return { q: search.get("q") ?? "", area: search.get("area") ?? "", domain: search.get("domain") || "hair", style: style === allStyles ? "" : style, maxPrice, home: search.get("home") === "1" };
}
export function explorePath({ q, area, domain, style, maxPrice, home }: ReturnType<typeof exploreChoice>) {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (area) params.set("area", area);
  params.set("domain", domain);
  if (style) params.set("style", style);
  if (maxPrice) params.set("maxPrice", maxPrice);
  if (home) params.set("home", "1");
  return "/api/search?" + params.toString();
}

/** The first page of the signed-out feed. feedRequest() must give the same address (tests check it). */
export const FIRST_FEED_PATH = "/api/posts?mode=discover&domainId=hair";
export function featuredPath(country?: string, area?: string) {
  const params = new URLSearchParams();
  if (country && /^[A-Za-z]{2}$/.test(country)) params.set("country", country.toUpperCase());
  if (area?.trim()) params.set("area", area.trim().slice(0, 120));
  const query = params.toString();
  return "/api/featured" + (query ? "?" + query : "");
}

/** The address of one filtered people list. Each filter is left out when empty. */
export function peoplePath(filters: { q?: string; style?: string; kind?: string; area?: string }) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
  const query = params.toString();
  return "/api/people" + (query ? "?" + query : "");
}

export const rankingPath = (id: string) => "/api/rankings/" + enc(id);
export const rankingListsPath = (country: string, open: string) => "/api/rankings?country=" + enc(country) + "&open=" + enc(open || "first");
