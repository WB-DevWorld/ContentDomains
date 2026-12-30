/**
 * The site map for search engines (M-146): /sitemap.xml lists the files, /sitemaps/<name>.xml the
 * addresses, /robots.txt says where the first one is. Nothing is listed until the owner turns
 * indexing on (launch checklist 4.8), so staging never offers itself to Google.
 */
import { PREVIEW_TIMEOUT_MS } from "./link-preview.ts";
import { lookAddress, personAddress } from "./readable-path.ts";

export const indexingOn = (env: Record<string, string | undefined> = process.env) => env.MATLAO_INDEXING_ENABLED === "true";
/** Pages with public content of their own. Legal pages join once a lawyer has approved them. */
export const PUBLIC_PAGES = ["/", "/explore/", "/domains/", "/collections/", "/people/", "/rankings/", "/shop/"];
export type SitemapCounts = { pageSize: number; posts: number; profiles: number };
export type SitemapEntry = { path: string; updatedAt?: string };
type Fetcher = (input: string, init: RequestInit) => Promise<Response>;
export type SitemapDeps = { apiOrigin?: string; fetcher?: Fetcher };
const UUID = /^[0-9a-f-]{36}$/i;
const PRODUCT_ID = /^[A-Za-z0-9_-]{1,200}$/;

const escapeXml = (value: string) => value.replace(/[<>&"']/g, character => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[character]!);
const HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n';
const NS = 'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"';

/** File names for these counts: pages and products once, posts and profiles in as many files as they need. */
export function sitemapFiles(counts: SitemapCounts): string[] {
  const files = (kind: string, total: number) => Array.from({ length: Math.ceil(total / counts.pageSize) }, (_, index) => `${kind}-${index + 1}.xml`);
  return ["pages.xml", "products.xml", ...files("posts", counts.posts), ...files("profiles", counts.profiles)];
}
export function sitemapIndexXml(origin: string, files: string[]) {
  return HEAD + `<sitemapindex ${NS}>\n` + files.map(file => `<sitemap><loc>${escapeXml(`${origin}/sitemaps/${file}`)}</loc></sitemap>`).join("\n") + "\n</sitemapindex>\n";
}
export function sitemapXml(origin: string, entries: SitemapEntry[]) {
  return HEAD + `<urlset ${NS}>\n` + entries.map(entry => `<url><loc>${escapeXml(origin + entry.path)}</loc>${entry.updatedAt ? `<lastmod>${escapeXml(entry.updatedAt)}</lastmod>` : ""}</url>`).join("\n") + "\n</urlset>\n";
}

/** An anonymous API read. It throws, so a crawler is told to come back and never sees a false empty list. */
async function read(path: string, deps: SitemapDeps): Promise<Record<string, unknown>> {
  const base = new URL(deps.apiOrigin ?? "http://matlao-api:3001").origin;
  const response = await (deps.fetcher ?? fetch)(base + path, { cache: "no-store", credentials: "omit", redirect: "error", headers: { accept: "application/json" }, signal: AbortSignal.timeout(PREVIEW_TIMEOUT_MS * 5) });
  if (!response.ok) throw new Error("The site map could not be read.");
  return await response.json() as Record<string, unknown>;
}
export async function sitemapCounts(deps: SitemapDeps = {}): Promise<SitemapCounts> {
  const data = await read("/api/share/sitemap", deps);
  const counts = { pageSize: Number(data.pageSize), posts: Number(data.posts), profiles: Number(data.profiles) };
  if (!(counts.pageSize > 0) || !(counts.posts >= 0) || !(counts.profiles >= 0)) throw new Error("The site map could not be read.");
  return counts;
}

/** M-218: the site map says nothing of the Shop while it is hidden. It has no country, so it follows "country not known". */
const shopListed = async (deps: SitemapDeps) => (await read("/api/availability", deps)).shop !== false;

/** The addresses in one file, or null when there is no such file. */
export async function sitemapEntries(file: string, deps: SitemapDeps = {}): Promise<SitemapEntry[] | null> {
  if (file === "pages.xml") { const shop = await shopListed(deps); return PUBLIC_PAGES.filter(path => shop || path !== "/shop/").map(path => ({ path })); }
  if (file === "products.xml") {
    if (!await shopListed(deps)) return [];
    const shop = await read("/api/shop", deps);
    const products = Array.isArray(shop.products) ? shop.products : [];
    // The shop still answers when a store is down, so an empty list may not be the real one.
    if (!products.length && shop.incomplete) throw new Error("The shop could not be read.");
    return products.filter(product => PRODUCT_ID.test(String(product?.id ?? ""))).map(product => ({ path: "/shop/product/?id=" + encodeURIComponent(product.id) }));
  }
  const match = /^(posts|profiles)-([1-9]\d{0,3})\.xml$/.exec(file);
  if (!match) return null;
  const items = (await read(`/api/share/sitemap/${match[1]}?page=${match[2]}`, deps)).items as { id: string; updatedAt?: string; title?: string; place?: string; displayName?: string }[];
  if (!items.length) return null;
  // The address each page gives as its own (M-175), so nothing listed here forwards.
  const path = (item: (typeof items)[number]) => match[1] === "posts" ? lookAddress({ id: item.id, title: item.title, place: { name: item.place } }) : personAddress(item);
  return items.flatMap(item => { const own = UUID.test(item.id) && path(item); return own ? [{ path: own, updatedAt: item.updatedAt }] : []; });
}

/** Answers a site map address: 404 while indexing is off, 503 when the API does not answer. */
export async function sitemapResponse(build: () => Promise<string | null>, env: Record<string, string | undefined> = process.env): Promise<Response> {
  const plain = (text: string, status: number) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...(status === 503 ? { "Retry-After": "600" } : {}) } });
  if (!indexingOn(env)) return plain("Not found", 404);
  try {
    const xml = await build();
    return xml === null ? plain("Not found", 404) : new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "private, max-age=3600" } });
  } catch { return plain("Try again later", 503); }
}

/** Crawling stays allowed while indexing is off: a crawler that cannot open a page never sees its noindex.
 * Only the counted links to other shops are closed: they hold no page, just a visit to count. */
export function robotsText(origin: string | null, indexing: boolean) {
  return "User-agent: *\nAllow: /\nDisallow: /api/out/\n" + (indexing && origin ? `\nSitemap: ${origin}/sitemap.xml\n` : "");
}
