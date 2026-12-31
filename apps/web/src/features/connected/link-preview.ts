import type { Metadata } from "next";
import { lookAddress, personAddress } from "./readable-path.ts";

/**
 * Link previews for shared posts and profiles (M-068). WhatsApp, and most other apps, read
 * og:title, og:description, og:url and og:image from the page's HTML before anyone opens it.
 *
 * The web server asks the API's anonymous share reads (`/api/share/...`) with no cookies, so a
 * preview never shows more than a signed-out guest sees. Link-only, private, chosen-people,
 * hidden, removed, deleted or failing lookups all get the generic Matlao preview with the app
 * icon. A link key is never sent to the API and never put in og:url.
 *
 * Search engines stay off (launch checklist 4.8) until the owner turns indexing on: every preview
 * is noindex unless `indexing` is true, and the generic one always is (M-146).
 */

export const PREVIEW_TIMEOUT_MS = 1500;
export const DESCRIPTION_LENGTH = 80;
/** The post page's own heading rule (Post.tsx detailHeading): a long first line is cut at 100. */
const HEADING_LIMIT = 110;
const HEADING_CUT = 100;
const SITE = "Matlao";
export const GENERIC_DESCRIPTION = "Discover hair inspiration, share your ideas and tell the story behind the look.";
/** The app icon: a 512 px PNG, which every preview reader accepts. */
export const APP_ICON = { path: "/icons/icon-512.png?v=2", width: 512, height: 512, type: "image/png" };
const NO_INDEX = { index: false, follow: false } as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const IMAGE_PATH = /^\/api\/media\/[0-9a-f-]{36}\/content\?size=(small|share)$/i;
const HOST = /^[a-z0-9.-]+(:\d{1,5})?$/i;

export type PreviewImage = { url: string; width: number; height: number };
export type SharePost = { id: string; caption: string; title?: string | null; place?: { name: string } | null; author: { id: string; displayName: string; kind?: string }; image: PreviewImage | null; listed?: boolean };
export type ShareAccount = { id: string; displayName: string; handle: string | null; bio: string; image: PreviewImage | null; listed?: boolean };
type HeaderReader = { get(name: string): string | null };
type Fetcher = (input: string, init: RequestInit) => Promise<Response>;
export type PreviewDeps = { apiOrigin?: string; fetcher?: Fetcher; timeoutMs?: number; /** Sent as they are; never a cookie. */ headers?: Record<string, string>; /** Longest answer to accept, in characters. */ limit?: number };

/** Plain text on one line: no control characters, single spaces. */
export function plainText(value: string) {
  return value.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069]+/gu, " ").replace(/\s+/gu, " ").trim();
}

/** At most `limit` characters, cut at a word where possible, with an ellipsis when cut. */
export function truncateText(value: string, limit = DESCRIPTION_LENGTH) {
  const text = plainText(value);
  const characters = Array.from(text);
  if (characters.length <= limit) return text;
  const cut = characters.slice(0, limit - 1).join("");
  const atWord = cut.replace(/\s+\S*$/u, "");
  return (atWord.length >= limit / 2 ? atWord : cut).replace(/[\s.,;:!?-]+$/u, "") + "\u2026";
}

/** The heading and the rest of a caption, as the post page shows them. */
export function captionParts(caption: string) {
  const text = caption.trim();
  const [firstLine = "", ...rest] = text.split(/\n/u);
  const first = plainText(firstLine);
  const heading = Array.from(first).length <= HEADING_LIMIT ? first : truncateText(first, HEADING_CUT);
  return { heading, rest: plainText(rest.join(" ")) };
}

/**
 * The public address of this site: APP_ORIGIN when the web server has it, otherwise the
 * request's own host. Null when neither is usable, and then no absolute address is written.
 */
export function previewOrigin(env: Record<string, string | undefined>, headers: HeaderReader): string | null {
  if (env.APP_ORIGIN) {
    try {
      const url = new URL(env.APP_ORIGIN);
      if ((url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password) return url.origin;
    } catch { /* fall through to the request host */ }
  }
  const host = (headers.get("x-forwarded-host") ?? headers.get("host") ?? "").split(",")[0]?.trim() ?? "";
  if (!host || !HOST.test(host)) return null;
  const forwarded = (headers.get("x-forwarded-proto") ?? "").split(",")[0]?.trim().toLowerCase();
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host);
  const protocol = forwarded === "http" || forwarded === "https" ? forwarded : local ? "http" : "https";
  return `${protocol}://${host.toLowerCase()}`;
}

function absolute(origin: string | null, path: string) {
  return origin ? origin + path : undefined;
}

/** Generic Matlao preview: used for anything that is not public, and whenever a lookup fails. */
export function genericMetadata(origin: string | null, pageTitle: string): Metadata {
  const icon = absolute(origin, APP_ICON.path);
  const url = absolute(origin, "/");
  return {
    title: pageTitle,
    description: GENERIC_DESCRIPTION,
    robots: NO_INDEX,
    openGraph: {
      type: "website", siteName: SITE, title: SITE, description: GENERIC_DESCRIPTION,
      ...(url ? { url } : {}),
      ...(icon ? { images: [{ url: icon, width: APP_ICON.width, height: APP_ICON.height, type: APP_ICON.type, alt: SITE }] } : {}),
    },
    twitter: { card: "summary", title: SITE, description: GENERIC_DESCRIPTION, ...(icon ? { images: [icon] } : {}) },
  };
}

