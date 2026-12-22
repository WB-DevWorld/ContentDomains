// The shelf's price and option filters (M-144). GET /api/shop already answers with the whole
// matching list, so these narrow it in the browser: no extra request per tap. No React here.
import type { ShopVariation } from "./shop-helpers.ts";

export type RefinableProduct = { price: number; currency?: string; stock: number; variable?: boolean; variations?: ShopVariation[]; attributes?: { name: string; options: string[] }[] };
/** Chosen price bands ("50-100") and options ("Length:18 in"). Choices in one group add up; groups narrow each other. */
export type Refine = { prices: string[]; options: string[] };
export const NO_REFINE: Refine = { prices: [], options: [] };

export type PriceBand = { id: string; min: number; max: number; label: string };
const cedis = (n: number) => "GHS " + n.toLocaleString("en-GH");
const EDGES = [0, 50, 100, 250, 500, 1000];
export const PRICE_BANDS: PriceBand[] = EDGES.map((min, index) => {
  const max = EDGES[index + 1] ?? Infinity;
  return { id: `${min}-${max === Infinity ? "" : max}`, min, max, label: min === 0 ? "Under " + cedis(max) : max === Infinity ? cedis(min) + " and over" : cedis(min) + " to " + max.toLocaleString("en-GH") };
});

/** The bands are in cedis, so a price in another currency is in none of them. */
const inCedis = (product: RefinableProduct) => (product.currency ?? "GHS") === "GHS";

const splitOption = (value: string): [string, string] => { const at = value.indexOf(":"); return [value.slice(0, at), value.slice(at + 1)]; };
export const optionKey = (name: string, option: string) => name + ":" + option;

/** Everything a shopper could buy of a product: its variations, or the product itself. */
function sellable(product: RefinableProduct): { price: number; stock: number; attributes: Record<string, string[]> }[] {
  if (product.variable && product.variations?.length) return product.variations.map(v => ({ price: v.price, stock: v.stock, attributes: Object.fromEntries(Object.entries(v.attributes).map(([name, value]) => [name, [value]])) }));
  return [{ price: product.price, stock: product.stock, attributes: Object.fromEntries((product.attributes ?? []).map(a => [a.name, a.options])) }];
}

/**
 * One item of the product must fit every group at once: "18 in" and "Under GHS 250" shows a wig
 * only when its 18-inch version costs that, not when some other length does. In-stock only
 * applies to that same item.
 */
export function refineProducts<P extends RefinableProduct>(products: P[], refine: Refine, inStock: boolean): P[] {
  if (!refine.prices.length && !refine.options.length) return products;
  const bands = PRICE_BANDS.filter(band => refine.prices.includes(band.id));
  const groups = new Map<string, string[]>();
  for (const value of refine.options) { const [name, option] = splitOption(value); groups.set(name, [...(groups.get(name) ?? []), option]); }
  return products.filter(product => sellable(product).some(item =>
    (!inStock || item.stock > 0)
    && (!bands.length || inCedis(product) && bands.some(band => item.price >= band.min && item.price < band.max))
    && [...groups].every(([name, wanted]) => (item.attributes[name] ?? []).some(value => wanted.includes(value)))));
}

const inches = (value: string) => { const found = /\d+(\.\d+)?/.exec(value); return found ? Number(found[0]) : null; };
/** Sizes and lengths in number order ("14 in" before "102 in"); words in alphabetical order. */
export function sortOptions(options: string[]): string[] {
  const numeric = options.every(option => /^\d/.test(option.trim()));
  return [...options].sort((a, b) => numeric ? inches(a)! - inches(b)! || a.localeCompare(b) : a.localeCompare(b));
}

export type Facet = { name: string; options: string[] };
/** The groups worth offering for these products: price bands and options that actually split the list. */
export function facetsOf(products: RefinableProduct[], inStock = false): { bands: PriceBand[]; options: Facet[] } {
  // An option nobody can buy now would only lead to an empty shelf, so it waits for "Show out of stock too".
  const offered = (product: RefinableProduct) => sellable(product).filter(item => !inStock || item.stock > 0);
  const items = products.filter(inCedis).flatMap(offered);
  const bands = PRICE_BANDS.filter(band => items.some(item => item.price >= band.min && item.price < band.max));
  const found = new Map<string, Set<string>>();
  for (const product of products) {
    if (!product.variable) continue;
    for (const item of offered(product)) for (const [name, values] of Object.entries(item.attributes)) found.set(name, new Set([...(found.get(name) ?? []), ...values]));
  }
  const options = [...found].filter(([, values]) => values.size > 1).slice(0, 4).map(([name, values]) => ({ name, options: sortOptions([...values]).slice(0, 16) }));
  return { bands: bands.length > 1 ? bands : [], options };
}

/** Reads the choices from a page address; anything malformed is ignored. */
export function refineFromSearch(search: string): Refine {
  const params = new URLSearchParams(search);
  const known = new Set(PRICE_BANDS.map(band => band.id));
  return {
    prices: [...new Set(params.getAll("price"))].filter(id => known.has(id)),
    options: [...new Set(params.getAll("opt"))].filter(value => value.length <= 140 && value.indexOf(":") > 0 && value.indexOf(":") < value.length - 1).slice(0, 20),
  };
}
/** The page address for the server's filters plus these choices. */
export function withRefine(query: string, refine: Refine): string {
  const params = new URLSearchParams(query);
  for (const id of refine.prices) params.append("price", id);
  for (const value of refine.options) params.append("opt", value);
  const text = params.toString();
  return text ? "?" + text : "";
}
export const toggle = (list: string[], value: string) => list.includes(value) ? list.filter(item => item !== value) : [...list, value];
export const optionLabel = (value: string) => { const [name, option] = splitOption(value); return name + ": " + option; };
