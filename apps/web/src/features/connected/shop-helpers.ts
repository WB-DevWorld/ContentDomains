// Pure shop helpers (M-075): product links, discovery query strings, the feed product
// group and the post page's platform suggestions. No React here, so tests import it directly.

import type { PriceStep } from "./shop-steps.ts";
import type { Fact } from "./shop-facts.ts";

export type ShopProduct = { id: string; title: string; description: string; category: string; price: number; stock: number; categories?: string[] };
export type ShopLink = { id: string; category: string; title: string; url: string };
export type RailItem<P extends ShopProduct = ShopProduct, L extends ShopLink = ShopLink> = { kind: "matlao"; product: P } | { kind: "flairoc"; link: L };

export const SHOP_SORTS = [
  { value: "featured", label: "Featured" },
  { value: "newest", label: "Newest" },
  { value: "price-asc", label: "Price: low to high" },
  { value: "price-desc", label: "Price: high to low" },
] as const;
/** M-224: "Shop" is only what a product without a category is filed under, so it is never shown as one. */
export const categoryName = (category: string) => /^shop$/i.test(category.trim()) ? "" : category;
/** M-224: products with a photo first, otherwise in the shop's own order, so the first row has no empty picture. */
export const photosFirst = <P extends { image: string | null }>(products: P[]): P[] => [...products.filter(p => p.image), ...products.filter(p => !p.image)];
/** M-224: whether anything is sold in this country: Matlao's own shop, or a partner's links. */
export const openIn = (settings: { officialEnabled: boolean; officialCountries: string[]; externalEnabled: boolean; externalCountries: string[] }, country: string) =>
  (settings.officialEnabled && settings.officialCountries.includes(country)) || (settings.externalEnabled && settings.externalCountries.includes(country));
/** M-224: a payment that has just come in, so the orders page offers notifications then and not on every visit. */
export const justPaid = (orders: { goodsPaidAt?: string | null }[], now: number) => now > 0 && orders.some(order => order.goodsPaidAt && Date.parse(order.goodsPaidAt) > now - 30 * 60_000);
export type ShopSort = typeof SHOP_SORTS[number]["value"];
export type ShopFilters = { q: string; category: string; sort: ShopSort; inStock: boolean; source: "all" | "matlao" | "flairoc" };
export const DEFAULT_FILTERS: ShopFilters = { q: "", category: "All", sort: "featured", inStock: false, source: "all" };

/** The product page, a query-string route like /post/?id= so the static build needs no product list. */
export function productPath(id: string) { return "/shop/product/?id=" + encodeURIComponent(id); }

/** Only the parameters that differ from the default, so the default request stays GET /api/shop. */
export function shopQuery(filters: ShopFilters): string {
  const params = new URLSearchParams();
  const q = filters.q.replace(/\s+/g, " ").trim().slice(0, 80);
  if (q) params.set("q", q);
  if (filters.category && filters.category !== "All") params.set("category", filters.category);
  if (filters.sort !== "featured") params.set("sort", filters.sort);
  if (filters.inStock) params.set("stock", "in");
  if (filters.source !== "all") params.set("source", filters.source);
  const text = params.toString();
  return text ? "?" + text : "";
}

/** Reads filters from a page address, ignoring anything unknown. */
export function filtersFromSearch(search: string): ShopFilters {
  const params = new URLSearchParams(search);
  const sort = params.get("sort");
  const source = params.get("source");
  return {
    q: (params.get("q") ?? "").slice(0, 80),
    category: categoryName(params.get("category") ?? "") || "All",
    sort: SHOP_SORTS.some(s => s.value === sort) ? sort as ShopSort : "featured",
    inStock: params.get("stock") === "in",
    source: source === "matlao" || source === "flairoc" ? source : "all",
  };
}

// Words too general to show that a product suits a post: every Hair post is about hair.
const GENERIC = new Set(["hair", "hairs", "style", "styles", "styling", "look", "looks", "with", "from", "this", "that", "your", "have", "for", "and", "the", "new", "day", "today", "matlao", "shop"]);

