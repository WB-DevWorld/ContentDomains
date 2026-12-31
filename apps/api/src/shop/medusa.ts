import type { Fetcher } from '../billing/woocommerce.js';
import { isPaystackCheckoutUrl } from '../billing/paystack.js';
import { closedDays } from './delivery-closed.js';
import { deliveryTerms, type DeliveryTerms } from './delivery-day.js';
import { localWords, productLinks, productPictures, versionPicture } from './medusa-content.js';
import type { MedusaMomo } from './momo.js';
import { firstParagraph, fullText, medusaText } from './plain-text.js';
import type { PriceStep, Product, ProductAttribute, ProductVariation } from './shop.service.js';

// CETECH's Medusa commerce core as the Matlao shop's catalogue, cart and payment authority
// (M-117). Matlao talks to Medusa's Store API only, with the Matlao channel's publishable
// key, so it sees exactly the products of the companies that channel sells. Matlao keeps
// the member's bag and the v10 order stages; Medusa prices the basket and delivery before
// payment, reserves stock when an order is placed, and Paystack verifies every payment.

/**
 * seller (M-124): the company code that sells every order of this store, whatever company
 * supplied the goods. ERPNext's ADR-0011 (20 Dec 2026): Consolidated Businesses, Medusa `cb`,
 * sells every online order, so one basket is one checkout, one payment and one order.
 * salesChannel (M-157): this shop's sales channel id in Medusa. Only when it is set does Matlao
 * read who sells each variant from metadata.cetech_sellers; unset, metadata.company names the seller.
 */
export type MedusaConfig = { baseUrl: string; publishableKey: string; paymentProvider: string; manualPayment: boolean; seller: string; salesChannel?: string };

// Medusa ids are a prefix and a 26-character ULID.
const ULID = '[0-9A-Z]{20,32}';
/**
 * med-<store>-variant_… (a product with one variant), med-<store>-prod_… (a product with
 * options) or med-<store>-prod_…-variant_…, where <store> is the connected store's key.
 */
export const MEDUSA_PRODUCT_ID = new RegExp(`^med-([a-z0-9]{1,16})-(prod_${ULID}(-variant_${ULID})?|variant_${ULID})$`);

/** The connected store a Medusa bag id belongs to. */
export function medusaStoreKey(productId: string): string | null {
  return MEDUSA_PRODUCT_ID.exec(productId)?.[1] ?? null;
}

/** The Medusa variant behind a bag id, or null for a product page id that needs options. */
export function medusaVariantId(productId: string): string | null {
  const match = new RegExp(`(variant_${ULID})$`).exec(productId);
  return match && MEDUSA_PRODUCT_ID.test(productId) ? match[1] : null;
}

type MedusaVariant = {
  id: string; title?: string | null; sku?: string | null; manage_inventory?: boolean; allow_backorder?: boolean; inventory_quantity?: number | null;
  calculated_price?: { calculated_amount?: number | null; original_amount?: number | null; currency_code?: string; calculated_price?: { id?: string | null; price_list_id?: string | null; price_list_type?: string | null } | null } | null; options?: { value?: string; option_id?: string; option?: { title?: string } | null }[] | null;
  thumbnail?: string | null; metadata?: Record<string, unknown> | null;
  prices?: { id?: string | null; amount?: number | string | null; currency_code?: string | null; min_quantity?: number | string | null; max_quantity?: number | string | null; price_list_id?: string | null; rules_count?: number | null }[] | null;
};
export type MedusaProduct = {
  id: string; title: string; subtitle?: string | null; description?: string | null; handle?: string; status?: string; thumbnail?: string | null; created_at?: string;
  images?: { url?: string }[] | null; categories?: { name?: string }[] | null; options?: { id: string; title?: string; values?: { value?: string }[] }[] | null;
  variants?: MedusaVariant[] | null; metadata?: Record<string, unknown> | null;
};

const text = (value: unknown, max: number) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');
/** Stock Medusa may sell: its own count when it manages stock, otherwise 99, as for WooCommerce. */
function variantStock(v: MedusaVariant) {
  if (v.manage_inventory === false || v.allow_backorder === true) return 99;
  return typeof v.inventory_quantity === 'number' && Number.isFinite(v.inventory_quantity) ? Math.max(0, Math.floor(v.inventory_quantity)) : 0;
}
function variantPrice(v: Pick<MedusaVariant, 'calculated_price'>) {
  const amount = Number(v.calculated_price?.calculated_amount);
  return Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) / 100 : null;
}

