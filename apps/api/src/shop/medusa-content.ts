import type { MedusaProduct } from './medusa.js';
import { fullText } from './plain-text.js';
import type { ProductImage, ProductLink } from './shop.service.js';

// What the PIM's staff chose for Matlao, as the Commerce Bridge writes it in a Medusa product's
// metadata: words for a country, the pictures of this sales channel, their sizes, manuals and
// videos. Every field is optional. One that is missing or cannot be read leaves the product as it
// would be without it, and nothing is guessed.

type Metadata = Record<string, unknown> | null | undefined;
const record = (value: unknown) => (value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null);
const words = (value: unknown, max: number) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');
/** An address a page may show or link to: https, with no sign-in in it. */
function webAddress(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 2000 || !/^https:\/\//i.test(value)) return null;
  try { const url = new URL(value); return !url.username && !url.password ? value : null; } catch { return null; }
}

export type LocalWords = { title?: string; short_description?: string; long_description?: string };
const BOXES = ['title', 'short_description', 'long_description'] as const;

/**
 * metadata.cetech_local_texts for a shopper in `country` (null: not known), in English. Each box is
 * filled on its own: the country in this shop alone, the country in every shop, then everywhere in
 * this shop alone. A region's or a town's words are not used, because the shop knows a country only.
 *
 * `only_here` words belong to one sales surface, and the Bridge does not say which: a product that
 * several shops share would show another shop's words here. They are used only when the row names
 * this shop's sales channel in `channels`.
 */
export function localWords(metadata: Metadata, country: string | null, channel?: string): LocalWords {
  const sent = metadata?.cetech_local_texts;
  if (!Array.isArray(sent)) return {};
  const rows: { rank: number; text: Record<string, unknown> }[] = [];
  for (const item of sent.slice(0, 500)) {
    const row = record(item); const text = record(row?.text);
    if (!row || !text || typeof row.locale !== 'string' || !/^en\b/i.test(row.locale)) continue;
    const here = row.only_here === true;
    if (here && !(channel && Array.isArray(row.channels) && row.channels.includes(channel))) continue;
    const place = row.kind === 'country' && country !== null && row.country === country ? 0 : row.kind === 'everywhere' && here ? 4 : null;
    // The country's own English comes before another English.
    if (place !== null) rows.push({ rank: place + (here ? 0 : 2) + (country && row.locale.toUpperCase() === `EN-${country}` ? 0 : 1), text });
  }
  rows.sort((a, b) => a.rank - b.rank);
  const found: LocalWords = {};
  for (const box of BOXES) {
    // A box that reads as nothing, such as an empty paragraph, does not hide the product's own words.
    const row = rows.find(({ text }) => fullText(text[box]));
    if (row) found[box] = row.text[box] as string;
  }
  return found;
}

/** What this sales channel shows in place of the product's own; a kind that is not named is the product's own. */
const ownSet = (metadata: Metadata, channel?: string) => (channel ? record(record(metadata?.cetech_media_by_channel)?.[channel]) : null);

type SentPicture = { src: string; alt: string; sizes: { src: string; width: number }[] };
function sentPictures(value: unknown): SentPicture[] | null {
  if (!Array.isArray(value)) return null;
  const found: SentPicture[] = [];
  for (const item of value.slice(0, 60)) {
    const row = record(item); const src = webAddress(row?.url);
    if (!row || !src || found.some((p) => p.src === src)) continue;
    const sizes = (Array.isArray(row.sizes) ? row.sizes : []).slice(0, 8)
      .map((size) => { const one = record(size); return { src: webAddress(one?.url), width: Number(one?.width) }; })
      // A comma or a space in an address would break the browser's list of sizes.
      .filter((size): size is { src: string; width: number } => size.src !== null && !/[\s,]/.test(size.src) && Number.isInteger(size.width) && size.width > 0 && size.width <= 10_000)
      .sort((a, b) => a.width - b.width);
    found.push({ src, alt: words(row.alt, 200), sizes });
  }
  return found;
}

const MAX_PICTURES = 12;
/**
 * The product's pictures, the main one first: those chosen for this channel, else Medusa's own. Each
 * with its words and its smaller sizes when the picture store has them.
 */
export function productPictures(product: Pick<MedusaProduct, 'images' | 'thumbnail' | 'metadata'>, title: string, channel?: string): ProductImage[] {
  const shared = sentPictures(product.metadata?.cetech_pictures) ?? [];
  const chosen = sentPictures(ownSet(product.metadata, channel)?.cetech_pictures);
  const described = record(product.metadata?.cetech_picture_words);
  const known = new Map([...shared, ...(chosen ?? [])].map((p) => [p.src, p]));
  const addresses = chosen ? chosen.map((p) => p.src) : [...(product.images ?? []).map((i) => i?.url), product.thumbnail].map(webAddress);
  return [...new Set(addresses)].filter((src): src is string => src !== null).slice(0, MAX_PICTURES).map((src) => {
    const picture = known.get(src); const sizes = picture?.sizes ?? [];
    return { src, alt: picture?.alt || words(described?.[src], 200) || title, ...(sizes.length > 1 ? { sizes } : {}) };
  });
}

/**
 * The picture of one version: the first one marked with it in the PIM, else its thumbnail. Those
 * marks follow the shared pictures, so where this channel has pictures of its own, only one that is
 * among them is shown.
 */
export function versionPicture(variant: { thumbnail?: string | null; metadata?: Metadata }, product: Pick<MedusaProduct, 'metadata'>, channel?: string): string | null {
  const marked = variant.metadata?.cetech_variant_pictures;
  const offered = [...(Array.isArray(marked) ? marked.slice(0, 60) : []), variant.thumbnail].map(webAddress).filter((src): src is string => src !== null);
  const chosen = sentPictures(ownSet(product.metadata, channel)?.cetech_pictures);
  return (chosen ? offered.find((src) => chosen.some((p) => p.src === src)) : offered[0]) ?? null;
}

/** The PIM's kinds of document, in words for a buyer. */
const KINDS: Record<string, string> = { manual: 'Manual', installation_guide: 'Installation guide', datasheet: 'Datasheet', sds: 'Safety data sheet', certificate: 'Certificate', flyer: 'Leaflet', size_guide: 'Size guide' };
/** Manuals, datasheets and videos, as links: this channel's own, else the product's. */
export function productLinks(metadata: Metadata, channel?: string): { documents?: ProductLink[]; videos?: ProductLink[] } {
  const own = ownSet(metadata, channel);
  const read = (field: 'cetech_documents' | 'cetech_videos', fallback: string) => {
    const sent = Array.isArray(own?.[field]) ? own[field] : metadata?.[field];
    const links: ProductLink[] = [];
    for (const item of Array.isArray(sent) ? sent.slice(0, 40) : []) {
      const row = record(item); const url = webAddress(row?.url);
      if (!row || !url || links.some((link) => link.url === url)) continue;
      const kind = typeof row.kind === 'string' && Object.hasOwn(KINDS, row.kind) ? KINDS[row.kind] : undefined;
      const title = words(row.title, 160) || kind || fallback;
      links.push({ title, url, ...(kind && !title.toLowerCase().includes(kind.toLowerCase()) ? { kind } : {}) });
    }
    return links.slice(0, 12);
  };
  const documents = read('cetech_documents', 'Document'); const videos = read('cetech_videos', 'Video');
  return { ...(documents.length ? { documents } : {}), ...(videos.length ? { videos } : {}) };
}