/** Lower-case word stems: "Wigs" and "wig" match, "brushes" and "brush" match. */
export function stems(text: string): string[] {
  return Array.from(new Set(text.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").split(/[^a-z0-9]+/)
    .filter(word => word.length >= 3 && !GENERIC.has(word))
    .map(word => /(sh|ch|x|ss)es$/.test(word) ? word.slice(0, -2) : word.length > 3 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word)
    .filter(word => !GENERIC.has(word))));
}

/** Words from posts that say what they are about: hashtags first, then the caption. */
export function contextStems(posts: { hashtags?: string[]; caption?: string }[], captions = false): string[] {
  return stems(posts.flatMap(post => [...(post.hashtags ?? []), ...(captions ? [post.caption ?? ""] : [])]).join(" "));
}

function productWords(item: RailItem) {
  return item.kind === "matlao"
    ? stems([item.product.title, item.product.category, ...(item.product.categories ?? [])].join(" "))
    : stems([item.link.title, item.link.category].join(" "));
}
export function relevance(item: RailItem, context: string[]) {
  if (!context.length) return 0;
  const words = productWords(item);
  return context.filter(word => words.includes(word)).length;
}

/** M-087: the default spacing of the feed's product group, in posts. */
export const DEFAULT_FEED_GROUP_EVERY = 12;
/** The admin's spacing from Admin › Shop (0 turns the group off); the default until the catalogue loads. */
export function feedGroupEvery(settings: { feedGroupEvery?: number } | null | undefined): number {
  const every = settings?.feedGroupEvery;
  return typeof every === "number" && Number.isSafeInteger(every) && (every === 0 || (every >= 4 && every <= 50)) ? every : DEFAULT_FEED_GROUP_EVERY;
}
/** True after the post at this index when a group belongs there. */
export function feedGroupAfter(index: number, every: number): boolean {
  return every > 0 && (index + 1) % every === 0;
}

export const GROUP_MIN = 5;
export const GROUP_MAX = 10;

/**
 * The feed's product group: 5 to 10 eligible items, or nothing. Official products in
 * stock and FLAIROC links (labelled, no price) both count. Items that share a word with
 * the surrounding posts' hashtags come first; otherwise the shop's own order stands.
 */
export function feedShopGroup<P extends ShopProduct, L extends ShopLink>(products: P[], links: L[], context: string[] = []): RailItem<P, L>[] {
  const eligible: RailItem<P, L>[] = [
    ...products.filter(p => p.stock > 0).map(product => ({ kind: "matlao" as const, product })),
    ...links.map(link => ({ kind: "flairoc" as const, link })),
  ];
  if (eligible.length < GROUP_MIN) return [];
  const scored = eligible.map((item, index) => ({ item, index, score: relevance(item, context) }));
  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  return scored.slice(0, GROUP_MAX).map(entry => entry.item);
}

/**
 * Up to four official products that share a word with the post's hashtags or caption.
 * Empty when nothing matches: the post page never fills the space with unrelated items.
 */
export function postShopSuggestions<P extends ShopProduct>(products: P[], post: { hashtags?: string[]; caption?: string }, max = 4): P[] {
  const context = contextStems([post], true);
  if (!context.length) return [];
  return products.filter(p => p.stock > 0)
    .map((product, index) => ({ product, index, score: relevance({ kind: "matlao" as const, product }, context) }))
    .filter(entry => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, max).map(entry => entry.product);
}

/** How many more of a product fit in the bag, given stock and the 99 per line limit. */
export function addable(stock: number, inBag: number) { return Math.max(0, Math.min(stock, 99) - inBag); }
/**
 * The product page's stock line. At the limit it says why no more can be added, but only once the member
 * chose that many: the 1 a page opens with is not theirs yet. 99 is the most in one bag, never a count of the stock.
 */
export function stockWords(stock: number, inBag: number, amount: number): string {
  const all = inBag >= stock;
  if (stock < 99 && (all || (amount > 1 && inBag + amount >= stock))) {
    if (stock === 1) return "The only one left is in your bag.";
    return `You have all ${stock} that are left.` + (all ? " They are in your bag." : inBag ? ` ${inBag} ${inBag === 1 ? "is" : "are"} in your bag.` : "");
  }
  return (stock < 10 ? `${stock} left` : "In stock") + (inBag ? ` · ${inBag} in your bag` : "");
}