function specificMetadata(origin: string | null, input: { pageTitle: string; title: string; description: string; path: string; image: PreviewImage | null; alt: string; type: "article" | "profile" | "website"; indexing?: boolean }): Metadata {
  const url = absolute(origin, input.path);
  const picture = input.image && origin
    ? { url: origin + input.image.url, width: input.image.width, height: input.image.height, alt: input.alt }
    : origin ? { url: origin + APP_ICON.path, width: APP_ICON.width, height: APP_ICON.height, type: APP_ICON.type, alt: SITE } : null;
  return {
    title: input.pageTitle,
    description: input.description,
    robots: input.indexing ? { index: true, follow: true } : NO_INDEX,
    // One address per page, whatever photo or tab the link was copied with.
    ...(input.indexing && url ? { alternates: { canonical: url } } : {}),
    openGraph: {
      type: input.type, siteName: SITE, title: input.title, description: input.description,
      ...(url ? { url } : {}),
      ...(picture ? { images: [picture] } : {}),
    },
    twitter: {
      card: input.image && origin ? "summary_large_image" : "summary",
      title: input.title, description: input.description,
      ...(picture ? { images: [picture.url] } : {}),
    },
  };
}

export function postMetadata(post: SharePost | null, origin: string | null, indexing = false): Metadata {
  if (!post) return genericMetadata(origin, "Community post");
  const name = plainText(post.author.displayName) || SITE;
  const own = plainText(post.title ?? "");
  // A creator's own title (M-105) heads the preview as it heads the page; the caption then follows it.
  const { heading, rest } = own ? { heading: truncateText(own, HEADING_LIMIT), rest: plainText(post.caption) } : captionParts(post.caption);
  const title = heading || `${name} on ${SITE}`;
  const description = truncateText(rest || `A post by ${name} on ${SITE}.`);
  // The layout adds "| Matlao" to the tab title, so the tab never says Matlao twice.
  return specificMetadata(origin, { pageTitle: heading || name, title, description, path: lookAddress(post) ?? "/post/?id=" + encodeURIComponent(post.id), image: post.image, alt: title, type: "article", indexing: indexing && post.listed === true });
}

export function profileMetadata(account: ShareAccount | null, origin: string | null, indexing = false): Metadata {
  if (!account) return genericMetadata(origin, "Profile");
  const name = plainText(account.displayName) || SITE;
  const title = `${name} on ${SITE}`;
  const description = truncateText(account.bio || `See ${name}'s posts on ${SITE}.`);
  return specificMetadata(origin, { pageTitle: name, title, description, path: personAddress(account) ?? "/profile/?id=" + encodeURIComponent(account.id), image: account.image, alt: name, type: "profile", indexing: indexing && account.listed === true });
}

function image(value: unknown): PreviewImage | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const width = Number(record.width), height = Number(record.height);
  if (typeof record.url !== "string" || !IMAGE_PATH.test(record.url) || !Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) return null;
  return { url: record.url, width, height };
}

function apiBase(value: string | undefined) {
  try {
    const url = new URL(value ?? "http://matlao-api:3001");
    return url.protocol === "http:" || url.protocol === "https:" ? url.origin : null;
  } catch { return null; }
}

