import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException, type OnApplicationBootstrap } from '@nestjs/common';
import { logEvent } from '../observability.js';
import { randomUUID } from 'node:crypto';
import { DatabaseService, type SqlClient } from '../database.js';
import { enforceWriteLimit } from '../content/write-limits.js';
import type { ActingAccount } from '../content/content.service.js';
import { BillingService } from '../billing/billing.service.js';
import { DEAD_STATUSES, PAID_STATUSES, WooClient, billingMode, metaValue, wooConfig, type Fetcher, type WooOrder, type WooProduct, type WooVariation } from '../billing/woocommerce.js';
import { loadShopSettings, parseShopSettings, type ShopSettings } from './shop-settings.js';
import { FlairocCatalog, stampProducts } from '../commerce/flairoc.js';
import type { CommerceEvents } from '../commerce/commerce-events.js';
import { plainText } from './plain-text.js';
import { MEDUSA_PRODUCT_ID, MedusaClient, MedusaError, medusaOrderState, medusaLineAmounts, medusaStoreKey, medusaVariantId, momoRefusal, isWarning, goodsGone, notSoldHere, paymentRefusal, productFromMedusa, type ShippingOption } from './medusa.js';
import { DELIVERY_OPTION, deliveryKind, deliveryOptions, hasNamedDelivery, type DeliveryOption } from './delivery-options.js';
import { dueDay } from './promised-day.js';
import { MOMO_PROVIDER, momoView, parseMomoProof, type MedusaMomo, type MomoView } from './momo.js';
import { orderEmailDue, orderRef, planOrderEmail } from './order-emails.js';
import { StoreBilling } from './store-billing.js';
import { parseDeliveryContact, parsePickupPhone, parseStationContact } from './delivery-contact.js';
import { assertSavedPlace, readPlaces } from './places.js';
import { parseWhatsapp } from '../content/whatsapp.js';
import { ShopHides, isHidden } from './shop-hides.js';
import { ShopPictures } from './pictures.js';
import { WOO_STORE_PRODUCT_ID, connectedStores, listWooStoreProducts, productFromWooStore, sellerGroup, type ConnectedStore } from './stores.js';
import { requireDuty } from '../auth/staff-duties.js';
import { LATE_PAYMENT_DAYS, SHOP_TASKS, TASK_SQL, shopWork, type ShopTask } from './shop-work.js';

// The official Matlao shop, ported from the v10 prototype (M-057). Products, prices and
// stock come from WooCommerce; Matlao keeps the bag and the v10 order stages, and creates
// a WooCommerce goods order, then a separate delivery order once staff quote delivery.
// Nothing ships while a payment is missing. On staging, MATLAO_BILLING_MODE=simulate
// gives v10's labelled sample products and simulated payments (M-056), refused on matlao.com.

/** M-181: sizes are smaller copies of the same picture, smallest first, when the shared picture store has them. */
export type ProductImage = { src: string; alt: string; sizes?: { src: string; width: number }[] };
/** M-181: a manual, another document or a video of a product. */
export type ProductLink = { title: string; url: string; kind?: string };
/** M-161: code and group are the PIM's, on a specification a connected Medusa store sends. */
export type ProductAttribute = { name: string; options: string[]; code?: string; group?: string };
/**
 * One purchasable variation of a variable product (M-077). Its id is woo-<parent>-<variation>
 * (sample-… on staging); attributes maps each "Used for variations" attribute to its option.
 */
/** M-183: the price of one when `from` to `to` (null: any more) are bought. */
export type PriceStep = { from: number; to: number | null; price: number };
export type ProductVariation = { id: string; attributes: Record<string, string>; price: number; stock: number; image: string | null; sku: string | null;
  /** M-161: the price before a sale, what one of it is ("yard"), and the facts that differ from the product's (no options: does not apply). */
  was?: number; unit?: string; steps?: PriceStep[]; wholesaleFrom?: number; facts?: ProductAttribute[] };
/**
 * An official product. description stays the short card text; M-075 adds the detail page
 * fields, all read from WooCommerce as plain text. Nothing here is invented: a field
 * WooCommerce leaves empty stays empty (sku null, attributes []).
 */
export type Product = {
  id: string; title: string; description: string; category: string; price: number; currency: string; stock: number; image: string | null; pickup: boolean; sample: boolean;
  images: ProductImage[]; details: string; sku: string | null; attributes: ProductAttribute[]; categories: string[]; createdAt: string | null;
  /**
   * M-077: a variable product. price is then the lowest price a member can buy now ("From"),
   * stock the sum over its variations, variationAttributes the option lists to choose from
   * and variations every published, purchasable variation with a positive price.
   */
  variable?: boolean; variationAttributes?: ProductAttribute[]; variations?: ProductVariation[];
  /** M-181: on the product's own page and in Compare, not in lists. */
  documents?: ProductLink[]; videos?: ProductLink[];
  /** M-181: Medusa's own title where title is Matlao's, because Medusa's messages use it. Never sent to members. */
  storeTitle?: string;
  /** M-161: the price before a sale and what one of it is ("yard"), for a product without choices. */
  was?: number; unit?: string;
  /** M-183: what one costs when several are bought; on a variable product each version has its own. */
  steps?: PriceStep[];
  /** M-184: from this number the shop has a wholesale price, given on asking. */
  wholesaleFrom?: number;
  /** M-184: the seller's delivery wish: collected only, or not sold before the shop has been asked. */
  pickupOnly?: true; askFirst?: true;
  /** M-117: the company that sells it in its store (Medusa products only), and its name. */
  company?: string; companyName?: string;
  /**
   * M-124 addendum: the business that owns the goods (Medusa products only). One checkout
   * covers every owner; this tag is how orders and ERPNext still tell them apart.
   */
  owner?: { code: string; name: string };
  /**
   * M-117: the connected store a product comes from (absent for the original WooCommerce
   * store and samples). In redirect mode "Buy" leaves Matlao through /api/out/store/:id
   * for outUrl, which is never sent to members as such.
   */
  store?: { key: string; label: string; mode: 'sell' | 'redirect' }; outUrl?: string;
  /** M-157: who sells it, by name, while the shop names sellers (settings.dollarsEnabled). */
  seller?: { code: string; name: string };
  /** M-157: false when nobody sells it in the currency it is shown in. */
  canBuy?: false;
};
/** M-157: the currencies the shop can be seen in. Everything is still sold in cedis. */
export type ShopCurrency = 'GHS' | 'USD';
const shopCurrency = (value: unknown): ShopCurrency => (value === 'USD' ? 'USD' : 'GHS');

/** Fields of a WooCommerce product the shop reads beyond billing's WooProduct type. */
type WooShopProduct = WooProduct & { sku?: string; date_created_gmt?: string; attributes?: { name?: string; options?: unknown[]; visible?: boolean; variation?: boolean }[] };
/**
 * An order line. M-124 addendum: owner and ownerName name the business that owns the goods,
 * source the connected store they came from ("woo" for the original store), so a single
 * checkout still records who owns each line and where it came from. M-158: amount is what the
 * whole line cost in Medusa, which may be less than the number times the listed price; unitPrice
 * is then that amount shared out. Orders without it cost the number times unitPrice.
 */
type Line = { productId: string; title: string; quantity: number; unitPrice: number; amount?: number; options?: string; company?: string; companyName?: string; /** M-157: the seller, while the shop names sellers. companyName on orders before M-124 is the supplier. */ soldBy?: string; owner?: string; ownerName?: string; source?: string };
type OrderRow = {
  id: string; account_id: string; stage: Stage; method: 'pickup' | 'delivery'; country: string; area: string; lines: unknown;
  goods_total: string | number; currency: string; simulated: boolean; goods_woo_order_id: string | number | null; goods_payment_url: string | null;
  goods_paid_at: Date | string | null; delivery_quote: string | number | null; delivery_woo_order_id: string | number | null; delivery_payment_url: string | null;
  delivery_paid_at: Date | string | null; refund_amount: string | number | null; note: string | null; version: number; created_at: Date | string; updated_at: Date | string;
  /** M-087 (migration 0054). */
  quote_expires_at?: Date | string | null; woo_synced_stage?: string | null;
  /** M-117 (migration 0068). */
  backend?: 'woocommerce' | 'medusa'; store?: string | null; medusa_cart_id?: string | null; medusa_order_id?: string | null; company?: string | null;
  /** M-124 (migration 0073): Medusa's display_id, ERPNext's "Store order number". */
  medusa_display_id?: string | number | null;
  /** M-143 (migration 0102). */
  contact_phone?: string | null; contact_whatsapp?: string | null; delivery_address?: string | null; ready_at?: Date | string | null; collect_by?: Date | string | null; delivered_at?: Date | string | null;
  refunded_total?: string | number; payment_refusal?: string | null; backend_checked_at?: Date | string | null;
  /** M-151 (migration 0119). */
  delivery_option?: string | null; delivery_option_name?: string | null; /** Migration 0142. */ delivery_terms?: unknown; payment_method?: 'paystack' | 'momo' | null; momo_expires_at?: Date | string | null; momo_submitted_at?: Date | string | null;
};
type StageEvent = { action?: string; to?: string; staff?: boolean; change?: string | null };
type AdminOrderRow = OrderRow & { display_name: string; task: ShopTask | null };
export type Stage = 'awaiting-payment' | 'awaiting-quote' | 'quote-ready' | 'delivery-due' | 'quote-expired' | 'ready-to-dispatch' | 'dispatched' | 'pickup' | 'collected' | 'refund-pending' | 'refunded' | 'cancelled' | 'needs-review';

/**
 * M-077: one labelled sample variable product, so options, the bag and simulated checkout
 * can be tried on staging without WooCommerce. Like the other samples it is never real.
 */
const SAMPLE_VARIABLE: Product = {
  id: 'sample-braid-pack', title: 'Sample braiding hair pack', description: 'A staging sample with two lengths and two colours. Not a real product.', category: 'Braiding hair',
  price: 65, currency: 'GHS', stock: 21, image: '/media/braids-sm.webp', pickup: true, sample: true,
  images: [{ src: '/media/braids-sm.webp', alt: 'Braids, sample photo' }, { src: '/media/social/braid-process-1.webp', alt: 'Braiding in progress, sample photo' }],
  details: 'A staging sample that shows how options work. Choose a length and a colour; one combination is out of stock. No money moves.',
  sku: null, attributes: [{ name: 'Length', options: ['20 in', '26 in'] }, { name: 'Colour', options: ['1B off black', '27 honey blonde'] }], categories: ['Braiding hair'], createdAt: null,
  variable: true,
  variationAttributes: [{ name: 'Length', options: ['20 in', '26 in'] }, { name: 'Colour', options: ['1B off black', '27 honey blonde'] }],
  variations: [
    { id: 'sample-braid-pack-20-1b', attributes: { Length: '20 in', Colour: '1B off black' }, price: 65, stock: 9, image: '/media/braids-sm.webp', sku: null },
    { id: 'sample-braid-pack-20-27', attributes: { Length: '20 in', Colour: '27 honey blonde' }, price: 70, stock: 4, image: '/media/social/braid-process-1.webp', sku: null },
    { id: 'sample-braid-pack-26-1b', attributes: { Length: '26 in', Colour: '1B off black' }, price: 80, stock: 8, image: '/media/braids-sm.webp', sku: null },
    { id: 'sample-braid-pack-26-27', attributes: { Length: '26 in', Colour: '27 honey blonde' }, price: 85, stock: 0, image: '/media/social/braid-process-1.webp', sku: null },
  ],
};

/** The v10 prototype's sample shelf, offered only in simulate mode on staging. */
export const SAMPLE_PRODUCTS: Product[] = [
  { id: 'sample-comb', title: 'Amber detangling comb', description: 'Wide rounded teeth and a compact handle.', category: 'Styling tools', price: 38, currency: 'GHS', stock: 8, image: '/media/shop/comb.webp', pickup: true, sample: true, images: [{ src: '/media/shop/comb.webp', alt: 'Amber detangling comb' }], details: 'Wide rounded teeth and a compact handle.', sku: null, attributes: [], categories: ['Styling tools'], createdAt: null },
  { id: 'sample-scrunchie', title: 'Plum satin scrunchie', description: 'One gathered satin tie in deep plum.', category: 'Accessories', price: 22, currency: 'GHS', stock: 12, image: '/media/shop/scrunchie.webp', pickup: true, sample: true, images: [{ src: '/media/shop/scrunchie.webp', alt: 'Plum satin scrunchie' }], details: 'One gathered satin tie in deep plum.', sku: null, attributes: [], categories: ['Accessories'], createdAt: null },
  { id: 'sample-clips', title: 'Studio sectioning clips', description: 'A set of three long clips in terracotta.', category: 'Styling tools', price: 36, currency: 'GHS', stock: 10, image: '/media/shop/clips.webp', pickup: true, sample: true, images: [{ src: '/media/shop/clips.webp', alt: 'Studio sectioning clips' }], details: 'A set of three long clips in terracotta.', sku: null, attributes: [], categories: ['Styling tools'], createdAt: null },
  { id: 'sample-pick', title: 'Wood-handled hair pick', description: 'Metal tines and a smooth wooden grip.', category: 'Styling tools', price: 45, currency: 'GHS', stock: 5, image: '/media/shop/pick.webp', pickup: true, sample: true, images: [{ src: '/media/shop/pick.webp', alt: 'Wood-handled hair pick' }], details: 'Metal tines and a smooth wooden grip.', sku: null, attributes: [], categories: ['Styling tools'], createdAt: null },
  { id: 'sample-wrap', title: 'Cinnamon satin wrap', description: 'A soft square wrap with a stitched edge.', category: 'Accessories', price: 58, currency: 'GHS', stock: 7, image: '/media/shop/wrap.webp', pickup: true, sample: true, images: [{ src: '/media/shop/wrap.webp', alt: 'Cinnamon satin wrap' }], details: 'A soft square wrap with a stitched edge.', sku: null, attributes: [], categories: ['Accessories'], createdAt: null },
  SAMPLE_VARIABLE,
  { id: 'sample-brush', title: 'Detailing edge brush', description: 'Fine bristles and a tapered sectioning tip.', category: 'Styling tools', price: 24, currency: 'GHS', stock: 6, image: '/media/shop/brush.webp', pickup: true, sample: true, images: [{ src: '/media/shop/brush.webp', alt: 'Detailing edge brush' }], details: 'Fine bristles and a tapered sectioning tip.', sku: null, attributes: [], categories: ['Styling tools'], createdAt: null },
];