/** M-161: the price before a sale, only while Medusa itself says that a sale price list set today's price. */
function variantWas(v: MedusaVariant) {
  const price = variantPrice(v);
  const before = Math.round(Number(v.calculated_price?.original_amount) * 100) / 100;
  return v.calculated_price?.calculated_price?.price_list_type === 'sale' && price !== null && Number.isFinite(before) && before > price ? before : null;
}
// ERPNext's words for one whole piece: the price needs no unit then.
const ONE_PIECE = /^(nos?\.?|units?|each|ea|pieces?|pcs?|items?)$/i;
/** M-161: what one of a variant is, when it is not simply one piece: "yard", "pair" or "pack of 6". */
function variantUnit(v: MedusaVariant) {
  const pack = Number(v.metadata?.cetech_units_in_pack);
  if (Number.isSafeInteger(pack) && pack > 1) return `pack of ${pack}`;
  const unit = text(v.metadata?.cetech_unit, 40);
  return unit && !ONE_PIECE.test(unit) ? unit.toLowerCase() : null;
}
const MAX_STEPS = 12;
/**
 * M-183: what one costs when several are bought. Only prices for everybody count: Medusa also sends
 * those of a price list or a customer group. Where no step covers a number, Medusa charges the price
 * of one, and during a sale the lower of the two; the steps say the same. Empty when nothing changes
 * with the number, and when Medusa may charge something else: today's price comes from another row or
 * an overriding list, a list or a rule has steps of its own (Medusa does not say for whom), or a step
 * costs more than one alone.
 */
export function quantitySteps(v: Pick<MedusaVariant, 'prices' | 'calculated_price'>, currency: string): PriceStep[] {
  const today = variantPrice(v);
  const whole = (value: unknown) => (value === null || value === undefined ? null : Number(value));
  const applied = v.calculated_price?.calculated_price;
  const sent = (v.prices ?? []).filter((p) => p?.currency_code?.toLowerCase() === currency.toLowerCase());
  const counted = (p: (typeof sent)[number]) => whole(p.min_quantity) !== null || whole(p.max_quantity) !== null;
  if (applied?.price_list_type === 'override' || sent.some((p) => (p.price_list_id || p.rules_count) && counted(p))) return [];
  // M-184: behind a sale, a price for some people only cannot be told from everybody's.
  if (sale(v) && sent.some((p) => !p.price_list_id && p.rules_count)) return [];
  const rows = sent.filter((p) => !p.price_list_id && !p.rules_count)
    .map((p) => ({ id: p.id, from: whole(p.min_quantity) ?? 1, to: whole(p.max_quantity), price: Math.round(Number(p.amount) * 100) / 100, plain: whole(p.min_quantity) === null && whole(p.max_quantity) === null }));
  if (today === null || rows.some((r) => !(r.price > 0) || !Number.isSafeInteger(r.from) || r.from < 1 || (r.to !== null && (!Number.isSafeInteger(r.to) || r.to < r.from)))) return [];
  const one = rows.find((r) => r.plain);
  const first = rows.find((r) => r.from === 1);
  if (!sale(v) && applied?.id && first?.id && !rows.some((r) => r.from === 1 && r.id === applied.id)) return [];
  const limited = rows.filter((r) => !r.plain).sort((a, b) => a.from - b.from);
  // Behind a step without an end, one that ends falls back to it and not to the price of one.
  if (!limited.length || limited.some((r, i) => r.to === null && limited.slice(i + 1).some((later) => later.to !== null)) || limited.some((r) => first && r.price > first.price)
    // Of two steps without an end Medusa charges the cheaper one, so a dearer one behind it never counts.
    || limited.some((r, i) => r.to === null && limited.slice(i + 1).some((later) => later.price > r.price)) || limited.some((r, i) => i > 0 && r.from <= (limited[i - 1]!.to ?? limited[i - 1]!.from))) return [];
  const steps: PriceStep[] = [];
  const put = (from: number, to: number | null, price: number) => {
    const paid = sale(v) ? Math.min(price, today) : price;
    const last = steps[steps.length - 1];
    if (last && last.price === paid) last.to = to; else steps.push({ from, to, price: paid });
  };
  let next = 1;
  for (const [i, row] of limited.entries()) {
    if (row.from > next) { if (!one) return []; put(next, row.from - 1, one.price); }
    const following = limited[i + 1]?.from;
    const to = row.to ?? (following ? following - 1 : null);
    put(row.from, to, row.price);
    if (to === null) { next = 0; break; }
    next = to + 1;
  }
  if (next) { if (!one) return []; put(next, null, one.price); }
  // A list's price that is dearer than today's still undercuts a step above it.
  if (!sale(v) && sent.some((p) => p.price_list_id && !(Number(p.amount) >= Math.max(...steps.map((s) => s.price))))) return [];
  return steps.length > 1 && steps.length <= MAX_STEPS && steps[0]!.price === today ? steps : [];
}
const sale = (v: Pick<MedusaVariant, 'calculated_price'>) => v.calculated_price?.calculated_price?.price_list_type === 'sale';
/** M-161: the price before a sale, the unit and the prices for several, each only when there is one to show. */
function variantPricing(v: MedusaVariant, currency: string) {
  const was = variantWas(v); const unit = variantUnit(v); const steps = quantitySteps(v, currency);
  // Sent in single pieces; a pack is counted here as one.
  const pieces = Number(v.metadata?.cetech_wholesale_from ?? NaN); const pack = Number(v.metadata?.cetech_units_in_pack ?? 1);
  const wholesale = Number.isSafeInteger(pieces) && pieces > 1 ? Math.max(2, Math.ceil(pieces / (Number.isSafeInteger(pack) && pack > 1 ? pack : 1))) : NaN;
  return { ...(wholesale <= 100_000 ? { wholesaleFrom: wholesale } : {}), ...(was ? { was } : {}), ...(unit ? { unit } : {}), ...(steps.length ? { steps } : {}) };
}