/** One anonymous read: no cookies, a short timeout, and null on any failure. */
export async function readPublic(path: string, deps: PreviewDeps): Promise<Record<string, unknown> | null> {
  const base = apiBase(deps.apiOrigin);
  if (!base) return null;
  try {
    const response = await (deps.fetcher ?? fetch)(base + path, {
      cache: "no-store", credentials: "omit", redirect: "error",
      headers: { ...deps.headers, accept: "application/json" },
      signal: AbortSignal.timeout(deps.timeoutMs ?? PREVIEW_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const text = await response.text();
    if (deps.limit && text.length > deps.limit) return null;
    const body: unknown = JSON.parse(text);
    return body && typeof body === "object" ? body as Record<string, unknown> : null;
  } catch { return null; }
}

export async function fetchSharePost(id: unknown, deps: PreviewDeps = {}): Promise<SharePost | null> {
  if (typeof id !== "string" || !UUID.test(id)) return null;
  const record = (await readPublic("/api/share/posts/" + id.toLowerCase(), deps))?.post as Record<string, unknown> | undefined;
  const author = record?.author as Record<string, unknown> | undefined;
  const place = record?.place as Record<string, unknown> | null | undefined;
  if (!record || record.id !== id.toLowerCase() || typeof record.caption !== "string" || typeof author?.displayName !== "string" || typeof author.id !== "string") return null;
  return { id: record.id, caption: record.caption, title: typeof record.title === "string" ? record.title : null,
    place: typeof place?.name === "string" ? { name: place.name } : null,
    author: { id: author.id, displayName: author.displayName, ...(typeof author.kind === "string" ? { kind: author.kind } : {}) }, image: image(record.image), listed: record.listed === true };
}

export async function fetchShareAccount(id: unknown, deps: PreviewDeps = {}): Promise<ShareAccount | null> {
  if (typeof id !== "string" || !UUID.test(id)) return null;
  const record = (await readPublic("/api/share/accounts/" + id.toLowerCase(), deps))?.account as Record<string, unknown> | undefined;
  if (!record || record.id !== id.toLowerCase() || typeof record.displayName !== "string") return null;
  return {
    id: record.id, displayName: record.displayName,
    handle: typeof record.handle === "string" ? record.handle : null,
    bio: typeof record.bio === "string" ? record.bio : "",
    image: image(record.image), listed: record.listed === true,
  };
}

export type ShareProduct = { id: string; title: string; description: string; price: number; currency: string; variable: boolean; stock: number; image: string | null };
const PRODUCT_ID = /^[A-Za-z0-9_-]{1,200}$/;

/** A shop product (M-144) from the same public read its page makes; null when it is not offered. */
export async function fetchShareProduct(id: unknown, deps: PreviewDeps = {}): Promise<ShareProduct | null> {
  if (typeof id !== "string" || !PRODUCT_ID.test(id)) return null;
  const record = (await readPublic("/api/shop/products/" + encodeURIComponent(id), deps))?.product as Record<string, unknown> | undefined;
  if (!record || typeof record.id !== "string" || !PRODUCT_ID.test(record.id) || typeof record.title !== "string" || typeof record.price !== "number") return null;
  let picture: string | null = null;
  try { const url = new URL(String(record.image ?? "")); if (url.protocol === "https:" && !url.username && !url.password) picture = url.href; } catch { /* no usable photo */ }
  return { id: record.id, title: record.title, description: typeof record.description === "string" ? record.description : "", price: record.price, currency: typeof record.currency === "string" && /^[A-Z]{3}$/.test(record.currency) ? record.currency : "GHS", variable: record.variable === true, stock: Number(record.stock) || 0, image: picture };
}

/** "Body wave wig · From GHS 450": the price is what someone asks first when a product is shared. */
export function productMetadata(product: ShareProduct | null, origin: string | null, indexing = false): Metadata {
  if (!product) return genericMetadata(origin, "Shop");
  const name = plainText(product.title) || "Shop product";
  const amount = product.price.toLocaleString("en-GH", { minimumFractionDigits: Number.isInteger(product.price) ? 0 : 2, maximumFractionDigits: 2 });
  const price = product.stock > 0 ? (product.variable ? "From " : "") + product.currency + " " + amount : "Out of stock";
  const base = specificMetadata(origin, { pageTitle: name, title: `${name} · ${price}`, description: truncateText(product.description || "In the Matlao shop."), path: "/shop/product/?id=" + encodeURIComponent(product.id), image: null, alt: name, type: "website", indexing });
  if (!product.image) return base;
  return { ...base, openGraph: { ...base.openGraph, images: [{ url: product.image, alt: name }] }, twitter: { ...base.twitter, card: "summary_large_image", images: [product.image] } } as Metadata;
}

const INVITE_TOKEN = /^[A-HJ-NP-Z2-9]{8}(?:[A-HJ-NP-Z2-9]{2})?$/;
export const INVITE_DESCRIPTION = "Share the looks you love and the story behind them. Use this link to join.";

/** An invite code (10 characters) or a member link key (8), normalised, or null. */
export function inviteToken(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const token = value.toUpperCase().replace(/[\s-]/g, "");
  return INVITE_TOKEN.test(token) ? token : null;
}

/** The name behind an invite link (M-090), from the API's anonymous read; null on any failure. */
export async function fetchInviter(token: unknown, deps: PreviewDeps = {}): Promise<string | null> {
  const value = inviteToken(token);
  if (!value) return null;
  const name = (await readPublic("/api/invites/from/" + value, deps))?.inviterName;
  return typeof name === "string" && plainText(name) ? truncateText(name, 60) : null;
}

/**
 * The /join/ link preview (M-090): "Ama invited you to Matlao" when the link names a member,
 * otherwise a plain invitation. The app icon is the picture; robots stay noindex.
 */
export function inviteMetadata(inviterName: string | null, origin: string | null, query: { code?: string | null; ref?: string | null }): Metadata {
  const title = inviterName ? `${plainText(inviterName)} invited you to ${SITE}` : `You're invited to ${SITE}`;
  const params = new URLSearchParams();
  const code = inviteToken(query.code ?? null), ref = inviteToken(query.ref ?? null);
  if (code && code.length === 10) params.set("code", code);
  if (ref && ref.length === 8) params.set("ref", ref);
  const path = "/join/" + (params.size ? "?" + params.toString() : "");
  return specificMetadata(origin, { pageTitle: "Join Matlao", title, description: INVITE_DESCRIPTION, path, image: null, alt: SITE, type: "website" });
}

/** The first value of a search parameter. */
export function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}