/**
 * Tells the API a product page was viewed (PR 97's POST /api/commerce/events, M-074).
 * Fire and forget: a missing endpoint, a refusal or no network changes nothing on the page.
 */
export function sendProductView(productId: string, fetcher: typeof fetch = fetch) {
  try {
    void fetcher("/api/commerce/events", {
      method: "POST", credentials: "same-origin", keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "product_view", surface: "shop", product: productId }),
    }).catch(() => undefined);
  } catch { /* measurement never breaks the page */ }
}

// ---------- Variable products (M-077) ----------

/** One purchasable variation, as GET /api/shop sends it: id woo-<parent>-<variation>. */
export type ShopVariation = { id: string; attributes: Record<string, string>; price: number; stock: number; image: string | null; sku: string | null; was?: number; unit?: string; steps?: PriceStep[]; wholesaleFrom?: number; facts?: Fact[] };
export type ShopOption = { name: string; options: string[] };
/** The member's choices so far: attribute name → option. */
export type Choice = Record<string, string>;
export type OptionState = "available" | "out" | "none";

const fits = (variation: ShopVariation, choice: Choice) => Object.entries(choice).every(([name, value]) => variation.attributes[name] === value);

/**
 * Whether picking `value` for `name`, with the other choices kept, leads anywhere:
 * "available" when some variation in stock fits, "out" when only sold-out ones fit,
 * "none" when no variation is sold in that combination (the option is then disabled).
 */
export function optionState(variations: ShopVariation[], choice: Choice, name: string, value: string): OptionState {
  const next = { ...choice, [name]: value };
  const matching = variations.filter(v => fits(v, next));
  if (matching.some(v => v.stock > 0)) return "available";
  return matching.length ? "out" : "none";
}

/** The exact variation once every attribute is chosen; null before that or for no match. */
export function chosenVariation(attributes: ShopOption[], variations: ShopVariation[], choice: Choice): ShopVariation | null {
  if (!attributes.length || attributes.some(a => !choice[a.name])) return null;
  return variations.find(v => attributes.every(a => v.attributes[a.name] === choice[a.name])) ?? null;
}

/** Joins names as "Length", "Length and Colour", "Length, Colour and Texture". */
function joinNames(names: string[]) { return names.length < 2 ? names.join("") : names.slice(0, -1).join(", ") + " and " + names[names.length - 1]; }

/** Why Add to bag is not possible yet, in plain words; null when the choice can be bought. */
export function choiceReason(attributes: ShopOption[], variations: ShopVariation[], choice: Choice): string | null {
  const missing = attributes.filter(a => !choice[a.name]).map(a => a.name.toLowerCase());
  if (missing.length) return `Choose a ${joinNames(missing)} to add this to your bag.`;
  const variation = chosenVariation(attributes, variations, choice);
  if (!variation) return "This combination isn’t sold. Choose another option.";
  if (variation.stock <= 0) return "This combination is out of stock. Choose another option.";
  return null;
}

/** "Length: 20 in · Colour: 1B", in the product's attribute order. */
export function variationLabel(attributes: ShopOption[], variation: ShopVariation) {
  return attributes.map(a => `${a.name}: ${variation.attributes[a.name]}`).join(" · ");
}

/**
 * The choices a page opens with: the variation named in the address (a bag line or a
 * shared link), otherwise any attribute with a single option, which needs no decision.
 */
export function initialChoice(attributes: ShopOption[], variations: ShopVariation[], selected: string | null | undefined): Choice {
  const named = selected ? variations.find(v => v.id === selected) : undefined;
  if (named) return Object.fromEntries(attributes.map(a => [a.name, named.attributes[a.name]]));
  return Object.fromEntries(attributes.filter(a => a.options.length === 1).map(a => [a.name, a.options[0]]));
}

/** M-143: a Ghana phone number typed any usual way (024…, 233…, +233…). The server decides and stores it. */
export const isGhanaPhone = (value: string) => /^(?:\+?233|0)[235]\d{8}$/.test(value.replace(/[\s().-]/g, ""));