/**
 * M-184: metadata.cetech_delivery_wish, one word for the whole store or an object by sales channel
 * id. A channel the object does not name has no wish, and so has a word Matlao does not know.
 */
export function deliveryWish(metadata: Record<string, unknown> | null | undefined, channel?: string): { pickupOnly?: true; askFirst?: true } {
  const sent = metadata?.cetech_delivery_wish;
  const byChannel = record(sent);
  const word = byChannel ? (channel && Object.hasOwn(byChannel, channel) ? byChannel[channel] : null) : sent;
  if (word === 'ask_first') return { askFirst: true };
  // Collected only, at a shop that does not hand it over: nobody can receive it without asking.
  if (word === 'pick_up_only' || word === 'not_delivered') return metadata?.no_pickup === true ? { askFirst: true } : { pickupOnly: true };
  return {};
}

const MAX_SPECIFICATIONS = 80;
/**
 * M-161: metadata.cetech_specifications as the Commerce Bridge sends it: [{code, name, value, unit,
 * group, group_order}] in the PIM's order. A row that cannot be read is left out, never guessed.
 * On a variant only what differs from its product is sent, and "value": null means that the
 * product's detail does not apply to that version: it is kept here with no options. So is a
 * variant's row that cannot be read, because the product's value is then not known to hold.
 */