const plain = (html: string | undefined) => (html ?? '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#8217;/g, '’').replace(/\s+/g, ' ').trim().slice(0, 400);
const shortText = (value: unknown, max: number) => (typeof value === 'string' ? plainText(value, max) : '');
const iso = (value: Date | string | null) => (value === null ? null : new Date(value).toISOString());
const round = (value: number) => Math.round(value * 100) / 100;

/** Stock as WooCommerce reports it: out of stock 0, a managed count, otherwise 99 (unmanaged). */
function wooStock(item: { stock_status?: string; manage_stock?: unknown; stock_quantity?: number | null }) {
  return item.stock_status === 'outofstock' ? 0 : item.manage_stock === true && typeof item.stock_quantity === 'number' ? Math.max(0, item.stock_quantity) : 99;
}
const optionKey = (value: string) => value.trim().toLowerCase();

/**
 * The purchasable variations of a variable product (M-077). Only published, purchasable
 * variations with a positive price, and only those that name an option for every
 * "Used for variations" attribute: an "Any …" variation would need the chosen value sent
 * as order metadata, which Matlao does not do, so it is left out rather than guessed.
 */
export function variationsFromWoo(parent: WooProduct, variations: WooVariation[]): { attributes: ProductAttribute[]; variations: ProductVariation[]; stock: number } {
  const product = parent as WooShopProduct;
  const names = (product.attributes ?? []).filter((a) => a && a.variation === true && typeof a.name === 'string')
    .map((a) => ({ name: shortText(a.name, 60), options: (a.options ?? []).map((o) => shortText(o, 80)).filter(Boolean) }))
    .filter((a) => a.name).slice(0, 8);
  const parentStock = wooStock(product);
  let parentStockShared = false;
  let ownStock = 0;
  const kept: ProductVariation[] = [];
  for (const v of variations.slice(0, 300)) {
    if (!v || !Number.isSafeInteger(v.id) || v.id <= 0 || v.status !== 'publish' || v.purchasable === false) continue;
    const price = Number(v.price);
    if (!Number.isFinite(price) || price <= 0) continue;
    const chosen: Record<string, string> = {};
    for (const attribute of names) {
      const found = (v.attributes ?? []).find((a) => typeof a?.name === 'string' && optionKey(shortText(a.name, 60)) === optionKey(attribute.name));
      const option = shortText(found?.option, 80);
      if (!option) break;
      // Use the parent's spelling of the option so pickers and variations agree.
      chosen[attribute.name] = attribute.options.find((o) => optionKey(o) === optionKey(option)) ?? option;
    }
    if (!names.length || Object.keys(chosen).length !== names.length) continue;
    // A variation whose stock WooCommerce manages on the parent shares the parent's count.
    const shared = v.manage_stock === 'parent';
    const stock = shared ? (v.stock_status === 'outofstock' ? 0 : parentStock) : wooStock(v);
    if (shared && stock > 0) parentStockShared = true;
    if (!shared) ownStock += stock;
    const image = typeof v.image?.src === 'string' && /^https:\/\//.test(v.image.src) ? v.image.src : null;
    kept.push({ id: `woo-${product.id}-${v.id}`, attributes: chosen, price, stock, image, sku: shortText(v.sku, 60) || null });
  }
  // Option lists: the parent's order, only options that some kept variation uses.
  const attributes = names.map((a) => {
    const used = new Set(kept.map((v) => v.attributes[a.name]));
    const ordered = a.options.filter((o) => used.has(o));
    return { name: a.name, options: [...ordered, ...[...used].filter((o) => !ordered.includes(o))].slice(0, 40) };
  });
  // Stock is the sum over variations; a shared parent count is added once, not per variation.
  return { attributes, variations: kept, stock: ownStock + (parentStockShared ? parentStock : 0) };
}

/**
 * A WooCommerce product as an official product. Simple products as before; a variable
 * product only when its variations were read (M-077), never from the parent's own price.
 */
export function productFromWoo(input: WooProduct, currency: string, variationList?: WooVariation[]): Product | null {
  const product = input as WooShopProduct;
  if (product.status !== 'publish' || product.purchasable === false) return null;
  if (product.type !== 'simple' && !(product.type === 'variable' && variationList)) return null;
  let price = Number(product.price);
  let stock = wooStock(product);
  let variable: Pick<Product, 'variable' | 'variationAttributes' | 'variations'> = {};
  if (product.type === 'variable') {
    const read = variationsFromWoo(product, variationList ?? []);
    if (!read.variations.length) return null;
    const inStock = read.variations.filter((v) => v.stock > 0);
    price = Math.min(...(inStock.length ? inStock : read.variations).map((v) => v.price));
    // Variations sharing the parent's stock count it once.
    stock = read.stock;
    variable = { variable: true, variationAttributes: read.attributes, variations: read.variations };
  }
  if (!Number.isFinite(price) || price <= 0) return null;
  const tags = (product.tags ?? []).map((tag) => tag.slug);
  return {
    id: `woo-${product.id}`, title: product.name, description: plain(product.short_description || product.description), category: product.categories?.[0]?.name ?? 'Shop',
    price, currency, stock, image: product.images?.[0]?.src ?? null, pickup: !tags.includes('no-pickup'), sample: false,
    images: (product.images ?? []).filter((image) => typeof image?.src === 'string' && /^https:\/\//.test(image.src)).slice(0, 12)
      .map((image) => ({ src: image.src, alt: shortText(image.alt, 200) || product.name })),
    details: plainText(product.description || product.short_description, 4000),
    sku: shortText(product.sku, 60) || null,
    // Visible attributes only (WooCommerce's "Visible on the product page"), as plain text.
    attributes: (product.attributes ?? []).filter((a) => a && a.visible !== false && typeof a.name === 'string')
      .map((a) => ({ name: shortText(a.name, 60), options: (a.options ?? []).map((o) => shortText(o, 80)).filter(Boolean).slice(0, 20) }))
      .filter((a) => a.name && a.options.length).slice(0, 12),
    categories: (product.categories ?? []).map((c) => c.name).filter((name) => typeof name === 'string' && name.trim()).slice(0, 10),
    createdAt: product.date_created_gmt && Number.isFinite(Date.parse(product.date_created_gmt + 'Z')) ? new Date(product.date_created_gmt + 'Z').toISOString() : null,
    ...variable,
  };
}

// M-077: woo-<parent>-<variation> names one variation of a variable product (migration 0049).
const WOO_OR_SAMPLE_ID = /^(woo-[0-9]{1,18}(-[0-9]{1,18})?|sample-[a-z0-9-]{1,40})$/;
// M-117: med-<store>-… names a product or variant of a connected Medusa store and
// wcs-<store>-<id> a product of a WooCommerce store connected in redirect mode (migration 0068).
const PRODUCT_ID = { test: (value: string) => WOO_OR_SAMPLE_ID.test(value) || MEDUSA_PRODUCT_ID.test(value) || WOO_STORE_PRODUCT_ID.test(value) };

/** What members see of a product: everything but the stored outbound address and the store's own title. */
export function forMembers(product: Product): Product {
  if (product.outUrl === undefined && product.storeTitle === undefined) return product;
  const { outUrl: _out, storeTitle: _title, ...rest } = product;
  return rest;
}

/**
 * M-161: a product in a list. Specifications stay on its own page and in Compare, so the shelf does
 * not grow with them. A condition other than new and a known fault are kept: a card can sell in one
 * tap, so it must never let such goods look new and whole.
 */
export function forShelf(product: Product): Product {
  // M-181: a card shows one picture, so only that one brings its sizes; links stay on the product's page.
  const { documents: _documents, videos: _videos, ...listed } = forMembers(product);
  const whole = listed.images.some((image, at) => at > 0 && image.sizes) ? { ...listed, images: listed.images.map((image, at) => (at ? { src: image.src, alt: image.alt } : image)) } : listed;
  if (!whole.attributes.some((a) => a.code) && !whole.variations?.some((v) => v.facts)) return whole;
  return {
    ...whole, attributes: whole.attributes.filter((a) => !a.code || isWarning(a)),
    ...(whole.variations ? { variations: whole.variations.map(({ facts, ...v }) => { const kept = facts?.filter(isWarning); return kept?.length ? { ...v, facts: kept } : v; }) } : {}),
  };
}

/**
 * M-157: names the seller on what is sold here. A sell store lists only its seller company's
 * products (M-130), so the product's company is that seller, never the owner of the goods.
 */
function withSeller(product: Product): Product {
  return product.store?.mode === 'sell' && product.company && product.companyName ? { ...product, seller: { code: product.company, name: product.companyName } } : product;
}
/** M-157: a Medusa store has a list for each currency; a WooCommerce store has one, in its own. */
const listKey = (store: ConnectedStore, currency: ShopCurrency) => (store.kind === 'medusa' && currency !== 'GHS' ? `${store.key}:${currency}` : store.key);

/** Something the bag can hold: a simple product, or one variation of a variable product. */
export type Purchasable = { id: string; product: Product; variation: ProductVariation | null; title: string; price: number; stock: number; pickup: boolean; options: string };

/** "Length: 20 in · Colour: 1B", in the product's attribute order. */
export function optionsLabel(product: Product, variation: ProductVariation): string {
  return (product.variationAttributes ?? []).map((a) => `${a.name}: ${variation.attributes[a.name]}`).join(' · ');
}

/**
 * The exact item behind a bag id. A variable product's own id is not purchasable: a member
 * buys one of its variations, whose price, stock and options are its own; pickup follows
 * the parent's no-pickup tag.
 */
export function findPurchasable(products: Product[], id: string): Purchasable | null {
  for (const product of products) {
    if (product.id === id) return product.variable ? null : { id, product, variation: null, title: product.title, price: product.price, stock: product.stock, pickup: product.pickup, options: '' };
    if (product.variable && id.startsWith(product.id + '-')) {
      const variation = product.variations?.find((v) => v.id === id);
      if (variation) return { id, product, variation, title: product.title, price: variation.price, stock: variation.stock, pickup: product.pickup, options: optionsLabel(product, variation) };
    }
  }
  return null;
}

/** M-184: how many can be bought without asking first. */
export const buyableStock = (item: Purchasable): number => (item.product.askFirst ? 0 : item.stock);

/** M-183: what one costs in a line of `quantity`. */
export const priceFor = (item: Purchasable, quantity: number): number => (item.variation ?? item.product).steps?.find((s) => quantity >= s.from && (s.to === null || quantity <= s.to))?.price ?? item.price;

/**
 * Who sells a bag item, which decides its checkout. The original WooCommerce store and
 * samples are "woo" (Matlao); a connected store's item is that store's key. M-124: a Medusa
 * store sells every item as one company (ERPNext ADR-0011), so a mixed basket from one store
 * is one checkout, whatever company supplied each item (M-117 split it per company).
 * An item no longer offered stays apart, so checkout can ask for it to be removed.
 */
export function sellerOf(product: Product | null, productId: string): { group: string; label: string } {
  if (product?.store) return { group: sellerGroup(product.store.key), label: product.store.label };
  const key = medusaStoreKey(productId);
  return key ? { group: `${key}:unknown`, label: 'items no longer offered' } : { group: 'woo', label: 'Matlao' };
}

/** M-124: Medusa's display_id when it is a positive whole number, else null. */
const displayId = (order: { display_id?: number | null }) => (Number.isSafeInteger(order.display_id) && Number(order.display_id) > 0 ? Number(order.display_id) : null);

/** WooCommerce ids for an order line: woo-<parent> or woo-<parent>-<variation>. */
export function wooLineIds(productId: string): { productId: number; variationId?: number } {
  const match = /^woo-([0-9]{1,18})(?:-([0-9]{1,18}))?$/.exec(productId);
  if (!match) throw new ConflictException('An item is no longer offered. Remove it from the bag to continue.');
  return match[2] ? { productId: Number(match[1]), variationId: Number(match[2]) } : { productId: Number(match[1]) };
}

/** Variable products whose variations are read per catalogue refresh, and how many at once. */
const MAX_VARIABLE = 40;
const VARIATION_CONCURRENCY = 4;
export const SORTS = ['featured', 'newest', 'price-asc', 'price-desc'] as const;
export type Discovery = { q: string; category: string; sort: typeof SORTS[number]; stock: 'in' | 'any'; source: 'all' | 'matlao' | 'flairoc' };
type Listed = { id: string; category: string; title: string };

/** Reads the shop's discovery query; anything unknown falls back to the default. */
export function parseDiscovery(query: Record<string, unknown>): Discovery {
  const one = (value: unknown) => (typeof value === 'string' ? value : Array.isArray(value) && typeof value[0] === 'string' ? value[0] : '');
  const sort = one(query.sort);
  const source = one(query.source);
  return {
    q: one(query.q).replace(/\s+/g, ' ').trim().slice(0, 80),
    category: one(query.category).trim().slice(0, 60),
    sort: (SORTS as readonly string[]).includes(sort) ? sort as Discovery['sort'] : 'featured',
    stock: one(query.stock) === 'any' ? 'any' : 'in',
    source: source === 'matlao' || source === 'flairoc' ? source : 'all',
  };
}

const fold = (value: string) => value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/**
 * Filters and sorts official products and FLAIROC links separately. The two lists are
 * never merged, so FLAIROC (which has no price) never enters price ordering.
 */
export function discoverProducts<E extends Listed>(products: Product[], external: E[], options: Discovery) {
  const words = fold(options.q).split(' ').filter(Boolean);
  const matches = (text: string) => { const hay = fold(text); return words.every((word) => hay.includes(word)); };
  const category = fold(options.category);
  const inCategory = (names: string[]) => !category || category === 'all' || names.some((name) => fold(name) === category);
  const categories = Array.from(new Set([...products.flatMap((p) => p.categories.length ? p.categories : [p.category]), ...external.map((p) => p.category)]));
  let official = options.source === 'flairoc' ? [] : products.filter((p) =>
    (options.stock === 'any' || p.stock > 0) && inCategory(p.categories.length ? p.categories : [p.category]) &&
    matches([p.title, p.description, p.details, p.sku ?? '', ...p.categories, p.category, ...p.attributes.flatMap((a) => [a.name, ...a.options]),
      ...(p.variationAttributes ?? []).flatMap((a) => [a.name, ...a.options])].join(' ')));
  // Array.prototype.sort is stable, so equal keys keep WooCommerce's (featured) order.
  // A variable product's price is its "From" price (M-077), so it sorts by that.
  // Prices in different currencies cannot be compared as numbers (M-146), so each currency is
  // sorted on its own: cedis first, then the others by code.
  const currency = (a: Product, b: Product) => (a.currency === b.currency ? 0 : a.currency === 'GHS' ? -1 : b.currency === 'GHS' ? 1 : a.currency < b.currency ? -1 : 1);
  if (options.sort === 'price-asc') official = [...official].sort((a, b) => currency(a, b) || a.price - b.price);
  if (options.sort === 'price-desc') official = [...official].sort((a, b) => currency(a, b) || b.price - a.price);
  if (options.sort === 'newest') official = [...official].sort((a, b) => (b.createdAt ? Date.parse(b.createdAt) : 0) - (a.createdAt ? Date.parse(a.createdAt) : 0));
  const links = options.source === 'matlao' ? [] : external.filter((p) => inCategory([p.category]) && matches([p.title, p.category, 'FLAIROC'].join(' ')));
  return { products: official, external: links, categories };
}

/** down: the connected stores that did not answer ('' is the original shop), so what is missing can be told apart from what is gone. */
export type Listing = { products: Product[]; source: 'woocommerce' | 'stores' | 'sample' | 'none'; reason: string | null; down: string[]; /** Products staff hid (M-130), known even while their store is down. */ hiddenIds?: string[] };

/** GET /shop/products/:id. */
type ProductPage = {
  product: Product; related: Product[]; selected: string | null; payments: { simulated: boolean; mode: string };
  settings: Pick<ShopSettings, 'officialEnabled' | 'officialCountries' | 'deliveryCountries' | 'pickupEnabled' | 'pickupDesk' | 'domains' | 'countries' | 'dollarsEnabled'>;
};

export type ShopOptions = { env?: NodeJS.ProcessEnv; fetcher?: Fetcher; now?: () => number; flairoc?: FlairocCatalog; events?: CommerceEvents | null; /** How long a page waits for a store it has no list from yet. */ browseWaitMs?: number };

/**
 * How a store's list is read. Checkout wants it at most a minute old; pages would rather answer at once.
 * A redirect store sells nothing here, so nobody waits long for it except on its own product's page.
 * That short wait is 'brief'. 'browse' is for pages that only list products, which skip it after a wait in vain.
 * The worker, which keeps nobody waiting, reads 'every' store afresh: a notice must not rest on an old list.
 */
type Reading = 'every' | 'fresh' | 'stale' | 'brief' | 'browse';
/** The bag and checkout need nothing from a redirect store, so it never holds them up. Saving one of its products may take a short wait. */
const readingFor = (store: ConnectedStore, wanted: boolean, reading: Reading | 'save'): Reading => {
  if (store.mode === 'redirect' && !wanted && (reading === 'fresh' || reading === 'stale' || reading === 'save')) return 'browse';
  return reading !== 'save' ? reading : store.mode === 'redirect' ? 'brief' : 'fresh';
};
/** A list this old is still shown while a new one is fetched. Checkout and Medusa check the price again. */
const STALE_MS = 10 * 60_000;
/** After a store fails, pages leave it alone this long instead of each waiting for it. */
const STORE_REST_MS = 20_000;
const SLOW_STORE_MS = 5000;

@Injectable()
export class ShopService implements OnApplicationBootstrap {
  private readonly env: NodeJS.ProcessEnv;
  private readonly fetcher?: Fetcher;
  private cache: { at: number; products: Product[] } | null = null;
  /** M-117: each connected store's last good product list; one store's failure never blocks the rest. */
  private readonly storeCache = new Map<string, { at: number; products: Product[] }>();
  /** One read of a store at a time, shared by everyone who needs it, and when it last failed. */
  private readonly storeReads = new Map<string, Promise<{ products: Product[]; ok: boolean }>>();
  private readonly storeFailed = new Map<string, number>();
  /** When a store last kept someone waiting in vain, until it answers. */
  private readonly storeLate = new Map<string, number>();
  private readonly browseWaitMs: number;
  /** M-151: delivery prices by basket, and the email each open MoMo order was placed with. Memory only. */
  private readonly quotes = new Map<string, { at: number; answer: Promise<{ shipping: ShippingOption[]; momo: boolean; goods: number | null; lines: { productId: string; quantity: number; amount: number }[] | null }> }>();
  private readonly momoEmails = new Map<string, string>();
  /** How long Medusa gets before "sold out" is asked about again (M-187). */
  private readonly soldOutPauseMs: number = 2_000;
  /** M-151: when the worker first saw a MoMo order confirmed without its money, or unknown to Medusa. */
  private readonly momoDoubts = new Map<string, { of: 'unknown' | 'unfunded'; at: number }>();
  // M-073/M-074: the FLAIROC source and commerce events, shared with the commerce module.
  private readonly flairoc: FlairocCatalog;
  private readonly events: CommerceEvents | null;
  /** M-117 addendum: what connected stores pay Matlao. */
  readonly storeBilling: StoreBilling;
  /** M-229: small copies of product photos. */
  readonly pictures: ShopPictures;
  /** M-130: staff hides; Matlao can hide a product or an owner, never make one sellable. */
  readonly hides: ShopHides;
  constructor(private readonly db: DatabaseService, billing: BillingService | null, options?: ShopOptions) {
    this.env = options?.env ?? process.env;
    this.fetcher = options?.fetcher;
    this.flairoc = options?.flairoc ?? new FlairocCatalog({ env: this.env });
    this.events = options?.events ?? null;
    this.browseWaitMs = options?.browseWaitMs ?? 4000;
    this.storeBilling = new StoreBilling(db, options?.now);
    this.hides = new ShopHides(db);
    this.pictures = new ShopPictures(this.env, this.fetcher, options?.now);
    billing?.onOtherOrder((orderId) => this.reconcileWooOrder(orderId));
  }

  private mode() { return billingMode(this.env); }
  private woo(): WooClient | null { const config = wooConfig(this.env); return config ? new WooClient(config, this.fetcher) : null; }
  private environment() { try { return new URL(this.env.APP_ORIGIN ?? '').host || 'unknown'; } catch { return 'unknown'; } }
  private simulated() { return this.mode() === 'simulate' && !this.woo(); }
  /** M-117: the connected stores other than the original WooCommerce store. */
  private stores(): ConnectedStore[] { return connectedStores(this.env).stores.filter((s) => !s.legacy); }
  private store(key: string | null | undefined) { return key ? this.stores().find((s) => s.key === key) ?? null : null; }
  private medusaFor(store: ConnectedStore | null): MedusaClient | null { return store?.medusa ? new MedusaClient(store.medusa, this.fetcher) : null; }

  /**
   * M-117: one catalogue from every connected store. The original WooCommerce store (or
   * v10's samples in simulate mode) comes first, then each connected store in list order.
   * All stores are read in parallel; a store that fails keeps its last good list.
   */
  async products(reading: Reading | 'save' = 'fresh', productId?: string, currency: ShopCurrency = 'GHS'): Promise<Listing> {
    // M-130: hidden products leave listings, product pages, the bag and checkout at once.
    const [all, hides, { settings }] = await Promise.all([this.allProducts(reading, productId, currency), this.hides.active(), loadShopSettings(this.db)]);
    const listed = hides.length ? { ...all, hiddenIds: hides.filter((h) => h.kind === 'product').map((h) => h.target), products: all.products.filter((p) => !isHidden(p, hides)) } : all;
    return settings.dollarsEnabled ? { ...listed, products: listed.products.map(withSeller) } : listed;
  }

  /** M-157: the currency a page asked for, or cedis while the choice is switched off. */
  private async currencyOf(value: unknown): Promise<ShopCurrency> {
    const wanted = shopCurrency(value);
    return wanted === 'GHS' || (await loadShopSettings(this.db)).settings.dollarsEnabled ? wanted : 'GHS';
  }

  /** Every product the stores offer, before staff hides (M-130). Staff pages read this. */
  private async allProducts(reading: Reading | 'save' = 'fresh', productId = '', currency: ShopCurrency = 'GHS'): Promise<Listing> {
    // M-117 addendum: a store that has not paid its fees, or owes commission, is not listed.
    const standing = await this.storeBilling.standings();
    const stores = this.stores().filter((s) => standing.get(s.key)?.listed !== false);
    const wanted = medusaStoreKey(productId) ?? WOO_STORE_PRODUCT_ID.exec(productId)?.[1];
    const [own, ...others] = await Promise.all([this.ownProducts(currency), ...stores.map((store) => this.storeProducts(store, readingFor(store, store.key === wanted, reading), currency))]);
    const down = [...(own.down ?? []), ...stores.filter((_, index) => !others[index]!.ok).map((store) => store.key)];
    if (!stores.length) return { ...own, down };
    // A linked store that is not Medusa has one list, in its own currency: in dollars, only what is in dollars.
    const products = [...own.products, ...others.flatMap((o) => o.products)].filter((p) => currency === 'GHS' || p.currency === currency);
    const answered = others.some((o) => o.ok);
    if (!products.length && currency !== 'GHS' && !down.length) return { products, down, source: 'none', reason: 'Nothing is priced in US dollars yet. Choose cedis to see the shop.' };
    if (!products.length) return { products, down, source: 'none', reason: currency === 'GHS' && (answered || own.source !== 'none') ? 'More products are coming to the Matlao shop soon.' : currency === 'GHS' ? 'The shop could not be reached just now.' : 'Some shops could not be reached just now.' };
    // The original shop's "not connected yet" note is only said when it has nothing to show itself.
    return { products, down, source: own.source === 'sample' ? 'sample' : 'stores', reason: !others.every((o) => o.ok) ? 'Some shops could not be reached just now.' : own.products.length ? own.reason : null };
  }

  /** Reads every store once when the API starts, so the first visitor after a release does not wait. */
  onApplicationBootstrap(): void {
    void this.products('browse').catch(() => undefined);
  }

  /**
   * M-117: one connected store's products, cached for a minute. Sell stores list nothing while payments are off.
   * One slow store never holds a page up: with a recent list the page gets that at once while a new one is
   * fetched, and without one it waits a few seconds, then goes on without the store and says so.
   * After a wait in vain or a failure, pages that list products do not wait for it again: it is asked in the
   * background until it answers, or until that is 10 minutes ago (EA-175).
   */
  private async storeProducts(store: ConnectedStore, reading: Reading, currency: ShopCurrency): Promise<{ products: Product[]; ok: boolean }> {
    const key = listKey(store, currency);
    if (store.mode === 'sell' && this.mode() === 'off') return { products: [], ok: true };
    const cached = this.storeCache.get(key);
    const age = cached ? Date.now() - cached.at : Infinity;
    if (cached && age < 60_000) return { products: cached.products, ok: true };
    if (reading === 'fresh' || reading === 'every') return this.readStore(store, currency);
    const failedAt = this.storeFailed.get(key);
    const resting = failedAt !== undefined && Date.now() - failedAt < STORE_REST_MS;
    if (resting) return { products: cached?.products ?? [], ok: false };
    if (cached && age < STALE_MS) {
      void this.readStore(store, currency);
      return { products: cached.products, ok: failedAt === undefined };
    }
    if (reading === 'browse' && Date.now() - Math.max(failedAt ?? 0, this.storeLate.get(key) ?? 0) < STALE_MS) {
      void this.readStore(store, currency);
      return { products: cached?.products ?? [], ok: false };
    }
    const read = this.readStore(store, currency);
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<{ products: Product[]; ok: boolean }>((resolve) => { timer = setTimeout(() => { this.storeLate.set(key, Date.now()); resolve({ products: cached?.products ?? [], ok: false }); }, reading === 'stale' ? 5 * this.browseWaitMs : this.browseWaitMs); });
    return Promise.race([read, late]).finally(() => clearTimeout(timer));
  }

  /** Reads a store's list now, or joins the read already under way. Never throws. */
  private readStore(store: ConnectedStore, currency: ShopCurrency): Promise<{ products: Product[]; ok: boolean }> {
    const key = listKey(store, currency);
    const under = this.storeReads.get(key);
    if (under) return under;
    const started = Date.now();
    const read = this.fetchStore(store, currency).then((read) => {
      const products = read.map((product) => this.pictures.withSizes(product));
      this.storeCache.set(key, { at: Date.now(), products });
      this.storeFailed.delete(key);
      this.storeLate.delete(key);
      if (Date.now() - started > SLOW_STORE_MS) logEvent({ level: 'warn', event: 'shop_store_slow', store: store.key, durationMs: Date.now() - started });
      return { products, ok: true };
    }).catch((error: unknown) => {
      this.storeFailed.set(key, Date.now());
      logEvent({ level: 'warn', event: 'shop_store_failed', store: store.key, durationMs: Date.now() - started, error: error instanceof Error ? error.name : 'Error' });
      return { products: this.storeCache.get(key)?.products ?? [], ok: false };
    }).finally(() => { this.storeReads.delete(key); });
    this.storeReads.set(key, read);
    return read;
  }

  private async fetchStore(store: ConnectedStore, currency: ShopCurrency): Promise<Product[]> {
    if (store.kind !== 'medusa') return (await listWooStoreProducts(store.wooStoreUrl!, this.fetcher)).map((p) => productFromWooStore(p, store)).filter((p): p is Product => p !== null);
    const medusa = this.medusaFor(store)!;
    // M-157: a store without a dollar region has nothing priced in dollars, which is not a failure.
    const region = currency === 'GHS' ? await medusa.region() : await medusa.regionIn(currency);
    if (!region) return [];
    // M-130: a sell store lists only products its seller company sells (Medusa CM-025: a
    // product sent under another company would split the order into two Sales Orders).
    const seller = store.mode === 'sell' ? store.medusa?.seller : null;
    // M-157: with a sales channel set, the seller is the one the Bridge names for it. In dollars another
    // company sells, which is shown but not sold here yet.
    return (await medusa.listProducts(region.id)).map((p) => productFromMedusa(p, store, currency, store.medusa?.salesChannel, seller))
      .filter((p): p is Product => p !== null && (!seller || currency !== 'GHS' || p.company === seller));
  }

  /** Products from the original WooCommerce store, cached for a minute; v10's samples in simulate mode. */
  private async ownProducts(currency: ShopCurrency = 'GHS'): Promise<{ products: Product[]; source: 'woocommerce' | 'sample' | 'none'; reason: string | null; down?: string[] }> {
    if (currency !== 'GHS') return { products: [], source: 'none', reason: null }; // Priced in cedis only.
    if (this.simulated()) return { products: SAMPLE_PRODUCTS, source: 'sample', reason: null };
    const woo = this.woo();
    if (!woo || this.mode() === 'off') return { products: [], source: 'none', reason: 'More products are coming to the Matlao shop soon.' };
    if (this.cache && Date.now() - this.cache.at < 60_000) return { products: this.cache.products, source: 'woocommerce', reason: null };
    try {
      const listed = await woo.listProducts();
      // M-077: read each variable product's variations. A failed read skips only that product.
      const variable = listed.filter((p) => p.type === 'variable' && p.status === 'publish' && p.purchasable !== false).slice(0, MAX_VARIABLE);
      const variations = new Map<number, WooVariation[]>();
      let next = 0;
      await Promise.all(Array.from({ length: Math.min(VARIATION_CONCURRENCY, variable.length) }, async () => {
        while (next < variable.length) {
          const parent = variable[next++];
          try { variations.set(parent.id, await woo.listVariations(parent.id)); } catch { /* skipped until the next refresh */ }
        }
      }));
      const products = listed.map((p) => productFromWoo(p, 'GHS', variations.get(p.id))).filter((p): p is Product => p !== null);
      this.cache = { at: Date.now(), products };
      return { products, source: 'woocommerce', reason: null };
    } catch {
      return { products: this.cache?.products ?? [], source: this.cache ? 'woocommerce' : 'none', reason: 'The shop could not be reached just now.', down: [''] };
    }
  }

  async catalog(listed?: Listing) {
    const { settings } = await loadShopSettings(this.db);
    const products = listed ?? await this.products('browse');
    return {
      settings: { ...settings, externalProducts: await this.flairoc.listed(settings) },
      products: settings.officialEnabled ? products.products.filter((p) => p.stock > 0).map(forShelf) : [],
      // M-224: kept apart from what can be bought, so only the shelf shows them; the feed, posts and the site map read products.
      soldOut: settings.officialEnabled ? products.products.filter((p) => p.stock <= 0).slice(0, SOLD_OUT_SHOWN).map(forShelf) : [],
      source: products.source, reason: settings.officialEnabled ? products.reason : 'The official shop is closed.',
      // A store did not answer, so an empty list may not mean there is nothing (the site map asks, M-146).
      incomplete: settings.officialEnabled && products.down.length > 0,
      payments: { simulated: this.simulated(), mode: this.mode() },
    };
  }

  /**
   * GET /shop with optional q, category, sort, stock and source (M-075). With none of
   * them the answer is catalog()'s, plus the category list. Price sorting applies to
   * official products only; FLAIROC links keep the admin's order and never carry a price.
   */
  async discover(query: Record<string, unknown> = {}) {
    const options = parseDiscovery(query);
    const listed = await this.products('browse', undefined, await this.currencyOf(query.currency));
    const base = await this.catalog(listed);
    // Searched with their specifications, sent without them (M-161).
    const official = base.settings.officialEnabled ? listed.products.filter((p) => options.stock === 'any' || p.stock > 0) : [];
    const found = discoverProducts(official, base.settings.externalProducts, options);
    // stock=any already has them among its products.
    const gone = discoverProducts(base.settings.officialEnabled && options.stock !== 'any' ? listed.products.filter((p) => p.stock <= 0) : [], [], { ...options, stock: 'any' });
    return { ...base, settings: { ...base.settings, externalProducts: found.external }, products: found.products.map(forShelf), soldOut: gone.products.slice(0, SOLD_OUT_SHOWN).map(forShelf),
      categories: [...new Set([...found.categories, ...gone.categories])], query: options };
  }

  /** GET /shop/products/:id: one official product, in stock or not, and real related products. */
  /** M-229: a small copy of a product photo. A server that has just started learns the photos from the shops' lists first. */
  async picture(id: string, name: string) {
    if (!this.pictures.isKnown(id)) await this.products('browse');
    return this.pictures.picture(id, name);
  }

  async product(idValue: unknown, currencyValue?: unknown): Promise<ProductPage> {
    if (typeof idValue !== 'string' || !PRODUCT_ID.test(idValue)) throw new NotFoundException('This product is not offered.');
    const { settings } = await loadShopSettings(this.db);
    if (!settings.officialEnabled) throw new NotFoundException('The official shop is closed.');
    // A product page without its store can show nothing, so a first read is waited for longer, about 20 seconds.
    const currency = settings.dollarsEnabled ? shopCurrency(currencyValue) : 'GHS';
    const listed = await this.products('stale', idValue, currency);
    // M-077: a variation's id opens its parent's page with that variation chosen.
    const item = listed.products.find((p) => p.id === idValue) ? null : findPurchasable(listed.products, idValue);
    const product = item?.variation ? item.product : listed.products.find((p) => p.id === idValue);
    // M-157: not priced in dollars, so it is shown as it is sold: in cedis. The page says so.
    if (!product && currency !== 'GHS' && !listed.down.includes(medusaStoreKey(idValue) ?? '')) return this.product(idValue);
    if (!product) {
      if (listed.source === 'none') throw new ServiceUnavailableException(listed.reason ?? 'The shop could not be reached just now.');
      const store = medusaStoreKey(idValue) ?? WOO_STORE_PRODUCT_ID.exec(idValue)?.[1] ?? '';
      if (listed.down.includes(store) && !listed.hiddenIds?.includes(idValue)) throw new ServiceUnavailableException('This product’s shop can’t be reached just now. Please try again.');
      throw new NotFoundException('This product is not offered.');
    }
    const related = listed.products.filter((p) => p.id !== product.id && p.stock > 0 && p.categories.some((c) => product.categories.includes(c))).slice(0, 6);
    const { officialEnabled, officialCountries, deliveryCountries, pickupEnabled, pickupDesk, domains, countries, dollarsEnabled } = settings;
    return {
      product: forMembers(product), related: related.map(forShelf), selected: item?.variation?.id ?? null,
      settings: { officialEnabled, officialCountries, deliveryCountries, pickupEnabled, pickupDesk, domains, countries, dollarsEnabled },
      payments: { simulated: this.simulated(), mode: this.mode() },
    };
  }

  // ---------- Bag ----------

  async bag(account: ActingAccount) {
    const rows = await this.db.query<{ product_id: string; quantity: number }>('SELECT product_id,quantity FROM shop_bag_items WHERE account_id=$1 ORDER BY updated_at,product_id', [account.accountId]);
    // Fresh, like the delivery step after it: the two must agree on what can be bought.
    const { products } = await this.products();
    const lines = rows.rows.map((row) => {
      const item = findPurchasable(products, row.product_id);
      return {
        productId: row.product_id, quantity: Number(row.quantity), title: item?.title ?? 'No longer offered', unitPrice: item ? priceFor(item, Number(row.quantity)) : 0, available: Boolean(item && buyableStock(item) >= Number(row.quantity)), ...(item?.product.askFirst ? { askFirst: true as const } : {}), stock: item?.stock ?? 0, pickup: item?.pickup ?? false,
        // M-077: the chosen options of a variation, and the page it belongs to.
        options: item?.options ?? '', pageId: item?.product.id ?? null,
        // M-117/M-124: which checkout it belongs to: one per store.
        seller: sellerOf(item?.product ?? null, row.product_id),
        // M-157: the currency of its price, and the seller by name while the shop names sellers.
        currency: item?.product.currency ?? 'GHS', ...(item?.product.seller ? { soldBy: item.product.seller.name } : {}),
      };
    });
    const orders = await this.db.query<OrderRow>('SELECT * FROM shop_orders WHERE account_id=$1 ORDER BY created_at DESC LIMIT 30', [account.accountId]);
    return { lines, total: round(lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0)), orders: orders.rows.map((row) => this.orderView(row)),
      // M-243: with the bag, so checkout and the orders page need no further read.
      places: await readPlaces(this.db, account) };
  }

  async setQuantity(account: ActingAccount, productId: unknown, value: unknown) {
    if (typeof productId !== 'string' || !PRODUCT_ID.test(productId)) throw new BadRequestException('Choose a product.');
    const body = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    const quantity = body.quantity;
    if (typeof quantity !== 'number' || !Number.isSafeInteger(quantity) || quantity < 0 || quantity > 99) throw new BadRequestException('Quantity must be 0 to 99.');
    if (quantity === 0) {
      await this.db.query('DELETE FROM shop_bag_items WHERE account_id=$1 AND product_id=$2', [account.accountId, productId]);
      return this.bag(account);
    }
    const product = await this.bagItem(productId);
    if (quantity > product.stock) throw new ConflictException(tooMany(product));
    await this.db.query(`INSERT INTO shop_bag_items(account_id,product_id,quantity) VALUES($1,$2,$3)
      ON CONFLICT (account_id,product_id) DO UPDATE SET quantity=excluded.quantity,updated_at=now()`, [account.accountId, productId, quantity]);
    return this.bagAdded(account, productId);
  }

  /**
   * M-144: "Add to bag" adds to what the bag holds now, not to what the page showed when it was opened.
   * One statement, so the row is locked while it counts and two presses at once are both counted. More
   * than the shop has adds nothing.
   */
  async addToBag(account: ActingAccount, productId: unknown, value: unknown) {
    if (typeof productId !== 'string' || !PRODUCT_ID.test(productId)) throw new BadRequestException('Choose a product.');
    const add = (value && typeof value === 'object' ? value as Record<string, unknown> : {}).add;
    if (typeof add !== 'number' || !Number.isSafeInteger(add) || add < 1 || add > 99) throw new BadRequestException('Add 1 to 99.');
    const product = await this.bagItem(productId);
    const most = Math.min(99, product.stock);
    if (add > most) throw new ConflictException(tooMany(product));
    const added = await this.db.query(`INSERT INTO shop_bag_items(account_id,product_id,quantity) VALUES($1,$2,$3)
      ON CONFLICT (account_id,product_id) DO UPDATE SET quantity=shop_bag_items.quantity+excluded.quantity,updated_at=now()
      WHERE shop_bag_items.quantity+excluded.quantity <= $4 RETURNING quantity`, [account.accountId, productId, add, most]);
    if (!added.rows.length) {
      const held = Number((await this.db.query<{ quantity: number }>('SELECT quantity FROM shop_bag_items WHERE account_id=$1 AND product_id=$2', [account.accountId, productId])).rows[0]?.quantity ?? 0);
      throw new ConflictException(`${product.stock > 99 ? 'A bag holds up to 99 of one item' : `Only ${product.stock} left${product.options ? ` in ${product.options}` : ''}`}, and your bag already has ${held}. Nothing was added.`);
    }
    return this.bagAdded(account, productId);
  }

  private async bagAdded(account: ActingAccount, productId: string) {
    await this.events?.record({ kind: 'bag_add', surface: 'shop', product: productId }, { accountId: account.accountId, visitorHash: null });
    return this.bag(account);
  }

  /** Something that can go into a bag today; otherwise says why not. */
  private async bagItem(productId: string) {
    const { settings } = await loadShopSettings(this.db);
    if (!settings.officialEnabled) throw new ConflictException('The official shop is closed.');
    const products = (await this.products()).products;
    const product = findPurchasable(products, productId);
    if (!product) {
      if (products.some((p) => p.id === productId && p.variable)) throw new BadRequestException('Choose the options for this product first.');
      throw new ConflictException('This item is no longer offered.');
    }
    if (product.product.store?.mode === 'redirect') throw new BadRequestException(`Buy this on ${product.product.store.label}.`);
    if (product.product.askFirst) throw new ConflictException(ASK_FIRST(product.title));
    return product;
  }

  // ---------- Checkout ----------

  /**
   * M-151: GET /shop/checkout-options. How the bag's items from one connected store can reach the
   * member, with today's prices, and whether manual MoMo is offered. Medusa prices delivery on a
   * basket, so it is asked with a basket that names nobody and is never paid. The page asks again
   * after every bag change, because delivery becomes free from an amount Medusa decides.
   */
  async checkoutOptions(account: ActingAccount, sellerValue: unknown): Promise<{ options: DeliveryOption[]; momo: boolean; goods: number | null; lines: { productId: string; quantity: number; amount: number }[] | null; pickupOnly?: string[] }> {
    const { settings } = await loadShopSettings(this.db);
    if (!settings.officialEnabled) throw new ConflictException('The official shop is closed.');
    const store = typeof sellerValue === 'string' && !sellerValue.includes(':') ? this.store(sellerValue) : null;
    const medusa = this.medusaFor(store);
    const company = store?.medusa?.seller ?? '';
    if (!store || !medusa || store.mode !== 'sell' || !company || this.mode() === 'off') throw new NotFoundException('This shop has no delivery choices to show.');
    const { products } = await this.products();
    const bag = await this.db.query<{ product_id: string; quantity: number }>('SELECT product_id,quantity FROM shop_bag_items WHERE account_id=$1 ORDER BY product_id', [account.accountId]);
    const rows = bag.rows.filter((row) => sellerOf(findPurchasable(products, row.product_id)?.product ?? null, row.product_id).group === store.key);
    if (!rows.length) throw new ConflictException('Your bag is empty.');
    const items = rows.map((row) => ({ item: findPurchasable(products, row.product_id), quantity: Number(row.quantity) }));
    if (items.some(({ item, quantity }) => !item || quantity > buyableStock(item))) throw new ConflictException('Something in your bag can’t be bought as it is. Lower the number or remove it to continue.');
    const key = `${store.key}|${rows.map((row) => `${row.product_id}*${row.quantity}`).join('|')}`;
    let quote = this.quotes.get(key);
    if (!quote || Date.now() - quote.at > QUOTE_MS) {
      const answer = (async () => {
        const region = await medusa.region();
        const wanted = items.map(({ item, quantity }) => ({ variantId: medusaVariantId(item!.id)!, quantity }));
        const [cart, providers] = await Promise.all([
          medusa.createCart({ regionId: region.id, items: wanted, metadata: { matlao_quote: 'yes', matlao_environment: this.environment() } }),
          medusa.paymentProviders(region.id),
        ]);
        const goods = Number(cart.total);
        const amounts = medusaLineAmounts(cart, wanted, goods);
        return {
          shipping: await medusa.shippingOptions(cart.id), momo: providers.includes(MOMO_PROVIDER), goods: Number.isFinite(goods) && goods > 0 ? round(goods) : null,
          lines: goods > 0 && amounts ? items.map(({ item, quantity }, at) => ({ productId: item!.id, quantity, amount: amounts.get(wanted[at].variantId)! })) : null,
        };
      })();
      quote = { at: Date.now(), answer };
      for (const [old, kept] of this.quotes) if (this.quotes.size >= 200 || Date.now() - kept.at > QUOTE_MS) this.quotes.delete(old);
      this.quotes.set(key, quote);
      answer.catch(() => this.quotes.delete(key));
    }
    let found: Awaited<typeof quote.answer>;
    try { found = await quote.answer; } catch (error) {
      // The list is read again for the bag, which then marks the item; the old one is kept in case the shop does not answer.
      if (notSoldHere(error)) {
        const listed = this.storeCache.get(store.key);
        if (listed) listed.at = 0;
        const names = [...new Set(items.filter(({ item }) => error.message.includes(`"${item!.product.storeTitle ?? item!.title}"`)).map(({ item }) => item!.title))];
        throw new ConflictException(`${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names.length ? names[0] : 'An item in your bag'} ${names.length > 1 ? 'are' : 'is'} no longer sold here. Remove ${names.length > 1 ? 'them' : 'it'} from your bag to continue.`);
      }
      throw new ServiceUnavailableException('The shop did not answer. Please try again in a moment.');
    }
    // M-184: one thing that can only be collected makes the whole order a pickup, because it is one order.
    const pickupOnly = [...new Set(items.filter(({ item }) => item!.product.pickupOnly).map(({ item }) => item!.title))];
    const delivers = settings.deliveryCountries.includes('GH') && settings.deliveryAreas.length > 0 && !pickupOnly.length;
    return {
      options: deliveryOptions(found.shipping, company, { delivery: delivers, station: delivers, pickup: settings.pickupEnabled && items.every(({ item }) => item!.pickup) }, settings.pickupDesk),
      // The simulated checkout moves no money, so it never shows a real MoMo account.
      momo: found.momo && this.mode() !== 'simulate',
      // What Medusa charges for the items, so the page's total is the one the order gets.
      goods: found.goods,
      // M-158: and what it charges for each line, so the lines add up to that.
      lines: found.lines,
      ...(pickupOnly.length ? { pickupOnly } : {}),
    };
  }

  /**
   * Checks the bag against current WooCommerce prices and stock and the admin's market
   * rules, then makes a goods order. Delivery is quoted afterwards and paid separately.
   */
  async checkout(account: ActingAccount, value: unknown) {
    const body = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    const method = body.method === 'pickup' ? 'pickup' : body.method === 'delivery' ? 'delivery' : null;
    if (!method) throw new BadRequestException('Choose delivery or pickup.');
    const market = typeof body.market === 'string' ? body.market : '';
    const country = typeof body.country === 'string' ? body.country : '';
    const area = typeof body.area === 'string' ? body.area.trim().slice(0, 120) : '';
    // M-117: a bag may hold items from several sellers; one checkout covers one of them.
    const { products: catalogue } = await this.products();
    const bagRows = await this.db.query<{ product_id: string }>('SELECT product_id FROM shop_bag_items WHERE account_id=$1', [account.accountId]);
    const sellers = new Map<string, string>();
    for (const row of bagRows.rows) { const seller = sellerOf(findPurchasable(catalogue, row.product_id)?.product ?? null, row.product_id); sellers.set(seller.group, seller.label); }
    const group = typeof body.seller === 'string' && sellers.has(body.seller) ? body.seller : sellers.size === 1 ? [...sellers.keys()][0] : null;
    if (!group && sellers.size > 1) throw new ConflictException(`Your bag has items from ${[...sellers.values()].join(' and ')}. Check out one seller at a time.`);
    const storeKey = group && group !== 'woo' ? group.split(':')[0] : null;
    const medusaShop = storeKey !== null;
    if (body.accept !== true) throw new BadRequestException(method === 'delivery' ? (medusaShop ? 'Confirm the delivery address and price.' : 'Confirm that you understand the separate delivery quote.') : 'Confirm that you will collect at the pickup desk.');
    const { settings } = await loadShopSettings(this.db);
    if (!settings.officialEnabled || !settings.officialCountries.includes(market)) throw new ConflictException('The official shop is unavailable in your shopping country.');
    if (method === 'delivery' && (!settings.deliveryCountries.includes(country) || area.length < 2)) throw new BadRequestException('Choose an eligible delivery country and enter your area.');
    if (method === 'pickup' && !settings.pickupEnabled) throw new ConflictException('Pickup is not offered right now.');
    if (medusaShop) return this.checkoutMedusa(account, body, group!, method, country, area, settings, catalogue);
    const simulated = this.simulated();
    const woo = this.woo();
    if (!simulated && (this.mode() === 'off' || !woo)) throw new ServiceUnavailableException('Payments are not switched on for this server yet.');
    const { products } = await this.products();
    await this.events?.record({ kind: 'checkout_start', surface: 'shop', product: null }, { accountId: account.accountId, visitorHash: null });
    const prepared = await this.db.transaction(async (client) => {
      const acc = await client.query<{ managed: boolean; display_name: string }>('SELECT managed,coalesce(billing_name,display_name) AS display_name FROM accounts WHERE id=$1', [account.accountId]);
      if (acc.rows[0]?.managed) throw new ForbiddenException('Curated accounts do not buy from the shop.');
      const locked = await client.query<{ product_id: string; quantity: number }>('SELECT product_id,quantity FROM shop_bag_items WHERE account_id=$1 ORDER BY updated_at,product_id FOR UPDATE', [account.accountId]);
      // M-117: only the original store's items; another seller's items stay in the bag.
      const rows = { rows: locked.rows.filter((row) => sellerOf(findPurchasable(products, row.product_id)?.product ?? null, row.product_id).group === 'woo') };
      if (!rows.rows.length) throw new ConflictException('Your bag is empty.');
      const lines: Line[] = rows.rows.map((row) => {
        const product = findPurchasable(products, row.product_id);
        if (!product) throw new ConflictException('An item is no longer offered. Remove it from the bag to continue.');
        const name = product.options ? `${product.title} (${product.options})` : product.title;
        if (Number(row.quantity) > product.stock) throw new ConflictException(`Stock changed for ${name}. Update your bag.`);
        if (method === 'pickup' && !product.pickup) throw new ConflictException(`Pickup is unavailable for ${name}.`);
        return { productId: product.id, title: product.title, quantity: Number(row.quantity), unitPrice: priceFor(product, Number(row.quantity)), ...(product.options ? { options: product.options } : {}), source: 'woo' };
      });
      if (typeof body.bagSnapshot === 'string' && body.bagSnapshot !== JSON.stringify(lines.map((l) => [l.productId, l.quantity, l.unitPrice]))) {
        throw new ConflictException('Your bag changed. Review it before checking out.');
      }
      await enforceWriteLimit(client, account, 'checkout');
      const id = randomUUID();
      const goods = round(lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0));
      const stage: Stage = simulated ? (method === 'pickup' ? 'pickup' : 'awaiting-quote') : 'awaiting-payment';
      await client.query(`INSERT INTO shop_orders(id,account_id,stage,method,country,area,lines,goods_total,currency,simulated,goods_paid_at)
        VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8,'GHS',$9,$10)`,
        [id, account.accountId, stage, method, method === 'pickup' ? 'GH' : country, method === 'pickup' ? settings.pickupDesk : area, JSON.stringify(lines), goods, simulated, simulated ? new Date().toISOString() : null]);
      await client.query('DELETE FROM shop_bag_items WHERE account_id=$1 AND product_id = ANY($2::text[])', [account.accountId, rows.rows.map((row) => row.product_id)]);
      await audit(client, account.identityId, account.accountId, 'shop.order_created', { order: id, goods, method, simulated });
      const email = await client.query<{ email: string | null }>('SELECT email FROM identities WHERE id=$1', [account.identityId]);
      return { id, lines, name: acc.rows[0]?.display_name ?? '', email: email.rows[0]?.email ?? null, goods };
    });
    if (simulated) return this.order(account, prepared.id);
    let order: WooOrder;
    try {
      order = await woo!.createGoodsOrder({
        shopOrderId: prepared.id, accountId: account.accountId, environment: this.environment(), email: prepared.email, name: prepared.name,
        lines: prepared.lines.map((line) => ({ ...wooLineIds(line.productId), quantity: line.quantity })),
        note: method === 'pickup' ? `Pickup: ${settings.pickupDesk}` : `Delivery to ${area}, ${country}. Delivery is quoted separately.`,
        dispatchHold: method === 'delivery',
      });
    } catch {
      // No payment page was handed out, so nothing can be paid: cancel and put the items back in the bag.
      const cancelled = await this.db.query("UPDATE shop_orders SET stage='cancelled',note='The payment service could not create the order.',version=version+1,updated_at=now() WHERE id=$1 AND stage='awaiting-payment' AND goods_paid_at IS NULL RETURNING id", [prepared.id]);
      if (cancelled.rows.length) await restoreBagItems(this.db, account.accountId, prepared.lines);
      throw new ServiceUnavailableException(SHOP_UNAVAILABLE);
    }
    // WooCommerce prices the order; a different total is shown before payment, never hidden.
    await this.db.query('UPDATE shop_orders SET goods_woo_order_id=$2,goods_payment_url=$3,goods_total=$4,updated_at=now() WHERE id=$1',
      [prepared.id, order.id, woo!.paymentUrl(order), Number(order.total) || prepared.goods]);
    // M-087: tell shop staff in WooCommerce admin, before any payment, that this order waits for delivery.
    if (method === 'delivery') await woo!.addOrderNote(order.id, 'Matlao delivery order: do not ship until Matlao marks the separate delivery payment as paid. The status will return to Processing with a "Ready to dispatch" note.').catch(() => undefined);
    return this.order(account, prepared.id);
  }

  /**
   * M-117: checkout with a connected Medusa store. M-124: every item of the store in the
   * bag goes in one cart, one payment and one Medusa order, sold by the store's seller
   * company (Consolidated Businesses, ERPNext ADR-0011); there is no per-company split.
   * Medusa prices the goods and the delivery before payment; the member
   * pays both together on Paystack's page, and the order is placed in Medusa (which
   * reserves the stock) only once Paystack confirms. In simulate mode on staging the
   * manual provider stands in for Paystack and the order is placed at once.
   */
  private async checkoutMedusa(account: ActingAccount, body: Record<string, unknown>, group: string, method: 'pickup' | 'delivery', country: string, area: string, settings: ShopSettings, products: Product[]) {
    const store = group.includes(':') ? null : this.store(group);
    const medusa = this.medusaFor(store);
    const company = store?.medusa?.seller ?? '';
    if (!store || !medusa || store.mode !== 'sell' || !company) throw new ConflictException('An item is no longer offered. Remove it from the bag to continue.');
    const simulated = this.mode() === 'simulate';
    if (this.mode() === 'off') throw new ServiceUnavailableException('Payments are not switched on for this server yet.');
    if (method === 'delivery' && country !== 'GH') throw new BadRequestException(`${store.label} delivers in Ghana only.`);
    // M-151: the choice the member made, and the price they saw. A page from before it sends only the method.
    const chosen = typeof body.deliveryOption === 'string' ? body.deliveryOption : null;
    if (chosen !== null && (!DELIVERY_OPTION.test(chosen) || (chosen === 'pickup') !== (method === 'pickup'))) throw new BadRequestException('Choose how you want to receive your order.');
    const choice = chosen ?? method;
    const momo = body.payment === 'momo';
    if (momo && simulated) throw new ConflictException('MoMo on your phone is not offered while payments are simulated.');
    // M-143: deliver only to a listed area, with a number to call and an address to find. M-151:
    // the bus station choice is for everywhere else, so it takes any town.
    if (method === 'delivery' && !settings.deliveryAreas.length) throw new BadRequestException('Delivery is not offered right now. Choose pickup.');
    const station = deliveryKind(choice) === 'station';
    const contact = method !== 'delivery' ? null : station ? parseStationContact(body, area) : parseDeliveryContact(body, area, settings.deliveryAreas);
    const phone = contact ? contact.phone : parsePickupPhone(body.phone);
    // M-178: a pickup's number is already a WhatsApp number, so only the others ask for a second one.
    const whatsapp = contact ? parseWhatsapp(body.whatsapp) : null;
    const toKeep = body.saveWhatsapp === true ? whatsapp ?? (contact ? null : parseWhatsapp(phone)) : null;
    const place = contact ? contact.area : settings.pickupDesk;
    await this.events?.record({ kind: 'checkout_start', surface: 'shop', product: null }, { accountId: account.accountId, visitorHash: null });
    const prepared = await this.db.transaction(async (client) => {
      const acc = await client.query<{ managed: boolean; display_name: string }>('SELECT managed,coalesce(billing_name,display_name) AS display_name FROM accounts WHERE id=$1', [account.accountId]);
      if (acc.rows[0]?.managed) throw new ForbiddenException('Curated accounts do not buy from the shop.');
      const email = (await client.query<{ email: string | null }>('SELECT email FROM identities WHERE id=$1', [account.identityId])).rows[0]?.email ?? null;
      if (!email) throw new BadRequestException('Add an email address to your account first: the payment page sends your receipt there.');
      if (contact && body.savedPlace !== undefined) await assertSavedPlace(client, account, body.savedPlace, station ? 'station' : 'address', contact);
      const locked = await client.query<{ product_id: string; quantity: number }>('SELECT product_id,quantity FROM shop_bag_items WHERE account_id=$1 ORDER BY updated_at,product_id FOR UPDATE', [account.accountId]);
      const rows = locked.rows.filter((row) => sellerOf(findPurchasable(products, row.product_id)?.product ?? null, row.product_id).group === group);
      if (!rows.length) throw new ConflictException('Your bag is empty.');
      const lines: Line[] = rows.map((row) => {
        const item = findPurchasable(products, row.product_id);
        if (!item) throw new ConflictException('An item is no longer offered. Remove it from the bag to continue.');
        const name = item.options ? `${item.title} (${item.options})` : item.title;
        if (Number(row.quantity) > item.stock) throw new ConflictException(`Stock changed for ${name}. Update your bag.`);
        if (item.product.askFirst) throw new ConflictException(ASK_FIRST(name));
        if (method === 'delivery' && item.product.pickupOnly) throw new ConflictException(`${name} can only be collected. Choose pickup, or remove it from your bag.`);
        if (method === 'pickup' && !item.pickup) throw new ConflictException(`Pickup is unavailable for ${name}.`);
        const owner = item.product.owner;
        return { productId: item.id, title: item.title, quantity: Number(row.quantity), unitPrice: priceFor(item, Number(row.quantity)), ...(item.options ? { options: item.options } : {}),
          source: store.key, ...(item.product.seller ? { soldBy: item.product.seller.name } : {}), ...(owner ? { owner: owner.code, ownerName: owner.name } : {}) };
      });
      if (typeof body.bagSnapshot === 'string' && body.bagSnapshot !== JSON.stringify(lines.map((l) => [l.productId, l.quantity, l.unitPrice]))) {
        throw new ConflictException('Your bag changed. Review it before checking out.');
      }
      // M-151: a MoMo order holds its goods before any money arrives, so one at a time.
      if (momo && (await client.query("SELECT 1 FROM shop_orders WHERE account_id=$1 AND stage='awaiting-payment' AND payment_method='momo' AND momo_submitted_at IS NULL LIMIT 1", [account.accountId])).rows.length) {
        throw new ConflictException('You already have an order waiting for your MoMo payment. Pay it from your orders, or let its time run out, then try again.');
      }
      await enforceWriteLimit(client, account, 'checkout');
      const id = randomUUID();
      const goods = round(lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0));
      await client.query(`INSERT INTO shop_orders(id,account_id,stage,method,country,area,lines,goods_total,currency,simulated,backend,store,company,contact_phone,delivery_address,delivery_option,payment_method,contact_whatsapp)
        VALUES($1,$2,'awaiting-payment',$3,$4,$5,$6::jsonb,$7,'GHS',$8,'medusa',$9,$10,$11,$12,$13,$14,$15)`,
        [id, account.accountId, method, method === 'pickup' ? 'GH' : country, place, JSON.stringify(lines), goods, simulated, store.key, company, phone, contact?.address ?? null, choice, momo ? 'momo' : 'paystack', whatsapp]);
      // Only when the member asked for it, and never over a number they saved before.
      if (toKeep) await client.query('UPDATE accounts SET whatsapp_number=$2 WHERE id=$1 AND whatsapp_number IS NULL', [account.accountId, toKeep]);
      await client.query('DELETE FROM shop_bag_items WHERE account_id=$1 AND product_id = ANY($2::text[])', [account.accountId, rows.map((row) => row.product_id)]);
      await audit(client, account.identityId, account.accountId, 'shop.order_created', { order: id, goods, method, option: choice, payment: momo ? 'momo' : 'paystack', simulated, store: store.key, company });
      if (!simulated) await planOrderEmail(client, id, account.identityId);
      return { id, lines, email, name: acc.rows[0]?.display_name ?? account.displayName };
    });
    // Until Paystack's page is handed to the member nothing can be paid, so any failure before
    // then cancels the order and puts the items back in the bag (EA: bag lost on a Medusa error).
    // Items the member added again meanwhile keep the quantity they chose.
    const restoreBag = () => restoreBagItems(this.db, account.accountId, prepared.lines);
    const cancelBeforePayment = async (note: string) => {
      const cancelled = await this.db.query("UPDATE shop_orders SET stage='cancelled',note=$2,goods_payment_url=NULL,version=version+1,updated_at=now() WHERE id=$1 AND stage='awaiting-payment' AND goods_paid_at IS NULL RETURNING id", [prepared.id, note]);
      if (cancelled.rows.length) {
        await restoreBag();
        await audit(this.db, account.identityId, account.accountId, 'shop.order_cancelled_before_payment', { order: prepared.id, note, bagRestored: true });
      }
    };
    const fail = async (note: string, message: string) => {
      await cancelBeforePayment(note);
      throw new ServiceUnavailableException(message);
    };
    /** Something changed since the member looked: say what, so they can choose again. */
    const chooseAgain = async (note: string, message: string) => {
      this.quotes.clear();
      await cancelBeforePayment(note);
      throw new ConflictException(message);
    };
    /** M-151, CETECH_Medusa CM-045: Medusa's own reason, then what that means for the bag. */
    const momoRefused = (reason: string) => chooseAgain('Medusa refused manual MoMo.', `${reason} Nothing was charged and your items are back in your bag.`);
    let cartId: string | null = null;
    try {
      const region = await medusa.region();
      const cart = await medusa.createCart({
        regionId: region.id, email: prepared.email,
        // M-124 addendum: each line names its owner and source, so ERPNext can tell the businesses apart.
        items: prepared.lines.map((line) => ({ variantId: medusaVariantId(line.productId)!, quantity: line.quantity,
          metadata: { seller: company, matlao_source: line.source ?? store.key, ...(line.owner ? { owner: line.owner, owner_name: line.ownerName ?? line.owner } : {}) } })),
        address: { firstName: prepared.name.slice(0, 80) || 'Matlao member', address: contact ? (station ? `Bus station: ${contact.address}` : contact.address) : place, city: place, ...(phone ? { phone } : {}) },
        metadata: { matlao_order: prepared.id, matlao_environment: this.environment(), company },
      });
      cartId = cart.id;
      await this.db.query('UPDATE shop_orders SET medusa_cart_id=$2,updated_at=now() WHERE id=$1', [prepared.id, cart.id]);
      if (momo && !(await medusa.paymentProviders(region.id)).includes(MOMO_PROVIDER)) return await chooseAgain('Medusa does not offer manual MoMo.', 'MoMo on your phone is not offered right now. Nothing was charged and your items are back in your bag: pay with Paystack instead.');
      const offered = await medusa.shippingOptions(cart.id);
      // The flat price is never sold beside the named choices that replace it, nor to a page opened before them.
      const replaced = method === 'delivery' && hasNamedDelivery(offered, company);
      const option = choice === 'delivery' && replaced ? undefined : offered.find((o) => o.code === `${company}-${choice}`);
      if (!option) {
        if (chosen || replaced) return await chooseAgain(`${store.label} no longer offers ${choice} for ${company}.`, 'The delivery choices changed. Nothing was charged and your items are back in your bag: reload the page and choose again.');
        return await fail(`${store.label} offers no ${method} for ${company}.`, method === 'pickup' ? 'Pickup is not offered for these items. Nothing was charged and your items are back in your bag: choose delivery and check out again.' : 'Delivery is not offered for these items. Nothing was charged and your items are back in your bag: choose pickup and check out again.');
      }
      const priced = await medusa.addShippingMethod(cart.id, option.id);
      const total = Number(priced.total);
      const shipping = Number(priced.shipping_total ?? option.amount);
      if (!Number.isFinite(total) || !Number.isFinite(shipping) || total <= 0) return await fail('Medusa did not price the basket.', SHOP_UNAVAILABLE);
      if (typeof body.deliveryPrice === 'number' && Math.round(body.deliveryPrice * 100) !== Math.round(shipping * 100)) {
        return await chooseAgain('The delivery price changed.', `Delivery now costs GHS ${shipping.toFixed(2)}. Nothing was charged and your items are back in your bag: check the new price, then continue.`);
      }
      // The button named an exact total, so a different one is shown again before anything is placed.
      if (typeof body.total === 'number' && Math.round(body.total * 100) !== Math.round(total * 100)) {
        // Read again now, but kept as the last good list in case the shop does not answer.
        const listed = this.storeCache.get(store.key);
        if (listed) listed.at = 0;
        return await chooseAgain('The price of the items changed.', `The total is now GHS ${total.toFixed(2)}. Nothing was charged and your items are back in your bag: check the new prices, then continue.`);
      }
      // The shop's hour may have passed while the page was open: what changed is said before anything is paid.
      const delivery = deliveryOptions(offered, company, { delivery: true, station: true, pickup: true }, settings.pickupDesk).find((o) => o.code === choice);
      if (!delivery && deliveryKind(choice) === 'same-day') {
        return await chooseAgain('Same-day can no longer arrive today.', 'Same-day delivery can no longer arrive today. Nothing was charged and your items are back in your bag: choose another delivery to continue.');
      }
      if (typeof body.deliveryDay === 'string' && delivery?.day && delivery.day !== body.deliveryDay) {
        return await chooseAgain('The delivery day changed.', `This delivery now ${delivery.arrives.replace(/^A/, 'a').replace(/\.$/, '')}. Nothing was charged and your items are back in your bag: check the delivery, then continue.`);
      }
      const { url } = await medusa.startPayment(cart.id, momo ? MOMO_PROVIDER : simulated ? 'pp_system_default' : store.medusa!.paymentProvider, prepared.email);
      if (!simulated && !momo && !url) return await fail('Paystack did not open a payment page.', 'The payment page did not open. Nothing was charged and your items are still in your bag. Please try again in a few minutes.');
      // Medusa's prices win and are shown before payment, never hidden.
      const amounts = medusaLineAmounts(priced, prepared.lines.map((line) => ({ variantId: medusaVariantId(line.productId)!, quantity: line.quantity })), total - shipping);
      const lines = amounts ? prepared.lines.map((line) => { const amount = amounts.get(medusaVariantId(line.productId)!)!; return { ...line, unitPrice: round(amount / line.quantity), amount }; }) : prepared.lines;
      await this.db.query('UPDATE shop_orders SET goods_total=$2,delivery_quote=$3,goods_payment_url=$4,delivery_option_name=$5,lines=$6::jsonb,delivery_terms=$7::jsonb,updated_at=now() WHERE id=$1',
        [prepared.id, round(total - shipping), round(shipping), momo ? null : url, delivery?.title ?? null, JSON.stringify(lines),
          // Kept only when a day was named, so that the order can say the same day later.
          delivery?.day ? JSON.stringify(option.terms) : null]);
      if (momo) {
        // M-151: the order is placed at once, so its goods are held; its payment is only promised,
        // never paid, until staff confirm it in Medusa.
        const { order, momoRefusal: reason } = await medusa.complete(cart.id);
        if (reason) return await momoRefused(reason);
        if (!order) return await chooseAgain('Medusa did not place the MoMo order.', 'The order could not be placed. Something may have just sold out. Nothing was charged and your items are back in your bag: check it, then try again.');
        this.rememberEmail(order.id, prepared.email);
        await this.db.query("UPDATE shop_orders SET medusa_order_id=$2,medusa_display_id=$3,momo_expires_at=now()+interval '15 minutes',updated_at=now() WHERE id=$1", [prepared.id, order.id, displayId(order)]);
        await this.completeMedusa(prepared.id).catch(() => null);
      }
    } catch (error) {
      if (error instanceof ServiceUnavailableException || error instanceof ConflictException) throw error;
      const reason = momo && !notSoldHere(error) ? momoRefusal(error) : null;
      if (reason) return await momoRefused(reason);
      // M-187: Medusa works out a promotion once more when the payment starts, and stops when the total changed.
      if (error instanceof MedusaError && error.status === 400 && /offer in this basket has changed or ended/i.test(error.message)) {
        const listed = this.storeCache.get(store.key);
        if (listed) listed.at = 0;
        return await chooseAgain('An offer changed or ended.', 'An offer in your bag has just changed or ended. Nothing was charged and your items are back in your bag: check the new total, then continue.');
      }
      // M-130: Medusa refuses a product taken out of the Matlao channel (CM-026, "Not sold in
      // this shop"). Nothing was charged: put the items back in the bag, forget the store's
      // cached list so the product drops out now, and say which step to take.
      if (notSoldHere(error)) {
        this.storeCache.delete(store.key);
        await cancelBeforePayment('An item is no longer sold in this shop (Medusa).');
        throw new ConflictException('An item in your bag is no longer sold here. Nothing was charged. Your items are back in your bag: remove the one marked no longer offered, then check out again.');
      }
      if (error instanceof MedusaError && error.status === 400 && goodsGone(error.message, error.code)) {
        const listed = this.storeCache.get(store.key);
        if (listed) listed.at = 0;
        return await chooseAgain('Something in the bag is sold out.', 'Something in your bag has just sold out, or there are fewer left than you chose. Nothing was charged and your items are back in your bag: check it, then try again.');
      }
      // CETECH_Medusa CM-052: Medusa looks at the basket once more when the payment starts.
      const refused = paymentRefusal(error);
      if (refused) {
        const listed = this.storeCache.get(store.key);
        if (listed) listed.at = 0;
        const back = 'Nothing was charged and your items are back in your bag';
        if (refused.code === 'total_changed') return await chooseAgain('The price of an item changed.', `The price of an item in your bag has just changed. ${back}: check the new total, then continue.`);
        if (refused.code === 'no_delivery') return await chooseAgain('Medusa no longer offers the chosen delivery.', `The delivery choices changed. ${back}: reload the page and choose again.`);
        if (refused.message) return await chooseAgain('Medusa refused the basket.', `${refused.message} ${back}.`);
      }
      await fail(`The commerce service could not create the order${cartId ? ` (cart ${cartId})` : ''}.`, SHOP_UNAVAILABLE);
    }
    if (simulated) await this.completeMedusa(prepared.id);
    return this.order(account, prepared.id);
  }

  /**
   * M-117: asks Medusa to place the order for a cart waiting for payment. Medusa asks
   * Paystack first, so an order exists only once the payment is verified. The total must
   * equal what the member was shown, in cedis; anything else goes to staff review.
   * M-143: an order Matlao had already closed is checked too. If its payment arrived late,
   * it goes to staff, who continue it or refund it in Medusa; the member is told.
   * told.unpaid is set only when Medusa plainly said that no payment was made (M-224).
   */
  async completeMedusa(id: string, settle = false, told: { unpaid?: boolean } = {}): Promise<'paid' | 'waiting' | 'needs_review' | 'not_found' | 'unavailable'> {
    const found = await this.db.query<OrderRow>("SELECT * FROM shop_orders WHERE id=$1 AND backend='medusa'", [id]);
    const row = found.rows[0];
    if (!row || !row.medusa_cart_id) return 'not_found';
    if (row.payment_method === 'momo') return row.stage === 'cancelled' ? this.lateMomo(row) : (await this.syncMomo(row, null, settle)).outcome;
    const late = row.stage === 'cancelled' && !row.medusa_order_id;
    if (row.stage !== 'awaiting-payment' && !late) return row.goods_paid_at ? 'paid' : 'waiting';
    // Marked first, so one closed order Medusa cannot answer for never blocks the ones behind it.
    if (late) await this.db.query('UPDATE shop_orders SET backend_checked_at=now() WHERE id=$1', [row.id]);
    const medusa = this.medusaFor(this.store(row.store));
    if (!medusa) return late ? 'not_found' : 'unavailable';
    let result: Awaited<ReturnType<MedusaClient['complete']>>;
    try {
      result = await medusa.complete(row.medusa_cart_id);
      // Medusa holds the goods for a moment while it checks someone else's payment, so "sold out" counts only when it says so twice.
      if (!late && !row.payment_refusal && result.refused && goodsGone(result.error, result.code)) {
        await new Promise((resolve) => setTimeout(resolve, this.soldOutPauseMs));
        result = await medusa.complete(row.medusa_cart_id);
      }
    } catch { return 'unavailable'; }
    if (!result.order) {
      // Sold out after the member paid, for example: Medusa stops before it asks Paystack, so staff look.
      const declined = Boolean(result.refused && /payment sessions are required/i.test(result.error ?? ''));
      // "No payment session" means that nobody was asked about a payment, so it does not settle a doubt staff already have.
      if (late && !result.busy && !(declined && row.payment_refusal)) await this.db.query('UPDATE shop_orders SET payment_refusal=$2 WHERE id=$1', [row.id, result.refused && !declined ? (result.error ?? 'No reason given.').slice(0, 300) : null]);
      else if (!late) await this.notPlacedYet(row, result);
      told.unpaid = !late && !result.busy && !result.unclear && (!result.refused || declined);
      return 'waiting';
    }
    if (late) return this.latePayment(row, result.order.id, displayId(result.order));
    const expected = Math.round((Number(row.goods_total) + Number(row.delivery_quote ?? 0)) * 100);
    if ((result.order.currency_code ?? 'ghs').toLowerCase() !== 'ghs' || Math.round(Number(result.order.total) * 100) !== expected) {
      await this.db.query('UPDATE shop_orders SET medusa_order_id=$2,medusa_display_id=$3,updated_at=now() WHERE id=$1', [row.id, result.order.id, displayId(result.order)]);
      return this.review(row.id, `Medusa order ${result.order.display_id ?? result.order.id} totals ${result.order.currency_code} ${result.order.total}, not the GHS ${(expected / 100).toFixed(2)} shown.`) as Promise<'needs_review'>;
    }
    // Staff were asked to look for this payment and may have refunded it, so a person decides (M-187).
    if (row.payment_refusal) return this.latePayment(row, result.order.id, displayId(result.order), REFUSED_THEN_PAID_NOTE);
    await this.markPaid(row, result.order.id, displayId(result.order));
    return 'paid';
  }

  /** An order whose full payment is verified: on to packing, the member told, the commission charged. Once only. */
  private async markPaid(row: OrderRow, orderId: string, orderNumber: number | null) {
    const to: Stage = row.method === 'pickup' ? 'pickup' : 'ready-to-dispatch';
    const paid = await this.db.transaction(async (client) => {
      const done = await client.query<{ id: string; medusa_display_id: number | null }>(`UPDATE shop_orders SET stage=$2,medusa_order_id=$3,medusa_display_id=coalesce($4,medusa_display_id),goods_paid_at=now()${to === 'ready-to-dispatch' ? ',delivery_paid_at=now()' : ''}${row.payment_method === 'momo' ? ',momo_captured_at=now()' : ''},version=version+1,updated_at=now()
        WHERE id=$1 AND stage='awaiting-payment' RETURNING id,medusa_display_id`, [row.id, to, orderId, orderNumber]);
      if (!done.rows[0]) return false;
      await audit(client, null, row.account_id, 'shop.order_stage', { order: row.id, from: row.stage, to, source: 'medusa', medusaOrder: orderId });
      await orderEmailDue(client, row.id);
      await notify(client, row.account_id, `shop:paid:${row.id}`, `Payment received for order ${orderRef(done.rows[0])}`, to === 'pickup' ? `Your order is paid. The shop is preparing it for pickup at ${row.area}.` : 'Your order and its delivery are paid. The shop will dispatch it.');
      return true;
    });
    if (!paid) return;
    // M-117 addendum: Matlao's commission on the goods, charged to the store's owner.
    if (row.store) await this.storeBilling.saleCommission(row.store, row.id, Math.round(Number(row.goods_total) * 100)).catch(() => null);
  }

  // ---------- Manual MoMo (M-151) ----------

  /** Medusa answers for a MoMo order only with the email it was placed with, kept here only in memory. */
  private rememberEmail(orderId: string, email: string) {
    if (this.momoEmails.size >= 500) this.momoEmails.clear();
    this.momoEmails.set(orderId, email);
  }
  /** Asks with the remembered email. If Medusa knows the order under another one, reads it from the order and asks once more. */
  private async withMomoEmail<T>(medusa: MedusaClient, orderId: string, ask: (email: string) => Promise<T>): Promise<T> {
    const known = this.momoEmails.get(orderId);
    if (known) {
      try { return await ask(known); } catch (error) {
        if (!(error instanceof MedusaError) || error.status !== 404) throw error;
        this.momoEmails.delete(orderId);
      }
    }
    const email = (await medusa.order(orderId)).email;
    if (!email) throw new MedusaError('The order names no email.', 502);
    this.rememberEmail(orderId, email);
    return ask(email);
  }

  /**
   * Reads one MoMo order back from Medusa and brings Matlao's order in line. Medusa reports an
   * order placed this way as "authorized" before any money arrives, so it counts as paid only
   * when the full amount has been captured, which staff do when they confirm it. Staff may also
   * take the payment or cancel on the order itself, which leaves MoMo's own record waiting, so
   * the order is read every time and no order is closed without reading it. settle is the
   * worker's: only it sends a confirmation without money to staff, and only when the money is
   * still missing minutes later, because both can be asked in the moment between the two.
   */
  private async syncMomo(row: OrderRow, answered: MedusaMomo | null = null, settle = false): Promise<{ outcome: 'paid' | 'waiting' | 'needs_review' | 'unavailable'; momo: MomoView | null }> {
    const open = row.stage === 'awaiting-payment';
    const settled = row.goods_paid_at ? 'paid' as const : 'waiting' as const;
    const medusa = this.medusaFor(this.store(row.store));
    if (!medusa) return { outcome: 'unavailable', momo: null };
    if (!row.medusa_order_id) {
      // Checkout stopped half way (a restart): no account was shown, so nothing can have been paid.
      if (open && Date.now() - new Date(row.created_at).getTime() > 5 * 60_000) await this.closeUnpaid(row, 'The order could not be placed. Your items are back in your bag.', null, true);
      return { outcome: settled, momo: null };
    }
    let read: MedusaMomo;
    let state: ReturnType<typeof medusaOrderState> | null = null;
    try {
      const orderId = row.medusa_order_id;
      read = answered ?? await this.withMomoEmail(medusa, orderId, (email) => medusa.momo(orderId, email));
      if (open) {
        const order = medusa.order(orderId).then(medusaOrderState);
        // A proof that was just taken is recorded below even when this second read fails.
        state = await (read.status === 'awaiting_payment' || read.status === 'submitted' ? order.catch(() => null) : order);
      }
    } catch (error) {
      // On an order a day old, "no such payment" that lasts will not mend itself: staff look, and the member can order again.
      if (open && settle && error instanceof MedusaError && error.status === 404 && Date.now() - new Date(row.created_at).getTime() > 24 * 3_600_000 && this.doubted(row.id, 'unknown')) {
        this.momoDoubts.delete(row.id);
        return { outcome: await this.review(row.id, 'Medusa has no MoMo payment for this order. Check it there before anything is sent.', 'awaiting-payment') as 'needs_review', momo: null };
      }
      if (open) await this.db.query('UPDATE shop_orders SET updated_at=now() WHERE id=$1', [row.id]);
      return { outcome: 'unavailable', momo: null };
    }
    const momo = momoView(read);
    if (!open) return { outcome: settled, momo };
    const captured = state?.capturedMinor ?? 0;
    // M-224: the shopper changed their mind before sending proof, so the items go back in the bag. They did it themselves: no notice.
    if (read.status === 'rejected' && read.cancelled_by === 'shopper' && !captured) {
      await this.closeUnpaid(row, read.message, null, true);
      return { outcome: 'waiting', momo };
    }
    if ((read.status === 'expired' || (read.status === 'rejected' && read.cancelled_by === 'time')) && !captured) {
      await this.closeUnpaid(row, read.message, { key: `shop:momo-expired:${row.id}`, title: `MoMo order ${orderRef(row)} closed`, body: 'The time to pay ran out, so the order was cancelled. Your items are back in your bag. If you already sent money, contact us with the transaction ID.' }, true);
      return { outcome: 'waiting', momo };
    }
    if (!captured && (read.status === 'rejected' || state?.cancelled)) {
      const reason = read.reason ? ` Reason: ${read.reason}` : '';
      const note = read.status === 'rejected' ? `${read.message}${reason}` : 'The shop cancelled this order before the payment was confirmed. If money left your wallet, contact us with the transaction ID.';
      await this.closeUnpaid(row, note.slice(0, 600), { key: `shop:momo-rejected:${row.id}`, title: `Order ${orderRef(row)} was cancelled`, body: note.slice(0, 600) }, false);
      return { outcome: 'waiting', momo };
    }
    const unfunded = read.status === 'confirmed' && !captured && settle && this.doubted(row.id, 'unfunded');
    if (settle && (read.status !== 'confirmed' || captured)) this.momoDoubts.delete(row.id);
    if (state && (captured > 0 || unfunded)) {
      this.momoDoubts.delete(row.id);
      const expected = Math.round((Number(row.goods_total) + Number(row.delivery_quote ?? 0)) * 100);
      if (!state.cancelled && !state.refundedMinor && state.capturedMinor === expected) {
        await this.markPaid(row, row.medusa_order_id, null);
        return { outcome: 'paid', momo };
      }
      const outcome = await this.review(row.id, `Medusa shows GHS ${(state.capturedMinor / 100).toFixed(2)} taken for this MoMo order, not the GHS ${(expected / 100).toFixed(2)} due.`, 'awaiting-payment') as 'needs_review';
      return { outcome, momo };
    }
    await this.db.query('UPDATE shop_orders SET momo_expires_at=$2,momo_submitted_at=CASE WHEN $3 THEN coalesce(momo_submitted_at,now()) ELSE momo_submitted_at END,updated_at=now() WHERE id=$1',
      [row.id, read.expires_at, read.status === 'submitted']);
    return { outcome: 'waiting', momo };
  }

  /** True once the worker has kept seeing the same doubtful answer for some minutes. A restart starts the wait again. */
  private doubted(id: string, of: 'unknown' | 'unfunded'): boolean {
    const seen = this.momoDoubts.get(id);
    if (seen?.of === of) return Date.now() - seen.at >= DOUBT_MS;
    this.momoDoubts.set(id, { of, at: Date.now() });
    return false;
  }

  /** Worker step: money staff took in Medusa for a MoMo order Matlao had already closed goes to staff, never lost. */
  private async lateMomo(row: OrderRow): Promise<'waiting' | 'needs_review' | 'unavailable'> {
    await this.db.query('UPDATE shop_orders SET backend_checked_at=now() WHERE id=$1', [row.id]);
    const medusa = this.medusaFor(this.store(row.store));
    if (!medusa || !row.medusa_order_id) return 'waiting';
    let state: ReturnType<typeof medusaOrderState>;
    try { state = medusaOrderState(await medusa.order(row.medusa_order_id)); } catch { return 'unavailable'; }
    return state.capturedMinor > state.refundedMinor ? this.latePayment(row, row.medusa_order_id, null) : 'waiting';
  }

  /**
   * An order that ended unpaid, by MoMo or by card (M-224). Its items go back in the bag only when no
   * payment was claimed or doubted. One step: whoever comes first closes it, so nothing comes back
   * twice, and an order that was paid meanwhile is left alone. The payment page's address stays on the
   * row, because recheckClosed looks for a late payment by it.
   */
  private async closeUnpaid(row: OrderRow, note: string, notice: Notice | null, bag: boolean, by: { identity: string | null; source: string } = { identity: null, source: 'medusa-momo' }): Promise<boolean> {
    return this.db.transaction(async (client) => {
      const closed = await client.query(`UPDATE shop_orders SET stage='cancelled',note=$2,version=version+1,updated_at=now()
        WHERE id=$1 AND stage='awaiting-payment' AND goods_paid_at IS NULL AND ((payment_refusal IS NULL) = $3 OR payment_method='momo') RETURNING id`, [row.id, note, !row.payment_refusal]);
      if (!closed.rows.length) return false;
      if (bag) await restoreBagItems(client, row.account_id, (typeof row.lines === 'string' ? JSON.parse(row.lines) : row.lines) as Line[]);
      await audit(client, by.identity, row.account_id, 'shop.order_stage', { order: row.id, from: row.stage, to: 'cancelled', source: by.source, bagRestored: bag });
      if (notice) await notify(client, row.account_id, notice.key, notice.title, notice.body);
      return true;
    });
  }

  /**
   * M-224: the member cancels an order they have not paid. The payment provider is asked first, and the
   * order closes only when it plainly says that nothing was paid. Paid meanwhile: the order goes on and
   * its card says so. Money that still arrives later is found by recheckClosed and goes to staff.
   * A second press finds the order closed and changes nothing.
   */
  private async cancelUnpaid(account: ActingAccount, id: string) {
    const read = async () => (await this.db.query<OrderRow>('SELECT * FROM shop_orders WHERE id=$1 AND account_id=$2', [id, account.accountId])).rows[0];
    const row = await read();
    if (!row) throw new NotFoundException('Order not found.');
    if (row.backend !== 'medusa') throw new BadRequestException('Choose an order step.');
    if (row.stage !== 'awaiting-payment') return this.orderView(row);
    if (row.payment_method === 'momo') {
      if (row.momo_submitted_at) throw new ConflictException('You already sent proof of your payment, so the shop has to check it first.');
      return (await this.momoStep(account, row, (medusa, orderId, email) => medusa.cancelMomo(orderId, email))).order;
    }
    if (!row.goods_payment_url && Date.now() - new Date(row.created_at).getTime() < PREPARING_MS) throw new ConflictException('This order is still being prepared. Try again in a few minutes.');
    const told: { unpaid?: boolean } = {};
    // Without a payment page nothing can have been paid.
    const outcome = row.goods_payment_url ? await this.completeMedusa(id, false, told) : (told.unpaid = true, 'waiting');
    const now = (await read())!;
    if (now.stage !== 'awaiting-payment') return this.orderView(now);
    if (now.payment_refusal) throw new ConflictException('We’re checking whether you already paid for this order, so it can’t be cancelled yet. Please don’t pay for it now.');
    if (outcome !== 'waiting' || !told.unpaid) throw new ServiceUnavailableException('We couldn’t check whether this order was paid, so nothing was changed. Please try again in a moment.');
    await this.closeUnpaid(now, CANCELLED_NOTE, null, true, { identity: account.identityId, source: 'member' });
    return this.orderView((await read())!);
  }

  private async momoOrder(account: ActingAccount, idValue: unknown): Promise<OrderRow> {
    const row = (await this.db.query<OrderRow>('SELECT * FROM shop_orders WHERE id=$1 AND account_id=$2', [uuid(idValue), account.accountId])).rows[0];
    if (!row || row.payment_method !== 'momo') throw new NotFoundException('MoMo order not found.');
    return row;
  }
  private async momoAnswer(account: ActingAccount, row: OrderRow, answered?: MedusaMomo) {
    const { momo } = await this.syncMomo(row, answered ?? null);
    const order = await this.order(account, row.id);
    // The order decides. Once it is paid, closed or with staff, MoMo's own record may still say
    // "send your payment": nobody may be shown an account to pay for it.
    // An ending counts only when it is the one the order closed with, not one MoMo reached later.
    const agrees = order.stage === 'awaiting-payment'
      || (momo?.status === 'confirmed' && ['ready-to-dispatch', 'dispatched', 'pickup', 'collected'].includes(order.stage))
      || ((momo?.status === 'expired' || momo?.status === 'rejected') && order.stage === 'cancelled' && Boolean(order.note?.startsWith(momo.message)));
    return { order, momo: agrees ? momo : null };
  }

  /** GET /shop/orders/:id/momo. momo is null when Medusa does not answer; the order still says where it stands. */
  async momo(account: ActingAccount, id: unknown) { return this.momoAnswer(account, await this.momoOrder(account, id)); }

  async extendMomo(account: ActingAccount, id: unknown) {
    return this.momoStep(account, await this.momoOrder(account, id), (medusa, orderId, email) => medusa.extendMomo(orderId, email));
  }

  /** The transaction ID and the screenshot go straight to Medusa. Matlao keeps only that they were sent. */
  async sendMomoProof(account: ActingAccount, id: unknown, body: unknown) {
    const row = await this.momoOrder(account, id);
    const proof = parseMomoProof(body);
    return this.momoStep(account, row, (medusa, orderId, email) => medusa.sendMomoProof(orderId, email, proof));
  }

  private async momoStep(account: ActingAccount, row: OrderRow, step: (medusa: MedusaClient, orderId: string, email: string) => Promise<MedusaMomo>) {
    const medusa = this.medusaFor(this.store(row.store));
    if (row.stage !== 'awaiting-payment' || !row.medusa_order_id) throw new ConflictException('This order is no longer waiting for a payment.');
    if (!medusa) throw new ServiceUnavailableException('This store is not connected.');
    let answer: MedusaMomo;
    const orderId = row.medusa_order_id;
    try { answer = await this.withMomoEmail(medusa, orderId, (email) => step(medusa, orderId, email)); } catch (error) {
      // Medusa's own words say what to put right: a used transaction ID, or time that ran out.
      if (error instanceof MedusaError && error.status === 400) throw new BadRequestException(error.message);
      if (error instanceof MedusaError && error.status === 409) throw new ConflictException(error.message);
      throw new ServiceUnavailableException('The shop did not answer. Please try again in a moment.');
    }
    return this.momoAnswer(account, row, answer);
  }

  /** M-143: money that arrived after Matlao closed the order. Never dropped, never dispatched by itself. */
  private async latePayment(row: OrderRow, orderId: string, orderNumber: number | null, note = LATE_PAYMENT_NOTE): Promise<'needs_review'> {
    await this.db.transaction(async (client) => {
      const moved = await client.query(`UPDATE shop_orders SET stage='needs-review',medusa_order_id=$2,medusa_display_id=coalesce($3,medusa_display_id),note=$4,payment_refusal=NULL,version=version+1,updated_at=now()
        WHERE id=$1 AND stage=$5 AND (medusa_order_id IS NULL OR medusa_order_id=$2) RETURNING id`, [row.id, orderId, orderNumber, note, row.stage]);
      if (!moved.rows.length) return;
      await audit(client, null, row.account_id, 'shop.order_stage', { order: row.id, from: row.stage, to: 'needs-review', source: 'medusa-late-payment', medusaOrder: orderId });
      await notify(client, row.account_id, `shop:late:${row.id}`, `We received your payment for order ${orderRef({ id: row.id, medusa_display_id: orderNumber ?? row.medusa_display_id })}`, note);
    });
    return 'needs_review';
  }

  /**
   * M-143: worker step. A Mobile Money or card payment can be confirmed after Matlao closed the
   * order. For 14 days a closed order that had a payment page is asked about again: hourly at
   * first, then less and less often.
   */
  async recheckClosed(limit = 20) {
    if (!this.sellsThroughMedusa()) return 0;
    const closed = await this.db.query<{ id: string }>(
      `SELECT id FROM shop_orders WHERE backend='medusa' AND stage='cancelled' AND medusa_cart_id IS NOT NULL
         AND ((medusa_order_id IS NULL AND goods_payment_url IS NOT NULL) OR (payment_method='momo' AND medusa_order_id IS NOT NULL))
         AND created_at > now() - interval '${LATE_PAYMENT_DAYS} days'
         AND (backend_checked_at IS NULL OR backend_checked_at < now() - greatest(interval '1 hour', (now() - created_at) / 12))
       ORDER BY backend_checked_at NULLS FIRST LIMIT $1`, [limit]);
    let found = 0; let failures = 0;
    for (const row of closed.rows) {
      const outcome = await this.completeMedusa(row.id).catch(() => 'unavailable');
      // Three failures in a row mean the shop is down: stop, so the worker's other jobs are not held up.
      if (outcome === 'unavailable') { if (++failures >= 3) break; } else failures = 0;
      if (outcome === 'needs_review') found++;
    }
    return found;
  }

  /**
   * M-143: worker step. Reads placed orders back from Medusa, where the shop packs, ships,
   * cancels and refunds. Open orders every ten minutes, finished ones twice a day for 60 days
   * (a return can be refunded weeks later).
   */
  async readBackMedusa(limit = 40) {
    if (!this.sellsThroughMedusa()) return 0;
    const due = await this.db.query<OrderRow>(
      `SELECT * FROM shop_orders WHERE backend='medusa' AND medusa_cart_id IS NOT NULL AND medusa_order_id IS NOT NULL AND (
           (stage IN ('ready-to-dispatch','pickup','needs-review','refund-pending') AND (backend_checked_at IS NULL OR backend_checked_at < now() - interval '10 minutes'))
           OR (stage IN ('dispatched','collected') AND created_at > now() - interval '60 days' AND (backend_checked_at IS NULL OR backend_checked_at < now() - interval '12 hours')))
       ORDER BY backend_checked_at NULLS FIRST LIMIT $1`, [limit]);
    let changed = 0; let failures = 0;
    for (const row of due.rows) {
      const outcome = await this.applyMedusaOrder(row).catch(() => 'unavailable' as const);
      if (outcome === 'unavailable') { if (++failures >= 3) break; } else failures = 0;
      if (outcome === 'changed') changed++;
    }
    return changed;
  }

  /**
   * M-187: Medusa stops before it asks Paystack when, for example, the last piece sold while the member was paying.
   * Nobody can tell yet whether money arrived, so the member is asked not to pay (again) and staff look at once.
   * Medusa keeps being asked: if it can place the order after all, a person decides.
   */
  private async notPlacedYet(row: OrderRow, result: { error: string | null; code?: string; refused?: boolean; busy?: boolean }) {
    // Only a refusal about the goods says so. Others, such as Medusa's answer after a declined card or a
    // wrong key, say nothing about the goods: the member can still pay, and what is known stays.
    const gone = Boolean(result.refused && row.goods_payment_url && goodsGone(result.error, result.code));
    if (!gone && (result.refused || result.busy)) { await this.db.query('UPDATE shop_orders SET updated_at=now() WHERE id=$1', [row.id]); return; }
    const kept = await this.db.query("UPDATE shop_orders SET payment_refusal=$2,updated_at=now() WHERE id=$1 AND stage='awaiting-payment' RETURNING id", [row.id, gone ? result.error!.slice(0, 300) : null]);
    if (gone && !row.payment_refusal && kept.rows.length) await notify(this.db, row.account_id, `shop:refused:${row.id}`, `Please don’t pay for order ${orderRef(row)} now`, 'The shop couldn’t place it: something in it may have just sold out. If you already paid, don’t pay again. The shop will send your order or refund you in full.');
  }

  /** Brings one placed order in line with Medusa: refunds and cancellation first, then packing and dispatch. */
  private async applyMedusaOrder(row: OrderRow): Promise<'changed' | 'same' | 'unavailable'> {
    const medusa = this.medusaFor(this.store(row.store));
    // Marked first, so an order Medusa cannot answer for never blocks the ones behind it.
    await this.db.query('UPDATE shop_orders SET backend_checked_at=now() WHERE id=$1', [row.id]);
    if (!medusa) return 'same';
    let state: ReturnType<typeof medusaOrderState>;
    try { state = medusaOrderState(await medusa.order(row.medusa_order_id!)); } catch (error) {
      return error instanceof MedusaError && error.status < 500 ? 'same' : 'unavailable';
    }
    const goodsMinor = Math.round(Number(row.goods_total) * 100);
    const totalMinor = goodsMinor + Math.round(Number(row.delivery_quote ?? 0) * 100);
    // A MoMo order can be placed without any money, so only what was captured can come back.
    const takenMinor = row.payment_method === 'momo' ? state.capturedMinor : state.capturedMinor || totalMinor;
    const cedis = (minor: number) => `GHS ${(minor / 100).toFixed(2)}`;
    // On staging the stand-in payment provider takes no money, so a cancelled order has nothing left to refund.
    const refunded = state.refunded || (state.cancelled && row.simulated);
    if (refunded || state.refundedMinor > 0) {
      const amount = state.refundedMinor || takenMinor;
      const known = Math.round(Number(row.refunded_total ?? 0) * 100);
      if (refunded || amount > known) {
        // The commission goes back first: if this fails the order is read again and nothing is lost.
        if (row.store) await this.storeBilling.returnSaleCommission(row.store, row.id, goodsMinor, refunded ? Math.max(goodsMinor, amount) : amount);
        // Cancelled with only part of the money back: stop dispatch in the same step.
        const to: Stage = refunded ? 'refunded' : state.cancelled ? 'refund-pending' : row.stage;
        const settling = to === 'refunded' || to === 'refund-pending';
        const due = refunded ? amount : takenMinor - amount;
        // The refund replaces the stage, so what arrived is written down: its buyer may still review it (M-146).
        // A refund that keeps the stage leaves arrival to the next read, which moves the order on too.
        const arrived = settling && !row.delivered_at && (row.stage === 'collected' || state.fulfilment === 'delivered');
        const moved = await this.moveFromMedusa(row, to, `,refunded_total=$4${settling ? ',refund_amount=$5,note=NULL' : ''}${arrived ? ',delivered_at=now()' : ''}`, [round(amount / 100), ...(settling ? [round(due / 100)] : [])], {
          key: `shop:refunded:${row.id}:${amount}`, title: refunded ? `Order ${orderRef(row)} refunded` : state.cancelled ? `Order ${orderRef(row)} cancelled` : `Part of order ${orderRef(row)} was refunded`,
          body: `${state.cancelled && !refunded ? `The shop cancelled your order. ${cedis(due)} is still to come. ` : ''}${cedis(amount)} was refunded to how you paid. Your bank or Mobile Money provider may take a few days to show it.`,
        }, round((amount - known) / 100));
        return moved ? 'changed' : 'same';
      }
    }
    if (state.cancelled) {
      if (row.stage === 'refund-pending') return 'same';
      if (takenMinor === 0) {
        const note = 'The shop cancelled this order. No payment was confirmed for it. If money left your wallet, contact us with the transaction ID.';
        return await this.moveFromMedusa(row, 'cancelled', ',note=$4', [note], { key: `shop:cancelled:${row.id}`, title: `Order ${orderRef(row)} was cancelled`, body: note }) ? 'changed' : 'same';
      }
      const amount = takenMinor - state.refundedMinor;
      return await this.moveFromMedusa(row, 'refund-pending', ',refund_amount=$4,note=NULL', [round(amount / 100)], {
        key: `shop:cancelled:${row.id}`, title: `Order ${orderRef(row)} cancelled`, body: `The shop cancelled your order. ${cedis(amount)} is being refunded to how you paid.`,
      }) ? 'changed' : 'same';
    }
    if (row.method === 'pickup' && row.stage === 'pickup') {
      if (state.fulfilment === 'delivered') return await this.moveFromMedusa(row, 'collected', ',delivered_at=coalesce(delivered_at,now())', [], null) ? 'changed' : 'same';
      if (state.fulfilment !== 'none' && !row.ready_at) return await this.moveFromMedusa(row, 'pickup', ',ready_at=now(),collect_by=$4::date', [state.collectBy], readyNotice(row, state.collectBy)) ? 'changed' : 'same';
      // The shop moved the last day; the order shows it without a second notice.
      if (state.collectBy && row.ready_at && state.collectBy !== day(row.collect_by)) return await this.moveFromMedusa(row, 'pickup', ',collect_by=$4::date', [state.collectBy], null) ? 'changed' : 'same';
    }
    if (row.method === 'delivery' && (row.stage === 'ready-to-dispatch' || row.stage === 'dispatched')) {
      const arrived = state.fulfilment === 'delivered' && !row.delivered_at;
      if (arrived) return await this.moveFromMedusa(row, 'dispatched', ',delivered_at=now()', [], null) ? 'changed' : 'same';
      if (row.stage === 'ready-to-dispatch' && state.fulfilment === 'shipped') return await this.moveFromMedusa(row, 'dispatched', '', [], dispatchedNotice(row)) ? 'changed' : 'same';
    }
    return 'same';
  }

  /** M-117: worker step for connected Medusa stores. Reads back carts waiting for payment; closes them after a day. Medusa itself closes a MoMo order (M-151). */
  async pollMedusa(limit = 20) {
    if (!this.sellsThroughMedusa()) return 0;
    const waiting = await this.db.query<{ id: string; old: boolean; older: boolean }>(
      `SELECT id, (created_at < now() - interval '24 hours' AND payment_method IS DISTINCT FROM 'momo') AS old, created_at < now() - interval '48 hours' AS older FROM shop_orders WHERE backend='medusa' AND stage='awaiting-payment' AND medusa_cart_id IS NOT NULL
         AND updated_at < now() - interval '1 minute' ORDER BY updated_at LIMIT $1`, [limit]);
    let paid = 0;
    for (const row of waiting.rows) {
      const told: { unpaid?: boolean } = {};
      const outcome = await this.completeMedusa(row.id, true, told).catch(() => 'unavailable');
      if (outcome === 'paid') paid++;
      else if (outcome === 'waiting' && row.old) await this.closeAfterADay(row.id, told.unpaid === true, row.older);
    }
    return paid;
  }

  /**
   * M-224: a card order nobody paid for a day. Its items go back in the bag, unless the member may have
   * paid (M-187). When Medusa's answer does not say, it is asked for a second day before the order closes.
   */
  private async closeAfterADay(id: string, saidUnpaid: boolean, older: boolean) {
    const row = (await this.db.query<OrderRow>("SELECT * FROM shop_orders WHERE id=$1 AND stage='awaiting-payment'", [id])).rows[0];
    if (!row) return;
    const source = { identity: null, source: 'medusa-unpaid' };
    if (row.payment_refusal) {
      const note = 'The shop couldn’t place this order: something in it may have sold out. If you paid, the shop will refund you in full.';
      await this.closeUnpaid(row, note, { key: `shop:closed:${row.id}`, title: `Order ${orderRef(row)} closed`, body: note }, false, source);
      return;
    }
    // Without a payment page nothing can have been paid, and nothing is looked for afterwards.
    const unpaid = saidUnpaid || !row.goods_payment_url;
    if (!unpaid && !older) return;
    await this.closeUnpaid(row, unpaid ? UNPAID_NOTE : 'No payment was confirmed.', { key: `shop:closed:${row.id}`, title: `Order ${orderRef(row)} closed`, body: `${unpaid ? 'No payment arrived within a day, so the order closed. Its items are back in your bag.' : 'We could not confirm a payment, so the order closed.'}${row.goods_payment_url ? ' If you did pay, please don’t pay again: we’re still checking.' : ''}` }, unpaid, source);
  }

  /**
   * M-117: GET /api/out/store/:id. The stored page of a product from a store connected in
   * redirect mode; anything else is null, so no other address can be named.
   */
  async outbound(idValue: unknown): Promise<{ url: string; storeKey: string; productId: string; priceMinor: number | null } | null> {
    if (typeof idValue !== 'string' || !PRODUCT_ID.test(idValue)) return null;
    const { settings } = await loadShopSettings(this.db);
    if (!settings.officialEnabled) return null;
    const product = (await this.products('stale', idValue)).products.find((p) => p.id === idValue);
    if (product?.store?.mode !== 'redirect' || !product.outUrl) return null;
    return { url: product.outUrl, storeKey: product.store.key, productId: product.id, priceMinor: Number.isFinite(product.price) ? Math.round(product.price * 100) : null };
  }

  async order(account: ActingAccount, id: string) {
    const found = await this.db.query<OrderRow>('SELECT * FROM shop_orders WHERE id=$1 AND account_id=$2', [id, account.accountId]);
    if (!found.rows[0]) throw new NotFoundException('Order not found.');
    return this.orderView(found.rows[0]);
  }

  private orderView(row: OrderRow) {
    return {
      id: row.id, stage: row.stage, method: row.method, country: row.country, area: row.area,
      lines: (typeof row.lines === 'string' ? JSON.parse(row.lines) : row.lines) as Line[],
      goods: Number(row.goods_total), currency: row.currency, simulated: row.simulated,
      goodsPaymentUrl: row.stage === 'awaiting-payment' ? row.goods_payment_url : null, goodsPaidAt: iso(row.goods_paid_at),
      quote: row.delivery_quote === null ? null : Number(row.delivery_quote), deliveryPaymentUrl: row.stage === 'delivery-due' ? row.delivery_payment_url : null,
      quoteExpiresAt: row.quote_expires_at ? iso(row.quote_expires_at) : null,
      deliveryPaidAt: iso(row.delivery_paid_at),
      // M-143: where the courier goes and whom they call, and what the shop has confirmed since.
      phone: row.contact_phone ?? null, whatsapp: row.contact_whatsapp ?? null, address: row.delivery_address ?? null, readyAt: iso(row.ready_at ?? null), collectBy: day(row.collect_by), deliveredAt: iso(row.delivered_at ?? null), refunded: Number(row.refunded_total ?? 0),
      // A closed order, or one Medusa refuses to place (M-187), that may still turn out to be paid; Matlao keeps asking until this is false.
      checkingPayment: row.backend === 'medusa' && (row.stage === 'cancelled' || (row.stage === 'awaiting-payment' && Boolean(row.payment_refusal))) && !row.medusa_order_id && Boolean(row.goods_payment_url) && Date.now() - new Date(row.created_at).getTime() < LATE_PAYMENT_DAYS * 86400_000,
      // M-224: a MoMo order says so itself, on its own payment page, once the shop can do it.
      canCancel: row.backend === 'medusa' && row.stage === 'awaiting-payment' && row.payment_method !== 'momo' && !row.payment_refusal && (Boolean(row.goods_payment_url) || Date.now() - new Date(row.created_at).getTime() > PREPARING_MS),
      closedBecause: row.stage !== 'cancelled' ? null : row.note === CANCELLED_NOTE ? 'you' as const : row.note === UNPAID_NOTE ? 'unpaid' as const : null,
      refund: row.refund_amount === null ? null : Number(row.refund_amount), note: row.note,
      wooOrderId: row.goods_woo_order_id === null ? null : Number(row.goods_woo_order_id), createdAt: iso(row.created_at), version: Number(row.version),
      // M-117: a connected Medusa store prices delivery before payment; both are paid together.
      backend: row.backend ?? 'woocommerce', store: row.store ?? null, company: row.company ?? null,
      // M-124: the order number the member quotes: Medusa's display_id once the order is placed.
      orderNumber: row.medusa_display_id ? String(row.medusa_display_id) : null,
      // M-151: the delivery choice by name, and how a MoMo payment stands. Empty on older orders.
      deliveryOption: row.delivery_option_name ? { code: row.delivery_option ?? row.method, name: row.delivery_option_name } : null, due: dueDay(row),
      payment: row.payment_method ?? null, momoExpiresAt: iso(row.momo_expires_at ?? null), momoSubmittedAt: iso(row.momo_submitted_at ?? null),
      amountDue: row.backend === 'medusa' ? round(Number(row.goods_total) + Number(row.delivery_quote ?? 0)) : Number(row.goods_total),
    };
  }

  /**
   * Member and staff steps, following v10's delivery rules: a quote, then accept and pay
   * it, or decline and get a full refund of the goods. Simulated orders let the member
   * play the shop's part too, as the prototype does.
   */
  async act(account: ActingAccount, idValue: unknown, value: unknown, staff = false) {
    const id = uuid(idValue);
    const body = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    const action = typeof body.action === 'string' ? body.action : '';
    if (staff) await requireDuty(this.db, account.identityId, 'shop.orders');
    if (action === 'cancel' && !staff) return this.cancelUnpaid(account, id);
    if (action === 'resume') return this.resume(account, id, staff);
    const { settings } = await loadShopSettings(this.db);
    // M-087: switching to pickup checks each item still allows pickup (the no-pickup tag).
    const catalogue = action === 'switch-pickup' ? (await this.products()).products : [];
    let deliveryOrder: { amount: number; goodsOrderId: number; email: string | null; name: string } | null = null;
    let cancelDelivery: number | null = null;
    const result = await this.db.transaction(async (client) => {
      const found = await client.query<OrderRow>(`SELECT * FROM shop_orders WHERE id=$1 ${staff ? '' : 'AND account_id=$2'} FOR UPDATE`, staff ? [id] : [id, account.accountId]);
      const row = found.rows[0];
      if (!row) throw new NotFoundException('Order not found.');
      const shopPart = staff || row.simulated;
      const set = async (stage: Stage, extra = '', params: unknown[] = []) => {
        await client.query(`UPDATE shop_orders SET stage=$2${extra},version=version+1,updated_at=now() WHERE id=$1`, [row.id, stage, ...params]);
        await audit(client, account.identityId, row.account_id, 'shop.order_stage', { order: row.id, from: row.stage, to: stage, action, staff, simulated: row.simulated });
      };
      const goods = Number(row.goods_total);
      // M-117: a connected Medusa store's order has no quote steps; delivery was priced and paid at checkout.
      if (row.backend === 'medusa' && !['dispatch', 'ready', 'collected', 'check-payment'].includes(action)) throw new ConflictException('This order was priced and paid in one step; ask the shop for help with it.');
      switch (action) {
        case 'check-payment': {
          if (row.backend !== 'medusa') throw new BadRequestException('Choose an order step.');
          if (row.stage !== 'awaiting-payment') throw new ConflictException('The order has already moved to another stage.');
          break;
        }
        case 'issue-quote': {
          if (!shopPart) throw new ForbiddenException('Staff issue delivery quotes.');
          // M-087: an expired quote can be replaced by a new one.
          if (row.stage !== 'awaiting-quote' && row.stage !== 'quote-expired') throw new ConflictException('The order has already moved to another stage.');
          const amount = staff ? money(body.amount) : /osu/i.test(row.area) ? 18 : 30;
          const hours = settings.quoteValidityHours;
          await set('quote-ready', `,delivery_quote=$3,quote_expires_at=now() + ($4::int * interval '1 hour')`, [amount, hours]);
          await notify(client, row.account_id, `shop:quote:${row.id}:${row.version}`, 'Delivery quote ready', `Delivery to ${row.area} costs GHS ${amount}. Accept and pay it within ${hours} hours, or decline to cancel and get a full refund.`);
          break;
        }
        case 'request-quote': {
          // M-087: after a quote expires the member may ask for a new one.
          if (row.stage !== 'quote-expired') throw new ConflictException('The order has already moved to another stage.');
          await set('awaiting-quote', ',delivery_quote=NULL,quote_expires_at=NULL');
          break;
        }
        case 'accept-quote': {
          if (row.stage !== 'quote-ready') throw new ConflictException('The order has already moved to another stage.');
          if (row.quote_expires_at && new Date(row.quote_expires_at).getTime() <= Date.now()) throw new ConflictException('This delivery quote has expired. Ask for a new quote, switch to pickup, or cancel for a full refund.');
          if (!row.simulated) {
            const email = await client.query<{ email: string | null }>('SELECT i.email FROM identities i WHERE i.id=$1', [account.identityId]);
            const payer = await client.query<{ name: string }>('SELECT coalesce(billing_name,display_name) AS name FROM accounts WHERE id=$1', [row.account_id]);
            deliveryOrder = { amount: Number(row.delivery_quote), goodsOrderId: Number(row.goods_woo_order_id), email: email.rows[0]?.email ?? null, name: payer.rows[0]?.name ?? account.displayName };
          }
          await set('delivery-due');
          break;
        }
        case 'pay-delivery': {
          if (!row.simulated) throw new BadRequestException('Pay the delivery on the checkout page.');
          if (row.stage !== 'delivery-due') throw new ConflictException('The order has already moved to another stage.');
          await set('ready-to-dispatch', ',delivery_paid_at=now()');
          break;
        }
        case 'decline-quote': {
          if (!['quote-ready', 'delivery-due', 'quote-expired'].includes(row.stage)) throw new ConflictException('The order has already moved to another stage.');
          const paid = goods + (row.delivery_paid_at ? Number(row.delivery_quote ?? 0) : 0);
          if (row.delivery_woo_order_id && !row.delivery_paid_at) cancelDelivery = Number(row.delivery_woo_order_id);
          await set('refund-pending', ',refund_amount=$3', [paid]);
          break;
        }
        case 'switch-pickup': {
          if (!['awaiting-quote', 'quote-ready', 'delivery-due', 'quote-expired'].includes(row.stage) || !settings.pickupEnabled) throw new ConflictException('Pickup is unavailable at this stage.');
          const lines = (typeof row.lines === 'string' ? JSON.parse(row.lines) : row.lines) as Line[];
          const noPickup = lines.find((line) => findPurchasable(catalogue, line.productId)?.pickup === false);
          if (noPickup) throw new ConflictException(`Pickup is unavailable for ${noPickup.title}.`);
          if (row.delivery_woo_order_id && !row.delivery_paid_at) cancelDelivery = Number(row.delivery_woo_order_id);
          await set('pickup', ",method='pickup',area=$3,country='GH',delivery_quote=NULL,quote_expires_at=NULL", [settings.pickupDesk]);
          break;
        }
        case 'confirm-refund': {
          if (!shopPart || (!row.simulated && !staff)) throw new ForbiddenException('Staff confirm refunds.');
          if (staff && !row.simulated) await requireDuty(client, account.identityId, 'shop.mark-refunded');
          if (row.stage !== 'refund-pending') throw new ConflictException('The order has already moved to another stage.');
          await set('refunded');
          break;
        }
        case 'dispatch': {
          if (!staff) throw new ForbiddenException('Staff dispatch orders.');
          if (row.stage !== 'ready-to-dispatch') throw new ConflictException('Dispatch waits for both payments.');
          await set('dispatched');
          const told = dispatchedNotice(row);
          await notify(client, row.account_id, told.key, told.title, told.body);
          break;
        }
        case 'ready': {
          // M-143: paid is not ready. The member is asked to come only once the goods are set aside.
          if (!staff) throw new ForbiddenException('Staff say when an order is ready.');
          if (row.stage !== 'pickup') throw new ConflictException('Only paid pickup orders can be made ready.');
          if (row.ready_at) throw new ConflictException('This order is already marked ready to collect.');
          await set('pickup', ',ready_at=now()');
          const told = readyNotice(row);
          await notify(client, row.account_id, told.key, told.title, told.body);
          break;
        }
        case 'collected': {
          if (!staff) throw new ForbiddenException('Staff record collection.');
          if (row.stage !== 'pickup') throw new ConflictException('Only paid pickup orders can be collected.');
          await set('collected', ',delivered_at=coalesce(delivered_at,now())');
          break;
        }
        default: throw new BadRequestException('Choose an order step.');
      }
      return row.id;
    });
    if (action === 'check-payment') {
      await this.completeMedusa(result);
      const fresh = await this.db.query<OrderRow>('SELECT * FROM shop_orders WHERE id=$1', [result]);
      return this.orderView(fresh.rows[0]);
    }
    // An unpaid delivery order is closed when the member declines or switches to pickup.
    if (cancelDelivery !== null) await this.woo()?.cancelOrder(cancelDelivery).catch(() => undefined);
    if (deliveryOrder) {
      const d = deliveryOrder as { amount: number; goodsOrderId: number; email: string | null; name: string };
      const woo = this.woo();
      try {
        if (!woo) throw new Error('not connected');
        const order = await woo.createDeliveryOrder({ shopOrderId: result, goodsOrderId: d.goodsOrderId, amount: d.amount, currency: 'GHS', environment: this.environment(), email: d.email, name: d.name });
        // M-087: if the member declined or switched to pickup while this order was being made, close it at once.
        const stored = await this.db.query("UPDATE shop_orders SET delivery_woo_order_id=$2,delivery_payment_url=$3,updated_at=now() WHERE id=$1 AND stage='delivery-due' RETURNING id", [result, order.id, woo.paymentUrl(order)]);
        if (!stored.rows.length) await woo.cancelOrder(order.id).catch(() => undefined);
      } catch {
        await this.db.query("UPDATE shop_orders SET stage='quote-ready',updated_at=now() WHERE id=$1", [result]);
        throw new ServiceUnavailableException('The shop did not answer. Nothing was charged; try accepting the quote again shortly.');
      }
    }
    await this.syncWooHold(result).catch(() => false);
    const fresh = await this.db.query<OrderRow>('SELECT * FROM shop_orders WHERE id=$1', [result]);
    return this.orderView(fresh.rows[0]);
  }

  /**
   * M-143: staff continue a paid order that was held for review (a late payment or a different
   * total). Medusa is read first: only an order that is still paid, not cancelled and not
   * refunded goes on, at the amount Medusa took. Otherwise staff refund it in Medusa.
   */
  private async resume(account: ActingAccount, id: string, staff: boolean) {
    if (!staff) throw new ForbiddenException('Staff continue an order after checking it.');
    const row = (await this.db.query<OrderRow>('SELECT * FROM shop_orders WHERE id=$1', [id])).rows[0];
    if (!row) throw new NotFoundException('Order not found.');
    if (row.backend !== 'medusa' || !row.medusa_order_id) throw new ConflictException('Resolve this order in WooCommerce.');
    if (row.stage !== 'needs-review') throw new ConflictException('The order has already moved to another stage.');
    if (row.method === 'delivery' && !row.area) throw new ConflictException('The delivery address was removed with the account. Refund this order in Medusa.');
    const medusa = this.medusaFor(this.store(row.store));
    if (!medusa) throw new ServiceUnavailableException('This store is not connected.');
    let order: Awaited<ReturnType<MedusaClient['order']>>;
    try { order = await medusa.order(row.medusa_order_id); } catch { throw new ServiceUnavailableException('Medusa did not answer. Nothing was changed; try again shortly.'); }
    const state = medusaOrderState(order);
    if (state.cancelled || state.refunded || state.refundedMinor > 0) {
      await this.applyMedusaOrder(row);
      throw new ConflictException('Medusa shows this order as cancelled or refunded, so it cannot continue.');
    }
    // A MoMo order is "authorized" before any money arrives, so only captured money counts (M-151).
    const taken = row.payment_method === 'momo' ? state.capturedMinor > 0 && state.capturedMinor >= Math.round(Number(order.total) * 100) : state.paid;
    if (!taken) throw new ConflictException('Medusa does not show this order as paid, so it cannot continue.');
    const goods = round(Number(order.total) - Number(row.delivery_quote ?? 0));
    if ((order.currency_code ?? '').toLowerCase() !== 'ghs' || !Number.isFinite(goods) || goods <= 0) throw new ConflictException('The amount in Medusa cannot be used here. Refund this order in Medusa.');
    const to: Stage = row.method === 'pickup' ? 'pickup' : 'ready-to-dispatch';
    // Staff continue it long after the member paid, and when that was is not known here: no day is counted from now.
    await this.db.transaction(async (client) => {
      const moved = await client.query(`UPDATE shop_orders SET stage=$2,goods_total=$3,goods_paid_at=now()${to === 'ready-to-dispatch' ? ',delivery_paid_at=now()' : ''}${row.payment_method === 'momo' ? ',momo_captured_at=now()' : ''},note=NULL,delivery_terms=NULL,version=version+1,updated_at=now()
        WHERE id=$1 AND stage='needs-review' AND version=$4 RETURNING id`, [row.id, to, goods, row.version]);
      if (!moved.rows.length) throw new ConflictException('The order has already moved to another stage.');
      await audit(client, account.identityId, row.account_id, 'shop.order_stage', { order: row.id, from: row.stage, to, action: 'resume', staff: true, goods, shown: Number(row.goods_total) });
      await orderEmailDue(client, row.id);
      await notify(client, row.account_id, `shop:resumed:${row.id}`, `Order ${orderRef(row)} is going ahead`, to === 'pickup' ? `The shop is preparing it for pickup at ${row.area}. We’ll tell you when it’s ready.` : 'Your payment is confirmed. The shop will dispatch your order.');
    });
    if (row.store) await this.storeBilling.saleCommission(row.store, row.id, Math.round(goods * 100)).catch(() => null);
    return this.orderView((await this.db.query<OrderRow>('SELECT * FROM shop_orders WHERE id=$1', [row.id])).rows[0]);
  }

  /**
   * M-143: an order can finish after its member's account was deleted (M-063 clears only orders
   * already finished then). Once it has, where it went and whom the courier called are removed.
   */
  async clearDeletedContacts(): Promise<number> {
    const cleared = await this.db.query(`UPDATE shop_orders o SET area=CASE WHEN o.method='delivery' THEN '' ELSE o.area END,delivery_address=NULL,contact_phone=NULL,contact_whatsapp=NULL
      WHERE o.stage IN ('dispatched','collected','refunded','cancelled') AND ((o.method='delivery' AND o.area<>'') OR o.delivery_address IS NOT NULL OR o.contact_phone IS NOT NULL OR o.contact_whatsapp IS NOT NULL)
        AND EXISTS (SELECT 1 FROM account_deletions d WHERE d.account_id=o.account_id AND d.completed_at IS NOT NULL) RETURNING o.id`);
    return cleared.rows.length;
  }

  /** Whether any connected Medusa store sells here; without one there is nothing to ask. */
  private sellsThroughMedusa() { return this.stores().some((s) => s.kind === 'medusa' && s.mode === 'sell'); }

  /** One change read from Medusa, with its record and notification, unless the order moved meanwhile. */
  private moveFromMedusa(row: OrderRow, to: Stage, extra: string, params: unknown[], notice: Notice | null, refundedNow = 0): Promise<boolean> {
    return this.db.transaction(async (client) => {
      const moved = await client.query(`UPDATE shop_orders SET stage=$2${extra},version=version+1,updated_at=now() WHERE id=$1 AND version=$3 RETURNING id`, [row.id, to, row.version, ...params]);
      if (!moved.rows.length) return false;
      if (refundedNow > 0) await client.query('INSERT INTO shop_order_refunds(order_id,total_after,amount) SELECT id,refunded_total,$2 FROM shop_orders WHERE id=$1 ON CONFLICT DO NOTHING', [row.id, refundedNow]);
      await audit(client, null, row.account_id, 'shop.order_stage', { order: row.id, from: row.stage, to, source: 'medusa', change: extra.split('=')[0].replace(',', '') || null });
      if (notice) await notify(client, row.account_id, notice.key, notice.title, notice.body);
      return true;
    });
  }

  // ---------- WooCommerce ----------

  /** Called by the shared, signature-checked webhook for orders that are not plan invoices. */
  async reconcileWooOrder(orderId: number): Promise<string | null> {
    const found = await this.db.query<OrderRow>('SELECT * FROM shop_orders WHERE goods_woo_order_id=$1 OR delivery_woo_order_id=$1', [orderId]);
    const row = found.rows[0];
    if (!row) return null;
    const woo = this.woo();
    if (!woo) return 'not_connected';
    let order: WooOrder;
    try { order = await woo.getOrder(orderId); } catch { return 'unavailable'; }
    const isGoods = Number(row.goods_woo_order_id) === orderId;
    if (metaValue(order, isGoods ? '_matlao_shop_order' : '_matlao_shop_delivery') !== row.id) return this.review(row.id, 'The WooCommerce order does not carry this shop order.');
    if (row.stage === 'needs-review' && DEAD_STATUSES.has(order.status)) return this.closeReview(row, order, isGoods);
    if (isGoods) {
      if (order.status === 'refunded' && row.delivery_paid_at && !['dispatched', 'collected', 'refunded'].includes(row.stage) && row.delivery_woo_order_id) {
        const held = await this.deliveryHeld(row);
        // Nothing asks WooCommerce again later, so refunded goods must not stay on the list to send.
        if (held === null) return this.review(row.id, 'The goods were refunded. The delivery payment, made by itself, still has to be checked.', row.stage);
        if (held) return this.review(row.id, 'The goods were refunded, but the delivery was paid by itself. Refund the delivery payment too.', row.stage);
      }
      if (order.status === 'refunded') { await this.stage(row, ['refund-pending', 'pickup', 'awaiting-quote', 'quote-ready', 'delivery-due', 'quote-expired', 'ready-to-dispatch'], 'refunded'); return 'refunded'; }
      if (DEAD_STATUSES.has(order.status)) {
        if (row.stage === 'awaiting-payment') { await this.stage(row, ['awaiting-payment'], 'cancelled'); return order.status; }
        // M-087: a paid goods order cancelled in WooCommerce must never go on to dispatch or pickup.
        if (row.goods_paid_at && ACTIVE_AFTER_PAYMENT.includes(row.stage)) return this.review(row.id, `The WooCommerce goods order became ${order.status} after payment. Check the money and stock before anything ships.`);
        return order.status;
      }
      if (!PAID_STATUSES.has(order.status)) return order.status;
      if (row.goods_paid_at) return 'already_handled';
      if (row.stage !== 'awaiting-payment') return this.review(row.id, `Goods were paid after the order became ${row.stage}. Refund or restore it.`);
      if (Math.round(Number(order.total) * 100) !== Math.round(Number(row.goods_total) * 100) || order.currency !== row.currency) return this.review(row.id, `Paid ${order.currency} ${order.total} does not match the order.`);
      await this.stage(row, ['awaiting-payment'], row.method === 'pickup' ? 'pickup' : 'awaiting-quote', ',goods_paid_at=now()');
      return 'paid';
    }
    if (DEAD_STATUSES.has(order.status) || !PAID_STATUSES.has(order.status)) return order.status;
    if (row.delivery_paid_at) return 'already_handled';
    // Money for delivery after the member declined or switched to pickup is never lost: staff refund it.
    if (row.stage !== 'delivery-due') return this.review(row.id, `Delivery was paid after the order became ${row.stage}. Refund the delivery payment.`);
    if (Math.round(Number(order.total) * 100) !== Math.round(Number(row.delivery_quote) * 100)) return this.review(row.id, `Delivery paid ${order.total} does not match the quote.`);
    await this.stage(row, ['delivery-due'], 'ready-to-dispatch', ',delivery_paid_at=now()');
    return 'paid';
  }

  /** M-185: an order that waits for a decision is finished only when no money of the member is left: the goods are refunded, and a delivery paid by itself is too. */
  private async closeReview(row: OrderRow, order: WooOrder, isGoods: boolean): Promise<string> {
    let goods = order;
    if (!isGoods) { try { goods = await this.woo()!.getOrder(Number(row.goods_woo_order_id)); } catch { return 'unavailable'; } }
    if (goods.status !== 'refunded') return 'needs_review';
    const held = await this.deliveryHeld(row, isGoods ? undefined : order);
    if (held !== false) return held ? 'needs_review' : 'unavailable';
    await this.stage(row, ['needs-review'], 'refunded');
    return 'refunded';
  }

  /** Whether WooCommerce may still hold a delivery payment, or null when it can't be read. Cancelling an order there sends no money back, and On hold is money a person still has to look for. */
  private async deliveryHeld(row: OrderRow, known?: WooOrder): Promise<boolean | null> {
    if (!row.delivery_woo_order_id) return false;
    let order = known;
    if (!order) { try { order = await this.woo()!.getOrder(Number(row.delivery_woo_order_id)); } catch { return null; } }
    if (order.status === 'refunded') return false;
    return Boolean(row.delivery_paid_at || order.date_paid_gmt) || PAID_STATUSES.has(order.status) || order.status === 'on-hold';
  }

  /**
   * M-087: worker step. A quote past its validity is no longer acceptable. An unpaid
   * delivery order is cancelled in WooCommerce and the member chooses pickup, a new quote
   * or cancellation with a full refund. A delivery order already paid is honoured (read
   * back and reconciled as usual); one waiting On hold (a manual MoMo transfer being
   * checked) is left for staff.
   */
  async expireQuotes(limit = 50) {
    const due = await this.db.query<OrderRow>(
      `SELECT * FROM shop_orders WHERE stage IN ('quote-ready','delivery-due') AND quote_expires_at IS NOT NULL AND quote_expires_at <= now() ORDER BY quote_expires_at LIMIT $1`, [limit]);
    let expired = 0;
    for (const row of due.rows) {
      if (row.stage === 'delivery-due' && !row.simulated && row.delivery_woo_order_id !== null) {
        const woo = this.woo();
        if (!woo) continue;
        let order: WooOrder;
        try { order = await woo.getOrder(Number(row.delivery_woo_order_id)); } catch { continue; }
        if (PAID_STATUSES.has(order.status)) { await this.reconcileWooOrder(Number(row.delivery_woo_order_id)).catch(() => null); continue; }
        if (order.status === 'on-hold') continue;
        if (order.status === 'pending' || order.status === 'failed') { try { await woo.cancelOrder(order.id); } catch { continue; } }
      }
      const moved = await this.db.query(`UPDATE shop_orders SET stage='quote-expired',version=version+1,updated_at=now() WHERE id=$1 AND stage=$2 RETURNING id`, [row.id, row.stage]);
      if (!moved.rows.length) continue;
      expired++;
      await audit(this.db, null, row.account_id, 'shop.order_stage', { order: row.id, from: row.stage, to: 'quote-expired', source: 'quote-validity' });
      await notify(this.db, row.account_id, `shop:quote-expired:${row.id}:${row.version}`, 'Delivery quote expired', 'Your delivery quote expired before it was paid. Ask for a new quote, switch to pickup, or cancel for a full refund of your goods.');
      await this.syncWooHold(row.id).catch(() => false);
    }
    return expired;
  }

  /**
   * M-087: the WooCommerce side of the dispatch gate. A paid goods order is Processing in
   * WooCommerce, so staff could ship it before delivery is paid. Matlao moves it to On hold
   * with a "Do not ship" note while delivery is unpaid, cancelled or under review, and back
   * to Processing with "Ready to dispatch" or "Ready for pickup" when it may go. Only an
   * order that is Processing or On hold is moved; completed, refunded or cancelled orders
   * get a note but keep their status. Matlao's own stage remains the gate either way.
   */
  async syncWooHold(id: string): Promise<boolean> {
    const woo = this.woo();
    if (!woo) return false;
    const found = await this.db.query<OrderRow>('SELECT * FROM shop_orders WHERE id=$1', [id]);
    const row = found.rows[0];
    if (!row || row.woo_synced_stage === row.stage) return Boolean(row);
    const plan = holdPlan(row);
    // Moving within the same hold (awaiting-quote → quote-ready → delivery-due) writes nothing again.
    const previous = row.woo_synced_stage ? holdPlan({ ...row, stage: row.woo_synced_stage as Stage }) : null;
    const same = plan && previous && previous.status === plan.status && previous.hold === plan.hold && previous.note === plan.note;
    if (plan && !same) {
      const orderId = Number(row.goods_woo_order_id);
      const order = await woo.getOrder(orderId);
      if (metaValue(order, '_matlao_shop_order') !== row.id) return false;
      const movable = order.status === 'processing' || order.status === 'on-hold';
      if (movable) await woo.updateOrder(orderId, { ...(order.status !== plan.status ? { status: plan.status } : {}), meta_data: [{ key: '_matlao_dispatch_hold', value: plan.hold }] });
      await woo.addOrderNote(orderId, plan.note + (movable ? '' : ` The WooCommerce status is ${order.status}; Matlao did not change it.`));
    }
    await this.db.query('UPDATE shop_orders SET woo_synced_stage=$2 WHERE id=$1 AND stage=$2', [row.id, row.stage]);
    return true;
  }

  /** M-087: worker retry of dispatch holds that could not be written when the stage changed. */
  async syncPending(limit = 20) {
    if (!this.woo()) return 0;
    const pending = await this.db.query<{ id: string }>(
      `SELECT id FROM shop_orders WHERE simulated=false AND goods_woo_order_id IS NOT NULL AND woo_synced_stage IS DISTINCT FROM stage
         AND stage = ANY($2::text[]) ORDER BY updated_at LIMIT $1`, [limit, HOLD_STAGES]);
    let synced = 0;
    for (const row of pending.rows) if (await this.syncWooHold(row.id).catch(() => false)) synced++;
    return synced;
  }

  /** M-087: the shop's five-minute worker step: expire quotes, read back payments, write holds. */
  async tick() {
    const expired = await this.expireQuotes();
    const paid = await this.poll() + await this.pollMedusa();
    const late = await this.recheckClosed();
    const readBack = await this.readBackMedusa();
    await this.clearDeletedContacts();
    const synced = await this.syncPending();
    const renewed = await this.storeBilling.renewDue().catch(() => 0);
    return { expired, paid, late, readBack, synced, renewed };
  }

  /** Worker: reads back orders still waiting for payment, in case a webhook was missed. */
  async poll(limit = 20) {
    if (!this.woo()) return 0;
    const waiting = await this.db.query<{ order_id: string }>(
      `SELECT goods_woo_order_id AS order_id FROM shop_orders WHERE stage='awaiting-payment' AND goods_woo_order_id IS NOT NULL AND updated_at < now() - interval '2 minutes'
       UNION ALL
       SELECT delivery_woo_order_id FROM shop_orders WHERE stage='delivery-due' AND delivery_woo_order_id IS NOT NULL AND updated_at < now() - interval '2 minutes'
       LIMIT $1`, [limit]);
    let paid = 0;
    for (const row of waiting.rows) {
      const outcome = await this.reconcileWooOrder(Number(row.order_id)).catch(() => 'error');
      if (outcome === 'paid') paid++;
      else await this.db.query('UPDATE shop_orders SET updated_at=now() WHERE goods_woo_order_id=$1 OR delivery_woo_order_id=$1', [Number(row.order_id)]);
    }
    return paid;
  }

  private async stage(row: OrderRow, from: Stage[], to: Stage, extra = '') {
    const done = await this.db.query(`UPDATE shop_orders SET stage=$2${extra},version=version+1,updated_at=now() WHERE id=$1 AND stage = ANY($3::text[]) RETURNING id`, [row.id, to, from]);
    if (done.rows.length) {
      await audit(this.db, null, row.account_id, 'shop.order_stage', { order: row.id, from: row.stage, to, source: 'woocommerce' });
      if (to === 'awaiting-quote' || to === 'pickup') await notify(this.db, row.account_id, `shop:paid:${row.id}`, `Payment received for order ${orderRef(row)}`, to === 'pickup' ? `Your order is paid. The shop is preparing it for pickup at ${row.area}.` : 'Your goods are paid. The shop will send a delivery quote.');
      await this.syncWooHold(row.id).catch(() => false);
    }
  }

  /** from limits it to an order still at that stage, so a slow read never pulls back one that moved on. */
  private async review(id: string, note: string, from: Stage | null = null) {
    await this.db.query("UPDATE shop_orders SET stage='needs-review',note=$2,version=version+1,updated_at=now() WHERE id=$1 AND stage<>'needs-review' AND ($3::text IS NULL OR stage=$3)", [id, note, from]);
    await this.syncWooHold(id).catch(() => false);
    return 'needs_review';
  }

  // ---------- Admin ----------

  async adminView(account: ActingAccount) {
    await requireDuty(this.db, account.identityId, 'shop.orders');
    const { settings, updated } = await loadShopSettings(this.db);
    const [products, hides] = await Promise.all([this.allProducts(), this.hides.active()]);
    const orders = await this.db.query<OrderRow & { display_name: string }>(
      `SELECT o.*,a.display_name FROM shop_orders o JOIN accounts a ON a.id=o.account_id
       ORDER BY ((${TASK_SQL}) IS NOT NULL OR o.stage='pickup') DESC, o.created_at DESC LIMIT 100`);
    return {
      settings, updated, products: products.products.map((p) => (isHidden(p, hides) ? { ...p, hidden: true } : p)), source: products.source, reason: products.reason,
      // M-130: the active hides; Admin > Shop lists and lifts them.
      hides,
      payments: { mode: this.mode(), simulated: this.simulated(), woocommerce: wooConfig(this.env)?.baseUrl ?? null },
      // M-117: the connected stores and any entry of MATLAO_SHOP_STORES that could not be read.
      stores: { list: this.stores().map((s) => ({ key: s.key, kind: s.kind, mode: s.mode, label: s.label })), problems: connectedStores(this.env).problems },
      orders: orders.rows.map((row) => ({ ...this.orderView(row), accountId: row.account_id, displayName: row.display_name, paymentRefusal: row.payment_refusal ?? null })),
    };
  }

  /**
   * GET /api/admin/shop/orders (M-185): the orders a person of the shop has to do something with, those that
   * waited longest first, how many of each kind there are, and those that wait for the member to come.
   * `find` looks through all orders: an order number, the first characters of the reference, or a name.
   */
  async adminOrders(account: ActingAccount, query: { show?: unknown; find?: unknown } = {}) {
    await requireDuty(this.db, account.identityId, 'shop.orders');
    const show = typeof query.show === 'string' ? query.show : '';
    const find = typeof query.find === 'string' ? query.find.replace(/\0/g, '').trim().replace(/^(order\s+)?(#\s*(?=\S)|no\.?\s*(?=\d|[0-9a-f]{8}$))?/i, '').slice(0, 80) : '';
    const [where, params, order]: [string, unknown[], string] = find
      ? ["o.medusa_display_id::text=$1 OR o.goods_woo_order_id::text=$1 OR o.delivery_woo_order_id::text=$1 OR o.id::text LIKE lower($2)||'%' OR a.display_name ILIKE '%'||$2||'%'", [find, find.replace(/[\\%_]/g, '\\$&')], 'o.created_at DESC']
      : show === 'waiting' ? ["o.stage='pickup' AND o.ready_at IS NOT NULL", [], 'o.ready_at']
        : show === 'all' ? ['true', [], 'o.created_at DESC']
          : (SHOP_TASKS as readonly string[]).includes(show) ? [`(${TASK_SQL})=$1`, [show], 'o.created_at'] : [`(${TASK_SQL}) IS NOT NULL`, [], 'o.created_at'];
    const [rows, work, waiting] = await Promise.all([
      this.db.query<AdminOrderRow>(`SELECT o.*,a.display_name,${TASK_SQL} AS task FROM shop_orders o JOIN accounts a ON a.id=o.account_id WHERE ${where} ORDER BY ${order},o.id LIMIT 100`, params),
      shopWork(this.db),
      this.db.query<{ n: number }>("SELECT count(*)::int AS n FROM shop_orders WHERE stage='pickup' AND ready_at IS NOT NULL"),
    ]);
    return { orders: rows.rows.map((row) => this.adminOrderView(row)), counts: { ...work.orders, waiting: Number(waiting.rows[0]?.n ?? 0) } };
  }

  /** GET /api/admin/shop/orders/:id (M-185): one order, what happened to it and who did it, and the next one that waits, of the kind in `show` first. */
  async adminOrder(account: ActingAccount, idValue: unknown, show?: unknown) {
    await requireDuty(this.db, account.identityId, 'shop.orders');
    const id = uuid(idValue);
    const row = (await this.db.query<AdminOrderRow>(`SELECT o.*,a.display_name,${TASK_SQL} AS task FROM shop_orders o JOIN accounts a ON a.id=o.account_id WHERE o.id=$1`, [id])).rows[0];
    if (!row) throw new NotFoundException('Order not found.');
    const [events, next] = await Promise.all([
      this.db.query<{ created_at: Date | string; metadata: StageEvent | string; name: string | null }>(
        `SELECT e.created_at,e.metadata,i.display_name AS name FROM audit_events e LEFT JOIN identities i ON i.id=e.actor_id
         WHERE (e.account_id=$1 OR e.account_id IN (SELECT jsonb_array_elements_text(m.metadata->'previous')::uuid FROM audit_events m WHERE m.account_id=$1 AND m.action='account.fresh_start_after_move')) -- M-241
           AND e.action='shop.order_stage' AND e.metadata->>'order'=$2 ORDER BY e.created_at DESC LIMIT 50`, [row.account_id, id]),
      this.db.query<AdminOrderRow>(`SELECT o.*,a.display_name,${TASK_SQL} AS task FROM shop_orders o JOIN accounts a ON a.id=o.account_id WHERE (${TASK_SQL}) IS NOT NULL AND o.id<>$1 ORDER BY (${TASK_SQL}) IS NOT DISTINCT FROM $2 DESC,o.created_at,o.id LIMIT 1`, [id, (SHOP_TASKS as readonly unknown[]).includes(show) ? show : '']),
    ]);
    const medusa = row.backend === 'medusa' ? this.store(row.store)?.medusa?.baseUrl ?? null : null;
    return {
      order: this.adminOrderView(row),
      history: events.rows.map((event) => { const of = typeof event.metadata === 'string' ? JSON.parse(event.metadata) as StageEvent : event.metadata; return { at: iso(event.created_at), action: of.action ?? (of.change === 'ready_at' ? 'ready' : null), to: of.to ?? null, by: of.staff ? event.name : null, self: !of.action }; }),
      next: next.rows[0] ? this.adminOrderView(next.rows[0]) : null,
      // Where payments and refunds of this order are handled; only staff of the shop see it.
      medusa: medusa ? { order: row.medusa_order_id ? `${medusa}/app/orders/${encodeURIComponent(row.medusa_order_id)}` : null, momo: `${medusa}/app/momo` } : null,
    };
  }

  private adminOrderView(row: AdminOrderRow) {
    return { ...this.orderView(row), accountId: row.account_id, displayName: row.display_name, paymentRefusal: row.payment_refusal ?? null, task: row.task ?? null };
  }

  /** M-130: GET /api/shop/hides, the active hides for upstream teams (partner token). */
  partnerHides(authorization: string | undefined) { return this.hides.partnerList(authorization, this.env); }

  /** M-130: hides, newest first; lifted ones too with ?all=1. */
  async adminHides(account: ActingAccount, all: boolean) {
    await requireDuty(this.db, account.identityId, 'shop.orders');
    return { hides: await this.hides.list(all) };
  }

  /** M-130: hides a product or an owner's products in one store, with a reason. */
  async addHide(account: ActingAccount, body: unknown) {
    await requireDuty(this.db, account.identityId, 'shop.orders');
    const hide = await this.hides.add(account, body, (await this.allProducts('every')).products);
    return { hide };
  }

  async liftHide(account: ActingAccount, id: unknown, body: unknown) {
    await requireDuty(this.db, account.identityId, 'shop.orders');
    return { hide: await this.hides.lift(account, id, body) };
  }

  /** M-117 addendum: every connected store with its terms, standing and recent charges. */
  async adminStores(account: ActingAccount) {
    await requireAdmin(this.db, account);
    return { stores: await this.storeBilling.adminList(this.stores().map((s) => ({ key: s.key, kind: s.kind, mode: s.mode, label: s.label }))) };
  }

  async saveStoreTerms(account: ActingAccount, key: string, value: unknown) {
    await requireAdmin(this.db, account);
    if (!this.store(key)) throw new NotFoundException('That store is not connected.');
    return this.storeBilling.saveTerms(account, key, value);
  }

  /** M-117 addendum: renew (prepay this month), settle (pay what is owed) or token (new tracking token, shown once). */
  async storeStep(account: ActingAccount, key: string, value: unknown) {
    await requireAdmin(this.db, account);
    if (!this.store(key)) throw new NotFoundException('That store is not connected.');
    const action = value && typeof value === 'object' ? (value as Record<string, unknown>).action : null;
    if (action === 'renew') return { renewed: await this.storeBilling.renewDue(key), standing: await this.storeBilling.standing(key) };
    if (action === 'settle') return { ...(await this.storeBilling.settle(key)), standing: await this.storeBilling.standing(key) };
    if (action === 'token') return this.storeBilling.newToken(account, key);
    throw new BadRequestException('action must be renew, settle or token.');
  }

  async updateSettings(account: ActingAccount, value: unknown) {
    await requireAdmin(this.db, account);
    const { settings } = await loadShopSettings(this.db);
    // M-087: a save from a page that does not know the newer numbers keeps the stored ones.
    const body = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : value;
    const parsed = parseShopSettings(body && typeof body === 'object' && !Array.isArray(body)
      ? { quoteValidityHours: settings.quoteValidityHours, feedGroupEvery: settings.feedGroupEvery, deliveryAreas: settings.deliveryAreas, dollarsEnabled: settings.dollarsEnabled, ...body } : body);
    const next = { ...parsed, externalProducts: stampProducts(settings.externalProducts, parsed.externalProducts) };
    await this.db.query(`INSERT INTO commercial_settings(key,value,updated_by,updated_at) VALUES('shop',$1::jsonb,$2,now())
      ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=now()`, [JSON.stringify(next), account.identityId]);
    await audit(this.db, account.identityId, account.accountId, 'admin.shop_changed', { before: settings, after: next });
    return { settings: next };
  }
}

export type { ShopSettings };

/** M-087: paid stages that may still lead to dispatch or pickup. */
const ACTIVE_AFTER_PAYMENT: Stage[] = ['awaiting-quote', 'quote-ready', 'delivery-due', 'quote-expired', 'ready-to-dispatch', 'pickup'];
/** M-087: stages whose WooCommerce status and note Matlao writes. */
const HOLD_STAGES: Stage[] = ['awaiting-quote', 'quote-ready', 'delivery-due', 'quote-expired', 'refund-pending', 'ready-to-dispatch', 'pickup', 'needs-review'];

/**
 * M-087: what the WooCommerce goods order should say at a stage. Delivery orders stay
 * On hold ("Do not ship") until delivery is paid; cancelled or doubtful orders are held;
 * paid pickup and paid delivery go back to Processing. Simulated orders have no WooCommerce
 * order, and nothing is written before goods payment except a hold for review.
 */
export function holdPlan(row: Pick<OrderRow, 'id' | 'stage' | 'method' | 'simulated' | 'goods_woo_order_id' | 'goods_paid_at' | 'delivery_woo_order_id' | 'area' | 'currency' | 'refund_amount' | 'goods_total' | 'note'>): { status: 'on-hold' | 'processing'; hold: 'yes' | 'no'; note: string } | null {
  if (row.simulated || row.goods_woo_order_id === null) return null;
  const ref = `Matlao order ${row.id.slice(0, 8).toUpperCase()}.`;
  if (row.stage === 'needs-review') return { status: 'on-hold', hold: 'yes', note: `Do not ship: Matlao staff must check this order first (Matlao). ${row.note ?? ''} ${ref}`.replace(/\s+/g, ' ') };
  if (!row.goods_paid_at) return null;
  switch (row.stage) {
    case 'awaiting-quote': case 'quote-ready': case 'delivery-due': case 'quote-expired':
      return row.method === 'delivery' ? { status: 'on-hold', hold: 'yes', note: `Do not ship: delivery not yet paid (Matlao). ${ref}` } : null;
    case 'refund-pending':
      return { status: 'on-hold', hold: 'yes', note: `Do not ship: the member cancelled this order (Matlao). Refund ${row.currency} ${Number(row.refund_amount ?? row.goods_total).toFixed(2)} in WooCommerce. ${ref}` };
    case 'ready-to-dispatch':
      return { status: 'processing', hold: 'no', note: `Ready to dispatch: delivery paid (Matlao, delivery order ${row.delivery_woo_order_id}). ${ref}` };
    case 'pickup':
      return { status: 'processing', hold: 'no', note: `Ready for pickup at ${row.area} (Matlao). Hand over only to the member named on the order. ${ref}` };
    default: return null;
  }
}

function uuid(value: unknown): string {
  if (typeof value !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value)) throw new BadRequestException('Order must be a valid identifier.');
  return value.toLowerCase();
}
function money(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100000 || Math.abs(Math.round(value * 100) - value * 100) > 1e-6) throw new BadRequestException('Enter a delivery amount in GHS with at most two decimals.');
  return value;
}
async function requireAdmin(client: Pick<SqlClient, 'query'>, account: ActingAccount) {
  const role = await client.query("SELECT 1 FROM staff_roles WHERE identity_id=$1 AND role='admin'", [account.identityId]);
  if (!role.rows.length) throw new ForbiddenException('An operator-assigned Matlao admin role is required.');
}
/** M-224: at most this many sold-out products are sent with a shelf. */
const SOLD_OUT_SHOWN = 24;
/** M-151: how long delivery prices for one basket are kept, so opening the page twice asks Medusa once. */
const QUOTE_MS = 60_000;
/** "Circle" is said as "Circle station"; a name that already says station stays as it is. As stationName on the web. */
const stationName = (name: string) => /\bstation\s*([.,]|$)/i.test(name.trim()) ? name.trim() : `${name.trim()} station`;
type Notice = { key: string; title: string; body: string };
/** Told once, whether staff press the button here or the shop ships it in Medusa. */
const dispatchedNotice = (row: Pick<OrderRow, 'id' | 'area' | 'delivery_option' | 'delivery_address' | 'medusa_display_id'>): Notice => ({
  key: `shop:dispatched:${row.id}`, title: `Order ${orderRef(row)} is on its way`,
  body: row.delivery_option === 'delivery-station' ? `The shop has sent your order to the ${stationName(row.delivery_address || 'bus')} for ${row.area}. The station calls you with its fare, which you pay them.` : `The shop has sent your order to ${row.area}.`,
});
/** A date column as YYYY-MM-DD, whichever way the driver returns it. */
const day = (value: Date | string | null | undefined) => (!value ? null : typeof value === 'string' ? value.slice(0, 10) : new Date(value.getTime() - value.getTimezoneOffset() * 60_000).toISOString().slice(0, 10));
const ASK_FIRST = (title: string) => `Ask the shop about ${title} first: it says how you can get it.`;
const readyNotice = (row: Pick<OrderRow, 'id' | 'area' | 'medusa_display_id'>, collectBy: string | null = null): Notice => ({
  key: `shop:ready:${row.id}`, title: `Order ${orderRef(row)} is ready to collect`,
  body: `Collect it at ${row.area}. Bring your order number, ${row.medusa_display_id ? `No. ${row.medusa_display_id}` : row.id.slice(0, 8).toUpperCase()}.${collectBy ? ` The shop keeps it until ${new Date(collectBy + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}.` : ''}`,
});
/** Shown to the member and staff, so it promises only what is known. */
const REFUSED_THEN_PAID_NOTE = 'Your payment arrived, but something in this order had run out for a while. Please don’t pay again: the shop will either send this order or refund you in full.';
/** An order without a payment page after this long was cut off half way (a restart), so it can be closed. */
const PREPARING_MS = 5 * 60_000;
/** M-224: how an unpaid order ended; both mean that its items went back in the bag. Releases before it wrote "Not paid within a day." and gave nothing back, so that note must never be used here. */
const CANCELLED_NOTE = 'You cancelled this order. Its items are back in your bag.';
const UNPAID_NOTE = 'No payment arrived within a day. The items are back in the bag.';
const LATE_PAYMENT_NOTE = 'Your payment arrived after this order had closed. Please don’t pay again: the shop will either send this order or refund you in full.';
/** M-151: how long a MoMo answer that makes no sense must last before staff look, so one slow moment never counts. */
const DOUBT_MS = 4 * 60_000;

/** What the member reads when the shop's order service fails before payment. Nothing was charged and the bag is kept. */
const SHOP_UNAVAILABLE = 'The shop did not answer. Nothing was charged and your items are still in your bag. Please try again in a few minutes.';

const tooMany = (item: { stock: number; options: string }) => item.stock > 0 ? `Only ${item.stock} left${item.options ? ` in ${item.options}` : ''}.` : `${item.options || 'This item'} is out of stock.`;

/** Puts an unpaid order's items back in the bag. Items the member added again meanwhile keep the quantity they chose. */
async function restoreBagItems(client: Pick<SqlClient, 'query'>, accountId: string, lines: { productId: string; quantity: number }[]) {
  await client.query(`INSERT INTO shop_bag_items(account_id,product_id,quantity) SELECT $1, x.product_id, x.quantity FROM jsonb_to_recordset($2::jsonb) AS x(product_id text, quantity int)
    ON CONFLICT (account_id,product_id) DO NOTHING`, [accountId, JSON.stringify(lines.map((l) => ({ product_id: l.productId, quantity: l.quantity })))]);
}

async function audit(client: Pick<SqlClient, 'query'>, actor: string | null, accountId: string, action: string, metadata: unknown) {
  await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
    [randomUUID(), actor, accountId, action, accountId, JSON.stringify(metadata)]);
}
async function notify(client: Pick<SqlClient, 'query'>, accountId: string, key: string, title: string, body: string) {
  await client.query("INSERT INTO notifications(id,account_id,event_key,kind,title,body) VALUES($1,$2,$3,'shop',$4,$5) ON CONFLICT (event_key) DO NOTHING",
    [randomUUID(), accountId, key, title, body]);
}