export function specifications(metadata: Record<string, unknown> | null | undefined, forVariant = false): ProductAttribute[] {
  const sent = metadata?.cetech_specifications;
  if (!Array.isArray(sent)) return [];
  const rows: { order: number; row: ProductAttribute }[] = [];
  const seen = new Set<string>();
  for (const item of sent.slice(0, 300)) {
    const entry = record(item);
    const code = text(entry?.code, 80); const name = text(entry?.name, 80);
    if (!entry || !code || (!name && !forVariant) || seen.has(code)) continue;
    const { value } = entry;
    const words = !name && !CONDITION_CODES.includes(code) ? '' : typeof value === 'boolean' ? (value ? 'Yes' : 'No') : typeof value === 'number' && Number.isFinite(value) ? String(value) : typeof value === 'string' ? medusaText(value, 1000).replace(/\s+/g, ' ').trim() : '';
    if (!words && !forVariant) continue;
    if (rows.length >= MAX_SPECIFICATIONS && !CONDITION_CODES.includes(code)) continue;
    const unit = text(entry.unit, 30); const group = text(entry.group, 60);
    const order = typeof entry.group_order === 'number' && Number.isFinite(entry.group_order) ? entry.group_order : Infinity;
    seen.add(code);
    rows.push({ order, row: { name: name || code, options: words ? [unit ? words + (/^[%°"′″]/.test(unit) ? '' : ' ') + unit : words] : [], code, ...(group ? { group } : {}) } });
  }
  // Array.prototype.sort is stable, so the PIM's order stands inside a group.
  return rows.sort((a, b) => (a.order === b.order ? 0 : a.order - b.order)).map(({ row }) => row);
}
/** The PIM's codes for goods that are not new or have a fault. */
const CONDITION_CODES = ['condition', 'condition_grade', 'known_faults'];
/** Whether a fact is a warning: a condition other than new, or a fault that is known. */
export const isWarning = ({ code, options: [words] }: ProductAttribute): boolean => Boolean(words) && (code === 'condition' ? !/^(brand )?new$/i.test(words!) : code === 'known_faults' && !/^(none( found| known)?|no( known)? faults?( found)?)\.?$/i.test(words!));
// Medusa's own stand-in for a product without choices ("Default option", "Default option value").
const NO_CHOICE = /^default(\s+(option|title))?(\s+value)?$/i;

/** The company a product belongs to, set by the Commerce Bridge, and how members see it. */
export function productCompany(product: Pick<MedusaProduct, 'metadata'>): { code: string; name: string } | null {
  const code = text(product.metadata?.company, 40).toLowerCase();
  if (!code || !/^[a-z0-9-]+$/.test(code)) return null;
  return { code, name: text(product.metadata?.company_name, 80) || code.toUpperCase() };
}

const record = (value: unknown) => (value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null);
/**
 * M-157: who sells a variant in one sales channel and currency, as the Commerce Bridge writes it:
 * metadata.cetech_sellers {channel id: {currency: {company, company_name}}}. undefined when the
 * field is missing or empty (the Bridge's "taken back"): metadata.company is then used as before.
 * null when it names nobody for this channel and currency: Medusa refuses to sell it here.
 */
export function variantSeller(variant: { metadata?: Record<string, unknown> | null }, channel: string, currency: string): { code: string; name: string } | null | undefined {
  const sent = variant.metadata?.cetech_sellers;
  if (sent === undefined || sent === null) return undefined;
  const sellers = record(sent);
  if (sellers && !Object.keys(sellers).length) return undefined;
  const here = sellers && Object.hasOwn(sellers, channel) ? record(sellers[channel]) : null;
  const seller = here && Object.hasOwn(here, currency.toLowerCase()) ? record(here[currency.toLowerCase()]) : null;
  // The same rule for a company's short word as CETECH Medusa's (its src/lib/sellers.ts).
  const code = text(seller?.company, 200).toLowerCase();
  return /^[a-z0-9][a-z0-9_-]{0,39}$/.test(code) ? { code, name: text(seller?.company_name, 80) || code.toUpperCase() } : null;
}

/**
 * M-124 addendum: the business that owns the goods, which may differ from the company that
 * sells them (Consolidated Businesses sells everything today, ERPNext ADR-0011). Read from
 * metadata.owner and metadata.owner_name when the Bridge or a seller sets them, else the
 * selling company, so every product always names an owner. Never shown as the seller.
 */
export function productOwner(product: Pick<MedusaProduct, 'metadata'>, company: { code: string; name: string }): { code: string; name: string } {
  const code = text(product.metadata?.owner, 40).toLowerCase();
  if (!code || !/^[a-z0-9-]+$/.test(code)) return company;
  return { code, name: text(product.metadata?.owner_name, 80) || code.toUpperCase() };
}

/** M-161: a product's facts as they hold for one version: its own win, and those without a value do not apply to it. */
export function withOwnFacts(facts: ProductAttribute[], own: ProductAttribute[]): ProductAttribute[] {
  const mine = new Map(own.map((fact) => [fact.code, fact]));
  const kept = facts.map((fact) => (fact.code && mine.get(fact.code)) || fact);
  return [...kept, ...own.filter((fact) => !facts.some((f) => f.code === fact.code))].filter((fact) => fact.options.length);
}

/**
 * A Medusa product as an official product. One variant: a simple product whose id names
 * the variant. Several: a variable product whose variations are Medusa's variants with a
 * price in the region. A product without a price or a company is left out, not guessed.
 * M-157: only variants of one seller are kept: `prefer` when it sells any of them in cedis, else the
 * first one's. In dollars metadata.company, which is the cedi seller, names nobody,
 * and nothing is sold here yet.
 */
export function productFromMedusa(product: MedusaProduct, store: { key: string; label: string; mode: 'sell' | 'redirect'; productUrl?: string }, currency = 'GHS', channel?: string, prefer?: string | null): Product | null {
  if (!product?.id || (product.status && product.status !== 'published')) return null;
  const general = productCompany(product);
  const told = (v: MedusaVariant) => (channel ? variantSeller(v, channel, currency) : undefined);
  const offered = (product.variants ?? []).filter((v) => v?.id && variantPrice(v) !== null)
    .map((v) => { const seller = told(v); return { v, named: Boolean(seller), company: seller === undefined ? general : seller }; }).filter((o) => o.company);
  const dollars = store.mode === 'sell' && currency !== 'GHS';
  const chosen = offered.find((o) => (dollars ? o.named : o.company!.code === prefer)) ?? offered[0];
  if (!chosen) return null;
  const company = chosen.company!;
  // Nobody is named in dollars: list only what this shop's own seller sells, as in cedis (M-130).
  if (dollars && !chosen.named && prefer && company.code !== prefer) return null;
  const variants = offered.filter((o) => o.company!.code === company.code && (!dollars || o.named === chosen.named)).map((o) => o.v).slice(0, 300);
  // M-181: what the PIM's staff chose for this shop. Cedis are Ghana's prices; in dollars the country is not known.
  const local = localWords(product.metadata, currency === 'GHS' ? 'GH' : null, channel);
  const storeTitle = text(product.title, 200);
  const title = text(local.title, 200) || storeTitle;
  const images = productPictures(product, title, channel);
  const categories = (product.categories ?? []).map((c) => text(c?.name, 80)).filter(Boolean).slice(0, 10);
  const base = {
    title, ...(title === storeTitle ? {} : { storeTitle }), description: firstParagraph(local.short_description || product.subtitle || local.long_description || product.description, 220), category: categories[0] ?? 'Shop', currency,
    image: images[0]?.src ?? null, pickup: product.metadata?.no_pickup !== true, sample: false, ...deliveryWish(product.metadata, channel),
    images, details: fullText(local.long_description || product.description), ...productLinks(product.metadata, channel), attributes: specifications(product.metadata), categories,
    createdAt: product.created_at && Number.isFinite(Date.parse(product.created_at)) ? new Date(product.created_at).toISOString() : null,
    ...(dollars && !chosen.named ? {} : { company: company.code, companyName: company.name }), ...(dollars ? { canBuy: false as const } : {}), owner: productOwner(product, company),
    store: { key: store.key, label: store.label, mode: store.mode },
    ...(store.mode === 'redirect' && store.productUrl && product.handle && /^[a-z0-9-]{1,200}$/.test(product.handle) ? { outUrl: store.productUrl.replace('{handle}', product.handle) } : {}),
  };
  if (store.mode === 'redirect' && !base.outUrl) return null;
  const prefix = `med-${store.key}-`;
  if (!base.title) return null;
  const optionTitles = new Map((product.options ?? []).map((o) => [o.id, text(o.title, 60)]));
  const choicesOf = (v: MedusaVariant) => {
    const choices: Record<string, string> = {};
    for (const chosen of Array.isArray(v.options) ? v.options : []) {
      if (!chosen) continue;
      const name = text(chosen.option?.title, 60) || optionTitles.get(chosen.option_id ?? '') || '';
      const value = text(chosen.value, 80);
      if (name && value) choices[name] = value;
    }
    return choices;
  };
  // A condition always applies. Where a version's own cannot be read, a warning on the product stands
  // for it, and "New" or "None found" does not.
  const ownFacts = (v: MedusaVariant) => specifications(v.metadata, true).filter((f) => f.options.length || !base.attributes.some((a) => a.code === f.code && isWarning(a)));
  if (variants.length === 1 && !(product.options ?? []).some((o) => (o.values ?? []).length > 1)) {
    const v = variants[0];
    // M-161: the only version's own size or colour is a fact about the product, so it is said, not asked.
    const own = ownFacts(v);
    const stated = Object.entries(choicesOf(v)).filter(([name, value]) => !NO_CHOICE.test(name) && !NO_CHOICE.test(value) && !base.attributes.some((a) => a.name.toLowerCase() === name.toLowerCase()))
      .map(([name, value]) => ({ name, options: [value] }));
    return { ...base, id: `${prefix}${v.id}`, attributes: [...stated, ...withOwnFacts(base.attributes, own)], price: variantPrice(v)!, stock: variantStock(v), sku: text(v.sku, 60) || null, ...variantPricing(v, currency) };
  }
  const variations: ProductVariation[] = variants.map((v) => {
    const attributes = choicesOf(v);
    const facts = ownFacts(v);
    if (!Object.keys(attributes).length && v.title) attributes.Option = text(v.title, 80);
    return { id: `${prefix}${product.id}-${v.id}`, attributes, price: variantPrice(v)!, stock: variantStock(v), image: versionPicture(v, product, channel), sku: text(v.sku, 60) || null, ...variantPricing(v, currency), ...(facts.length ? { facts } : {}) };
  });
  const names = [...new Set(variations.flatMap((v) => Object.keys(v.attributes)))].slice(0, 8);
  // Every value can be chosen (M-161): a shorter list hid versions that the "From" price still counted.
  const variationAttributes = names.map((name) => ({ name, options: [...new Set(variations.map((v) => v.attributes[name]).filter(Boolean))] }));
  const inStock = variations.filter((v) => v.stock > 0);
  return {
    ...base, id: `${prefix}${product.id}`, sku: null, attributes: [...variationAttributes, ...base.attributes],
    price: Math.min(...(inStock.length ? inStock : variations).map((v) => v.price)),
    stock: variations.reduce((sum, v) => sum + v.stock, 0),
    variable: true, variationAttributes, variations,
  };
}

export type MedusaRegion = { id: string; currency_code: string; countries?: { iso_2?: string }[] | null };
export type MedusaCartItem = { variant_id?: string | null; quantity?: number; unit_price?: number; total?: number };
export type MedusaCart = { id: string; items?: MedusaCartItem[] | null; total?: number; shipping_total?: number; currency_code?: string; region_id?: string };
export type MedusaOrder = { id: string; display_id?: number; total?: number; currency_code?: string };
/** M-143: the parts of a placed order Matlao reads back. Medusa works out both statuses itself. */
export type MedusaPlacedOrder = MedusaOrder & {
  email?: string | null; status?: string; payment_status?: string; fulfillment_status?: string;
  payment_collections?: { captured_amount?: number | null; refunded_amount?: number | null }[] | null;
  fulfillments?: { canceled_at?: string | null; metadata?: Record<string, unknown> | null }[] | null;
};
const isDay = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value + 'T00:00:00Z')) && new Date(value + 'T00:00:00Z').toISOString().startsWith(value);
export type MedusaOrderState = { paid: boolean; cancelled: boolean; refunded: boolean; capturedMinor: number; refundedMinor: number; fulfilment: 'none' | 'packed' | 'shipped' | 'delivered'; /** M-184: the last day a pickup order is kept, YYYY-MM-DD. */ collectBy: string | null };

/**
 * What a placed order says about money and goods. A part-packed, -shipped or -delivered order still
 * counts as not there yet, so a member is never told that everything is ready or on its way
 * while some of it is not.
 */
export function medusaOrderState(order: MedusaPlacedOrder): MedusaOrderState {
  const minor = (pick: 'captured_amount' | 'refunded_amount') => (order.payment_collections ?? []).reduce((sum, c) => sum + (Math.round(Number(c?.[pick] ?? 0) * 100) || 0), 0);
  const capturedMinor = minor('captured_amount'); const refundedMinor = minor('refunded_amount');
  const f = order.fulfillment_status;
  return {
    paid: order.payment_status === 'captured' || order.payment_status === 'authorized',
    cancelled: order.status === 'canceled',
    refunded: order.payment_status === 'refunded' || (refundedMinor > 0 && refundedMinor >= capturedMinor),
    capturedMinor, refundedMinor,
    fulfilment: f === 'delivered' ? 'delivered' : f === 'shipped' ? 'shipped' : f === 'fulfilled' ? 'packed' : 'none',
    // Goods made ready in parts: the order is kept until the latest of their days.
    collectBy: (order.fulfillments ?? []).filter((f) => f && !f.canceled_at).map((f) => f.metadata?.cetech_collect_by).filter(isDay).sort().at(-1) ?? null,
  };
}
/**
 * M-158: what Medusa charges for each variant in a cart, so lines add up to its total even when a
 * number of the same thing costs less than that many times one. Null when Medusa's lines cannot be
 * matched to the basket or do not make up its goods total: the listed prices then stay.
 */
export function medusaLineAmounts(cart: MedusaCart, wanted: { variantId: string; quantity: number }[], goods: number): Map<string, number> | null {
  const found = new Map<string, { quantity: number; amount: number }>();
  for (const item of cart.items ?? []) {
    const quantity = Number(item?.quantity); const amount = Number(item?.total ?? Number(item?.unit_price ?? NaN) * quantity);
    if (!item?.variant_id || !Number.isFinite(quantity) || !Number.isFinite(amount) || amount < 0) return null;
    const known = found.get(item.variant_id) ?? { quantity: 0, amount: 0 };
    found.set(item.variant_id, { quantity: known.quantity + quantity, amount: known.amount + amount });
  }
  if (found.size !== wanted.length || wanted.some((line) => found.get(line.variantId)?.quantity !== line.quantity)) return null;
  // Rounded so that the pesewas of the lines are exactly the pesewas of the goods.
  const amounts = new Map<string, number>(); let sum = 0; let shown = 0;
  for (const [variantId, { amount }] of found) {
    sum += amount;
    const upTo = Math.round(Number((sum * 100).toFixed(4)));
    amounts.set(variantId, (upTo - shown) / 100);
    shown = upTo;
  }
  return shown === Math.round(goods * 100) ? amounts : null;
}

/** description (M-151) carries the timing and what happens next, in the shop's own words. */
export type ShippingOption = { id: string; name: string; amount: number; code: string; description: string; /** Days without this delivery, YYYY-MM-DD. */ closed?: string[]; /** The hours and weekdays its promised day is counted with. */ terms?: DeliveryTerms | null };
/** Shop orders the bridge can read back: cart, then order once paid. */
export class MedusaError extends Error {
  constructor(message: string, readonly status: number, readonly type = '', readonly code = '', readonly path = '') { super(message); }
}

/** M-130: Medusa refuses a basket holding a product that has left the Matlao shop. */
export const notSoldHere = (error: unknown): error is MedusaError => error instanceof MedusaError && error.status < 500 && /not sold in this shop/i.test(error.message);

/** M-187: Medusa could not place an order because its goods are sold out. It says so before it asks Paystack about the payment. */
export const goodsGone = (message: string | null, code = ''): boolean => code === 'insufficient_inventory' || /required inventory|not enough stock/i.test(message ?? '');

/** M-151, CETECH_Medusa CM-045: Medusa refuses manual MoMo for this basket or this member, in words written for the customer. */
export const momoRefusal = (error: unknown): string | null => error instanceof MedusaError && error.status === 400 && /mobile money/i.test(error.message) ? error.message : null;

/**
 * CETECH_Medusa CM-052: Medusa refuses before a payment has started. It names the three reasons a
 * shop can act on in `code`. What it says when a payment starts is written for shoppers; sentences
 * from its own workings (they name an id, a provider, a variant) and from other calls are not shown.
 */
export function paymentRefusal(error: unknown): { code: string; message: string } | null {
  if (!(error instanceof MedusaError) || error.status !== 400 || error.type !== 'not_allowed') return null;
  const known = ['total_changed', 'no_price', 'no_delivery'].includes(error.code);
  if (!known && !error.path.endsWith('/payment-sessions')) return null;
  const internal = /\b[a-z]+_[0-9a-z]+\b|\b(provider|session|collection|variant|inventory|cart|region)s?\b/i.test(error.message);
  return { code: error.code, message: internal ? '' : error.message.replace(/(?<![.!?])$/, '.') };
}

/** A small Store API client. Every call carries the publishable key; nothing uses an admin key. */
export class MedusaClient {
  constructor(private readonly config: MedusaConfig, private readonly fetcher: Fetcher = fetch) {}

  private async call<T>(path: string, init: { method?: string; body?: unknown; timeoutMs?: number } = {}): Promise<T> {
    const response = await this.fetcher(this.config.baseUrl + path, {
      method: init.method ?? 'GET',
      headers: { 'content-type': 'application/json', accept: 'application/json', 'x-publishable-api-key': this.config.publishableKey },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(init.timeoutMs ?? 15_000),
    });
    const raw = await response.text();
    let parsed: unknown = null;
    try { parsed = raw ? JSON.parse(raw) : null; } catch { /* not JSON */ }
    if (!response.ok) {
      const refusal = parsed as { message?: string; type?: string; code?: string } | null;
      throw new MedusaError(text(refusal?.message, 300) || `Medusa answered ${response.status}`, response.status, text(refusal?.type, 40), text(refusal?.code, 40), path);
    }
    return parsed as T;
  }

  /** The region Matlao sells in: cedis, for Ghana. */
  async region(): Promise<MedusaRegion> {
    const ghana = await this.regionIn('GHS');
    if (!ghana) throw new MedusaError('Medusa has no region in cedis.', 503);
    return ghana;
  }

  /**
   * M-157: the region priced in a currency, or null when Medusa has none. A currency can have
   * several regions. For cedis it is the one with Ghana in it, never just the first in the list.
   */
  async regionIn(currency: string): Promise<MedusaRegion | null> {
    const { regions } = await this.call<{ regions: MedusaRegion[] }>('/store/regions?limit=100');
    const priced = regions.filter((r) => r.currency_code?.toUpperCase() === currency);
    return (currency === 'GHS' ? priced.find((r) => r.countries?.some((c) => c.iso_2 === 'gh')) : undefined) ?? priced[0] ?? null;
  }

  /** Published products of the Matlao channel with region prices and sellable stock, at most `cap`. */
  async listProducts(regionId: string, cap = 1000): Promise<MedusaProduct[]> {
    const fields = encodeURIComponent('*variants.calculated_price,*variants.prices,+variants.inventory_quantity,*variants.options,*options,*options.values,*images,*categories,+metadata');
    const products: MedusaProduct[] = [];
    for (let offset = 0; offset < cap; offset += 100) {
      const page = await this.call<{ products: MedusaProduct[]; count: number }>(`/store/products?region_id=${encodeURIComponent(regionId)}&limit=100&offset=${offset}&fields=${fields}`);
      products.push(...page.products);
      if (page.products.length < 100 || products.length >= page.count) break;
    }
    return products.slice(0, cap);
  }

  async createCart(input: { regionId: string; email?: string; items: { variantId: string; quantity: number; metadata?: Record<string, string> }[]; address?: { firstName: string; address: string; city: string; phone?: string }; metadata: Record<string, string> }): Promise<MedusaCart> {
    const { cart } = await this.call<{ cart: MedusaCart }>('/store/carts', { method: 'POST', body: {
      region_id: input.regionId, ...(input.email ? { email: input.email } : {}), metadata: input.metadata,
      items: input.items.map((item) => ({ variant_id: item.variantId, quantity: item.quantity, ...(item.metadata ? { metadata: item.metadata } : {}) })),
      shipping_address: { country_code: 'gh', ...(input.address ? { first_name: input.address.firstName, address_1: input.address.address, city: input.address.city, ...(input.address.phone ? { phone: input.address.phone } : {}) } : {}) },
    } });
    return cart;
  }

  /** Medusa lists an option's metadata, which holds its closed days and hours, only when asked. */
  async shippingOptions(cartId: string): Promise<ShippingOption[]> {
    const { shipping_options } = await this.call<{ shipping_options: { id: string; name: string; amount?: number; calculated_price?: { calculated_amount?: number }; type?: { code?: string; description?: string | null }; metadata?: unknown }[] }>(`/store/shipping-options?cart_id=${encodeURIComponent(cartId)}&fields=%2Bmetadata`);
    return shipping_options.map((o) => ({ id: o.id, name: o.name, amount: Number(o.amount ?? o.calculated_price?.calculated_amount ?? NaN), code: o.type?.code ?? '', description: text(o.type?.description, 600), closed: closedDays(o.metadata), terms: deliveryTerms(o.metadata) }));
  }

  /** M-151: the ids of the payment methods Medusa offers in a region. Manual MoMo appears only once the shop has set its account. */
  async paymentProviders(regionId: string): Promise<string[]> {
    const { payment_providers } = await this.call<{ payment_providers: { id: string }[] }>(`/store/payment-providers?region_id=${encodeURIComponent(regionId)}`);
    return payment_providers.map((p) => p.id);
  }

  /** M-151: where a manual MoMo payment stands. The order's own email is the key; another one is a 404. */
  async momo(orderId: string, email: string): Promise<MedusaMomo> {
    return (await this.call<{ momo: MedusaMomo }>(`/store/momo/${encodeURIComponent(orderId)}?email=${encodeURIComponent(email)}`)).momo;
  }
  /** The one extra 15 minutes. */
  async extendMomo(orderId: string, email: string): Promise<MedusaMomo> {
    return (await this.call<{ momo: MedusaMomo }>(`/store/momo/${encodeURIComponent(orderId)}/extend`, { method: 'POST', body: { email } })).momo;
  }
  /** M-224: the shopper changed their mind before sending any proof (CETECH_Medusa PR 116). */
  async cancelMomo(orderId: string, email: string): Promise<MedusaMomo> {
    return (await this.call<{ momo: MedusaMomo }>(`/store/momo/${encodeURIComponent(orderId)}/cancel`, { method: 'POST', body: { email } })).momo;
  }
  /** "I have made payment": the transaction ID and the screenshot, for staff to check. */
  async sendMomoProof(orderId: string, email: string, proof: { transactionId: string; screenshot: string }): Promise<MedusaMomo> {
    return (await this.call<{ momo: MedusaMomo }>(`/store/momo/${encodeURIComponent(orderId)}/proof`, { method: 'POST', timeoutMs: 25_000, body: { email, transaction_id: proof.transactionId, screenshot: proof.screenshot } })).momo;
  }

  async addShippingMethod(cartId: string, optionId: string): Promise<MedusaCart> {
    const { cart } = await this.call<{ cart: MedusaCart }>(`/store/carts/${encodeURIComponent(cartId)}/shipping-methods`, { method: 'POST', body: { option_id: optionId } });
    return cart;
  }

  /** Starts payment and returns Paystack's hosted page, or null for the manual provider or any other address. */
  async startPayment(cartId: string, providerId: string, email: string): Promise<{ url: string | null }> {
    const { payment_collection } = await this.call<{ payment_collection: { id: string } }>('/store/payment-collections', { method: 'POST', body: { cart_id: cartId } });
    const { payment_collection: withSession } = await this.call<{ payment_collection: { payment_sessions?: { provider_id: string; data?: Record<string, unknown> }[] } }>(
      `/store/payment-collections/${encodeURIComponent(payment_collection.id)}/payment-sessions`, { method: 'POST', body: { provider_id: providerId, data: { email } } });
    const session = withSession.payment_sessions?.find((s) => s.provider_id === providerId);
    // Members are only ever sent to Paystack's own checkout to pay, never to any other https
    // address the commerce service might return (same check as Matlao's own Paystack client).
    const url = session?.data?.paystackTxAuthorizationUrl;
    return { url: isPaystackCheckoutUrl(url) ? url : null };
  }

  /** M-143: a placed order by its id, with its payment and fulfilment state. */
  async order(orderId: string): Promise<MedusaPlacedOrder> {
    const { order } = await this.call<{ order: MedusaPlacedOrder }>(`/store/orders/${encodeURIComponent(orderId)}?fields=${encodeURIComponent('*fulfillments')}`);
    if (order?.id !== orderId) throw new MedusaError('Medusa answered with another order.', 502);
    return order;
  }

  /**
   * Completes a cart. Medusa asks the provider (Paystack verifies) before it makes an order.
   * `refused` means Medusa would not place the order for another reason than an unconfirmed
   * payment, such as stock so it says nothing about whether the member paid. `busy` is no answer at all: ask again later.
   */
  async complete(cartId: string): Promise<{ order: MedusaOrder | null; error: string | null; code?: string; refused?: boolean; busy?: boolean; unclear?: boolean; momoRefusal?: string }> {
    try {
      const result = await this.call<{ type: 'order' | 'cart'; order?: MedusaOrder; error?: { message?: string; code?: string; type?: string } }>(`/store/carts/${encodeURIComponent(cartId)}/complete`, { method: 'POST', body: {} });
      if (result.type === 'order' && result.order) return { order: result.order, error: null };
      const said = text(result.error?.message, 300); const code = text(result.error?.code, 60);
      // A payment still on its way (requires_more), or no reason at all, does not say that nothing was paid.
      // Sold out is a refusal whichever way Medusa sends it (M-224).
      return { order: null, error: said || 'Payment not confirmed yet.', ...(goodsGone(said, code) ? { code, refused: true } : !said || /requires_more/i.test(result.error?.type ?? '') ? { unclear: true } : {}) };
    } catch (error) {
      // Medusa's usual answer for a payment page that was left: not paid, which is no refusal (M-158).
      if (error instanceof MedusaError && error.status === 400 && /was not authorized with the provider/i.test(error.message)) return { order: null, error: 'Payment not confirmed yet.' };
      if (error instanceof MedusaError && error.status < 500) return { order: null, error: error.message, code: error.code, ...([401, 409, 429].includes(error.status) ? { busy: true } : { refused: true, momoRefusal: momoRefusal(error) ?? undefined }) };
      throw error;
    }
  }
}
