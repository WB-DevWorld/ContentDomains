import { createHash } from 'node:crypto';

export class ContentValidationError extends Error {
  readonly code: string;
  constructor(message: string, code = 'invalid_content') {
    super(message);
    this.name = 'ContentValidationError';
    this.code = code;
  }
}

export type NarrationVisibility = 'public' | 'private';
export type OfferingKind = 'product' | 'service';

export interface PostInput {
  clientRequestId: string;
  /** Null: the member did not choose one, so the post goes in their own "My work" collection (M-174). */
  collectionId: string | null;
  /** A reference domain id; the service checks it is switched on and ready (M-110). */
  domainId: string;
  placeId: string;
  mediaIds: string[];
  /** Null only for staff-managed accounts, whose posts need no narration (M-020). */
  narrationId: string | null;
  narrationVisibility: NarrationVisibility;
  caption: string;
  privateContext: string;
  rightsConfirmed: true;
  /** What each photo or video shows, keyed by media id. Writer input (M-020). */
  mediaDescriptions: Record<string, string>;
  hashtags: string[];
  details: PostDetails;
  /** Managed accounts only: the original publication date of seeded content. */
  publishedAt: string | null;
}

/** M-022: a curated post's original date is at most 10 calendar months old. */
export const MAXIMUM_BACKDATE_MONTHS = 10;
/** M-022: seeded posts are never dated less than two weeks ago. */
export const MINIMUM_SEED_AGE_DAYS = 14;
const CLOCK_SKEW_MS = 2 * 60_000;

export function oldestBackdate(now: Date): Date {
  const oldest = new Date(now);
  oldest.setUTCMonth(oldest.getUTCMonth() - MAXIMUM_BACKDATE_MONTHS);
  return oldest;
}

/**
 * A natural-looking original date for a seeded post: uniformly random between
 * 10 months ago and 2 weeks ago, at a daytime hour with random minutes.
 */
export function naturalBackdate(now: Date = new Date(), random: () => number = Math.random): Date {
  const newest = now.getTime() - MINIMUM_SEED_AGE_DAYS * 86_400_000;
  const oldest = oldestBackdate(now).getTime();
  const date = new Date(oldest + Math.floor(random() * (newest - oldest)));
  date.setUTCHours(7 + Math.floor(random() * 15), Math.floor(random() * 60), Math.floor(random() * 60), 0);
  if (date.getTime() > newest) return new Date(newest);
  if (date.getTime() < oldest) return new Date(oldest);
  return date;
}

export interface OfferingInput {
  clientRequestId: string;
  kind: OfferingKind;
  name: string;
  description: string;
  placeId: string;
  serviceAreaIds: string[];
  imageIds: string[];
  videoId: string | null;
  /** M-173: the seller goes to the client. Services only; absent means no. */
  homeVisits?: boolean;
  /** M-081: "From" price in the currency's minor unit (pesewas for GHS); required for services (M-133). */
  priceMinor: number | null;
  priceCurrency: string | null;
  /** M-081: optional approximate time, services only, in minutes. */
  durationMinutes: number | null;
}

/** Optional price and duration on an offering (M-081). Missing or empty means "ask the provider". */
export function parseOfferingTerms(body: Record<string, unknown>, kind: OfferingKind) {
  const rawPrice = body.priceMinor;
  let priceMinor: number | null = null;
  if (rawPrice !== undefined && rawPrice !== null && rawPrice !== '') {
    const value = Number(rawPrice);
    if (!Number.isSafeInteger(value) || value < 0 || value > 100_000_000) throw new ContentValidationError('Enter a price from 0 to 1,000,000.');
    priceMinor = value;
  }
  // Owner, 21 Dec 2026: a service cannot be listed without a price; bookings and Matlao's
  // new-client fee are worked out from it (M-133). Products keep the optional price (M-081).
  if (kind === 'service' && (priceMinor === null || priceMinor <= 0)) throw new ContentValidationError('Add the price of this service.');
  const currency = priceMinor === null ? null : String(body.priceCurrency ?? 'GHS').toUpperCase();
  if (currency !== null && !/^[A-Z]{3}$/.test(currency)) throw new ContentValidationError('Choose a currency.');
  const rawDuration = body.durationMinutes;
  let durationMinutes: number | null = null;
  if (rawDuration !== undefined && rawDuration !== null && rawDuration !== '') {
    if (kind !== 'service') throw new ContentValidationError('Only a service has an approximate time.');
    const value = Number(rawDuration);
    if (!Number.isInteger(value) || value < 5 || value > 2880) throw new ContentValidationError('Enter an approximate time from 5 minutes to 48 hours.');
    durationMinutes = value;
  }
  return { priceMinor, priceCurrency: currency, durationMinutes };
}

export interface AssetEvidence {
  id: string;
  kind: string;
  status: string;
  duration_seconds: string | number | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const PRIVATE_PLANS = new Set(['Pro', 'Max', 'Ultra']);
/** These plans may attach a service only to a post from an area the service does not cover. */
export const OTHER_AREAS_ONLY = new Set(['Plus', 'Pro']);
// Every plan may list services (M-131); how many comes from the plan's activeServices allowance.
const SERVICE_PLANS = new Set(['Free', 'Basic', 'Plus', 'Pro', 'Max', 'Ultra']);

export function objectInput(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new ContentValidationError('A JSON object is required.');
  }
  return value as Record<string, unknown>;
}

export function textInput(value: unknown, label: string, maximum: number, required = true): string {
  if (value === undefined || value === null) {
    if (!required) return '';
    throw new ContentValidationError(`${label} is required.`);
  }
  if (typeof value !== 'string') throw new ContentValidationError(`${label} must be text.`);
  // These fields are plain text. They must never be inserted as HTML by a client.
  const text = value.replace(/\r\n?/g, '\n').trim();
  if ((required && text.length === 0) || text.length > maximum || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(text)) {
    throw new ContentValidationError(`${label} must contain ${required ? '1' : '0'}–${maximum} characters.`);
  }
  return text;
}

export function uuidInput(value: unknown, label: string): string {
  if (typeof value !== 'string' || !UUID.test(value)) {
    throw new ContentValidationError(`${label} must be a valid identifier.`);
  }
  return value.toLowerCase();
}

export function idList(value: unknown, label: string, minimum: number, maximum: number): string[] {
  if (!Array.isArray(value) || value.length < minimum || value.length > maximum) {
    throw new ContentValidationError(`${label} must contain ${minimum}–${maximum} items.`);
  }
  const ids = value.map((id) => uuidInput(id, label));
  if (new Set(ids).size !== ids.length) throw new ContentValidationError(`${label} contains a duplicate item.`);
  return ids;
}

export function countryCodeInput(value: unknown): string {
  if (typeof value !== 'string' || !/^[a-z]{2}$/i.test(value)) {
    throw new ContentValidationError('Choose a country using its two-letter code.');
  }
  return value.toUpperCase();
}

export function parsePostInput(value: unknown, options: { managed?: boolean; now?: Date } = {}): PostInput {
  const body = objectInput(value);
  const domainId = body.domainId ?? 'hair';
  if (typeof domainId !== 'string' || !feedDomainIds.has(domainId)) throw new ContentValidationError('This content domain is not available yet.');
  const narrationVisibility = body.narrationVisibility ?? 'public';
  if (narrationVisibility !== 'public' && narrationVisibility !== 'private') {
    throw new ContentValidationError('Choose public or private narration.');
  }
  const mediaIds = idList(body.mediaIds, 'Post media', 1, options.managed ? 20 : 4);
  const narrationId = options.managed && (body.narrationId === undefined || body.narrationId === null || body.narrationId === '')
    ? null : uuidInput(body.narrationId, 'Narration');
  if (narrationId && mediaIds.includes(narrationId)) throw new ContentValidationError('Use a separate audio recording for narration.');
  if (body.rightsConfirmed !== true) throw new ContentValidationError('Confirm that you have permission to publish this media and recording.');
  return {
    clientRequestId: textInput(body.clientRequestId, 'Submission reference', 128),
    collectionId: body.collectionId === undefined || body.collectionId === null || body.collectionId === '' ? null : uuidInput(body.collectionId, 'Collection'),
    domainId,
    placeId: uuidInput(body.placeId, 'Locality'),
    mediaIds,
    narrationId,
    narrationVisibility,
    caption: textInput(body.caption, 'Caption', 3000, false),
    privateContext: textInput(body.privateContext, 'Additional context', 20000, false),
    rightsConfirmed: true,
    mediaDescriptions: mediaDescriptionsInput(body.mediaDescriptions, mediaIds),
    hashtags: hashtagsInput(body.hashtags),
    details: postDetailsInput(body),
    publishedAt: publishedAtInput(body.publishedAt, Boolean(options.managed), options.now ?? new Date()),
  };
}

function mediaDescriptionsInput(value: unknown, mediaIds: string[]): Record<string, string> {
  if (value === undefined || value === null) return {};
  const body = objectInput(value);
  const descriptions: Record<string, string> = {};
  for (const [id, text] of Object.entries(body)) {
    if (!mediaIds.includes(id)) throw new ContentValidationError('Describe only the photos and videos in this post.');
    const description = textInput(text, 'Media description', 1000, false);
    if (description) descriptions[id] = description;
  }
  return descriptions;
}

export function hashtagsInput(value: unknown): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > 30) throw new ContentValidationError('Add up to 30 hashtags.');
  const tags: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') throw new ContentValidationError('Hashtags must be text.');
    const tag = item.trim().replace(/^#/u, '');
    if (!/^[\p{L}\p{N}_]{1,40}$/u.test(tag)) throw new ContentValidationError('A hashtag uses letters, numbers or underscores, up to 40 characters.');
    if (!tags.some(existing => existing.toLowerCase() === tag.toLowerCase())) tags.push(tag);
  }
  return tags;
}

function publishedAtInput(value: unknown, managed: boolean, now: Date): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (!managed) throw new ContentValidationError('Only Matlao-managed accounts can set an original publication date.');
  if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) throw new ContentValidationError('Give the original publication date as a date and time.');
  const date = new Date(value);
  if (date.getTime() > now.getTime() + CLOCK_SKEW_MS) throw new ContentValidationError('The original publication date cannot be in the future.');
  if (date.getTime() < oldestBackdate(now).getTime()) throw new ContentValidationError('The original publication date must be within the last 10 months.');
  return (date.getTime() > now.getTime() ? now : date).toISOString();
}

export class DraftConflictError extends Error {
  readonly code = 'draft_conflict';
  readonly draft: Record<string, unknown> | null;
  constructor(draft: Record<string, unknown> | null) {
    super('This draft was saved in another tab. Choose which version to keep.');
    this.name = 'DraftConflictError';
    this.draft = draft;
  }
}

export interface DraftInput {
  expectedGeneration: string | null;
  expectedVersion: number;
  caption: string;
  privateContext: string;
  mediaIds: string[];
  narrationId: string | null;
  narrationVisibility: NarrationVisibility;
  collectionId: string | null;
  placeId: string | null;
  details: DraftDetails;
}

export interface DraftRevision {
  expectedGeneration: string;
  expectedVersion: number;
}

export function parseDraftInput(value: unknown, options: { managed?: boolean } = {}): DraftInput {
  const body = objectInput(value);
  if ('rightsConfirmed' in body || 'rights' in body) {
    throw new ContentValidationError('Permission is confirmed when you submit, not stored in the draft.');
  }
  const rawGeneration = body.expectedGeneration;
  const expectedGeneration = rawGeneration === null || rawGeneration === undefined ? null : uuidInput(rawGeneration, 'Draft');
  const expected = body.expectedVersion;
  if (typeof expected !== 'number' || !Number.isInteger(expected) || expected < 0 || expected > 1_000_000) {
    throw new ContentValidationError('The draft version is invalid.');
  }
  const narrationVisibility = body.narrationVisibility ?? 'public';
  if (narrationVisibility !== 'public' && narrationVisibility !== 'private') {
    throw new ContentValidationError('Choose public or private narration.');
  }
  const mediaIds = body.mediaIds === undefined ? [] : idList(body.mediaIds, 'Post media', 0, options.managed ? 20 : 4);
  const narrationId = body.narrationId ? uuidInput(body.narrationId, 'Narration') : null;
  if (narrationId && mediaIds.includes(narrationId)) throw new ContentValidationError('Use a separate audio recording for narration.');
  return {
    expectedGeneration,
    expectedVersion: expected,
    caption: textInput(body.caption, 'Caption', 5000, false),
    privateContext: textInput(body.privateContext, 'Additional context', 20000, false),
    mediaIds,
    narrationId,
    narrationVisibility,
    collectionId: body.collectionId ? uuidInput(body.collectionId, 'Collection') : null,
    placeId: body.placeId ? uuidInput(body.placeId, 'Locality') : null,
    details: draftDetailsInput(body, mediaIds),
  };
}

export function parseDraftRevision(value: unknown): DraftRevision {
  const body = objectInput(value);
  const expected = body.expectedVersion;
  if (typeof expected !== 'number' || !Number.isInteger(expected) || expected < 1 || expected > 1_000_000) {
    throw new ContentValidationError('The draft version is invalid.');
  }
  return { expectedGeneration: uuidInput(body.expectedGeneration, 'Draft'), expectedVersion: expected };
}

export function fingerprint(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

export function minimumNarrationSeconds(plan: string): number {
  return plan === 'Ultra' ? 30 : 60;
}

export function mayKeepNarrationPrivate(plan: string): boolean {
  return PRIVATE_PLANS.has(plan);
}

export function validatePostAssets(input: PostInput, plan: string, assets: AssetEvidence[]): void {
  if (input.narrationVisibility === 'private' && !mayKeepNarrationPrivate(plan)) {
    throw new ContentValidationError('Private narration is available on Pro, Max and Ultra.');
  }
  const byId = new Map(assets.map((asset) => [asset.id, asset]));
  for (const id of input.mediaIds) {
    const asset = byId.get(id);
    if (!asset || !['image', 'video'].includes(asset.kind)) {
      throw new ContentValidationError('Choose images or videos from your current account library.');
    }
    if (asset.status === 'deleted') throw new ContentValidationError('A selected file was deleted from your library. Choose another file.');
    if (asset.status === 'failed') throw new ContentValidationError('A selected file failed processing. Upload it again before submitting.');
  }
  if (input.narrationId === null) return; // Managed accounts only; parsePostInput enforces that.
  const narration = byId.get(input.narrationId);
  if (!narration || narration.kind !== 'audio') {
    throw new ContentValidationError('Choose a separate audio recording from your current account library.');
  }
  if (narration.status === 'deleted') throw new ContentValidationError('This narration was deleted from your library. Record a new narration for this post.');
  if (narration.status === 'failed') throw new ContentValidationError('Narration processing failed. Upload the recording again.');
  if (narration.status === 'ready') {
    const duration = narration.duration_seconds === null ? Number.NaN : Number(narration.duration_seconds);
    if (!Number.isFinite(duration) || duration < minimumNarrationSeconds(plan)) {
      throw new ContentValidationError(`Narration must contain at least ${minimumNarrationSeconds(plan)} seconds of decoded audio.`);
    }
  }
  // Pending/uploaded files are validated again by the durable publication worker.
}

export function parseOfferingInput(value: unknown): OfferingInput {
  const body = objectInput(value);
  if (body.homeVisits && body.kind !== 'service') throw new ContentValidationError('Only a service has home visits.');
  if (body.kind !== 'product' && body.kind !== 'service') throw new ContentValidationError('Choose product or service.');
  const placeId = uuidInput(body.placeId, 'Locality');
  const serviceAreaIds = body.kind === 'service'
    ? idList(body.serviceAreaIds ?? [placeId], 'Service operating areas', 1, 20)
    : [];
  if (body.kind === 'service' && !serviceAreaIds.includes(placeId)) {
    throw new ContentValidationError('The primary locality must be one of the service operating areas.');
  }
  const imageIds = idList(body.imageIds, 'Offering images', 1, 8);
  const videoId = body.videoId ? uuidInput(body.videoId, 'Offering video') : null;
  if (videoId && imageIds.includes(videoId)) throw new ContentValidationError('An offering video cannot replace its required image.');
  return {
    clientRequestId: textInput(body.clientRequestId, 'Offering reference', 128),
    kind: body.kind,
    name: textInput(body.name, 'Offering name', 160),
    description: textInput(body.description, 'Description', 12000),
    placeId,
    serviceAreaIds,
    imageIds,
    videoId,
    ...parseOfferingTerms(body, body.kind),
    ...(body.homeVisits === true ? { homeVisits: true } : {}),
  };
}

export function validateOfferingAssets(input: OfferingInput, plan: string, assets: AssetEvidence[]): void {
  if (input.kind === 'service' && !SERVICE_PLANS.has(plan)) {
    throw new ContentValidationError('Basic or above is required to add a service.');
  }
  if (input.videoId && !PRIVATE_PLANS.has(plan)) throw new ContentValidationError('Offering videos require Pro or above.');
  const byId = new Map(assets.map((asset) => [asset.id, asset]));
  for (const id of input.imageIds) {
    const asset = byId.get(id);
    if (!asset || asset.kind !== 'image' || asset.status !== 'ready') {
      throw new ContentValidationError('At least one processed image is required. All selected offering images must be ready in your library.');
    }
  }
  if (input.videoId) {
    const video = byId.get(input.videoId);
    if (!video || video.kind !== 'video' || video.status !== 'ready') {
      throw new ContentValidationError('Choose a processed video from your current account library.');
    }
  }
}

export interface FeedCursor { createdAt: string; id: string }

export function parseCursor(value: unknown): FeedCursor | null {
  if (value === undefined || value === '') return null;
  if (typeof value !== 'string' || value.length > 300 || !/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new ContentValidationError('The feed cursor is invalid.');
  }
  try {
    const parsed = JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as Record<string, unknown>;
    if (typeof parsed.createdAt !== 'string' || !Number.isFinite(Date.parse(parsed.createdAt))) throw new Error('date');
    return { createdAt: new Date(parsed.createdAt).toISOString(), id: uuidInput(parsed.id, 'Cursor') };
  } catch {
    throw new ContentValidationError('The feed cursor is invalid.');
  }
}

/**
 * Lists ordered by an aggregate (people and collections by their latest post) page by
 * position. Positions are bounded, so a cursor cannot ask for an unbounded scan.
 */
export const MAX_LIST_OFFSET = 2000;
export function encodeOffsetCursor(offset: number): string {
  return Buffer.from(JSON.stringify({ offset })).toString('base64url');
}
export function parseOffsetCursor(value: unknown): number {
  if (value === undefined || value === '') return 0;
  try {
    if (typeof value !== 'string' || value.length > 100) throw new Error();
    const offset = (JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as { offset?: unknown }).offset;
    if (typeof offset !== 'number' || !Number.isSafeInteger(offset) || offset < 0 || offset > MAX_LIST_OFFSET) throw new Error();
    return offset;
  } catch { throw new ContentValidationError('This page link is no longer valid. Start from the beginning.'); }
}

export function encodeCursor(createdAt: Date | string, id: string): string {
  return Buffer.from(JSON.stringify({ createdAt: new Date(createdAt).toISOString(), id })).toString('base64url');
}

export function parseLimit(value: unknown, maximum = 50): number {
  if (value === undefined || value === '') return 20;
  if (typeof value !== 'string' || !/^\d+$/.test(value)) throw new ContentValidationError('Page size must be a whole number.');
  const limit = Number(value);
  if (limit < 1 || limit > maximum) throw new ContentValidationError(`Page size must be between 1 and ${maximum}.`);
  return limit;
}

export const INCOMING_FOLLOW_MINIMUM = 20;
export const FOLLOW_GRACE_HOURS = 72;
/** Says why, how far they are and, only when it is so, that they have been told (EA-308). */
export function incomingFollowMessage(followed: number, told: boolean): string {
  return `This member can receive new followers after following ${INCOMING_FOLLOW_MINIMUM} people. They are at ${followed}.${told ? ' We’ve told them someone wants to follow.' : ''}`;
}

export type FeedModeName = 'discover' | 'following' | 'surprise';

export function parseFeedMode(value: unknown): FeedModeName | null {
  if (value === undefined || value === '') return null;
  if (value === 'discover' || value === 'following' || value === 'surprise') return value;
  throw new ContentValidationError('Choose For you, Following or Surprise me.');
}

export function parseFeedSeed(value: unknown): number {
  if (value === undefined || value === '') return 1;
  if (typeof value !== 'string' || !/^\d+$/.test(value)) throw new ContentValidationError('The surprise seed is invalid.');
  const seed = Number(value);
  if (!Number.isInteger(seed) || seed < 0 || seed > 2147483647) throw new ContentValidationError('The surprise seed is invalid.');
  return seed;
}

export function parseOptionalTag(value: unknown): string {
  if (value === undefined || value === '') return '';
  const tag = textInput(value, 'Hashtag', 64, false).replace(/^#/, '').toLocaleLowerCase();
  if (tag && !/^[\p{L}\p{M}\p{N}_]+$/u.test(tag)) throw new ContentValidationError('That hashtag is not valid.');
  return tag;
}

export function parseFeedStyle(value: unknown): string {
  if (value === undefined || value === '') return '';
  const style = textInput(value, 'Style', 80, false).trim();
  if (!style || style.toLowerCase() === 'all styles') return '';
  // Links may write a style in any case. An unknown style stays as written and finds nothing.
  return STYLE_CATEGORIES.find((name) => name.toLowerCase() === style.toLowerCase()) ?? style;
}

/** ?maxPrice= in cedis and ?home=1: the price and home-visit filters of a search (M-173). */
export function parseOfferTerms(query: Record<string, unknown>): { maxPriceMinor: number | null; homeVisits: boolean } {
  const price = query.maxPrice === undefined || query.maxPrice === '' ? null : Number(query.maxPrice);
  if (price !== null && !(price > 0 && price <= 1_000_000)) throw new ContentValidationError('Enter the highest price as a number in cedis, like 300.');
  return { maxPriceMinor: price === null ? null : Math.round(price * 100), homeVisits: query.home === '1' };
}

const feedDomainIds = new Set([
  'hair', 'tailoring', 'nails', 'makeup', 'event-styling', 'cakes', 'photo-video',
  'interior-styling', 'furniture', 'architecture', 'interior-finishes', 'outdoor-fabrication',
  'gifts', 'occasion-design', 'brand-design', 'catering', 'accessories', 'commercial-spaces',
  'experiences', 'technology',
]);

/** Feed filtering can name a reference domain. Publishing those domains stays closed. */
export function parseFeedDomain(value: unknown): string {
  if (value === undefined || value === '' || value === 'hair') return 'hair';
  if (value === 'all') return 'all';
  if (typeof value === 'string' && feedDomainIds.has(value)) return value;
  throw new ContentValidationError('This content domain is not available yet.');
}

export interface RankAnchor {
  id: string;
  publishedAt: number;
  score: number;
  draw: number;
}

export interface RankCursor {
  v: 2;
  viewer: string | null;
  mode: FeedModeName;
  seed: number;
  authorId: string | null;
  placeId: string | null;
  tag: string;
  domainId: string;
  style: string;
  anchor: RankAnchor;
}

export function encodeRankCursor(cursor: RankCursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString('base64url');
}

/** The scores a For you post can have, so a cursor carrying anything else is refused. */
export const FEED_SCORES = [0, 2, 3, 5] as const;
export type FeedScore = typeof FEED_SCORES[number];

export function parseRankCursor(value: unknown): RankCursor | null {
  if (value === undefined || value === '') return null;
  if (typeof value !== 'string' || value.length > 1400 || !/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new ContentValidationError('The feed cursor is invalid.');
  }
  try {
    const parsed = JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as Record<string, unknown>;
    if (parsed.v !== 2 || 'rankOffset' in parsed) throw new Error('version');
    const mode = parseFeedMode(parsed.mode);
    if (!mode) throw new Error('mode');
    if (typeof parsed.seed !== 'number' || !Number.isInteger(parsed.seed) || parsed.seed < 0 || parsed.seed > 2147483647) throw new Error('seed');
    const viewer = parsed.viewer === null ? null : uuidInput(parsed.viewer, 'Cursor');
    const authorId = parsed.authorId === null ? null : uuidInput(parsed.authorId, 'Cursor');
    const placeId = parsed.placeId === null ? null : uuidInput(parsed.placeId, 'Cursor');
    if (typeof parsed.tag !== 'string' || typeof parsed.style !== 'string') throw new Error('text');
    if (parsed.tag.length > 64 || parsed.style.length > 80) throw new Error('length');
    if (parsed.tag && !/^[\p{L}\p{M}\p{N}_]+$/u.test(parsed.tag)) throw new Error('tag');
    if (typeof parsed.domainId !== 'string' || (parsed.domainId !== 'all' && !feedDomainIds.has(parsed.domainId))) throw new Error('domain');
    const anchor = parsed.anchor;
    if (!anchor || typeof anchor !== 'object' || Array.isArray(anchor)) throw new Error('anchor');
    const key = anchor as Record<string, unknown>;
    const id = uuidInput(key.id, 'Cursor');
    if (typeof key.publishedAt !== 'number' || !Number.isSafeInteger(key.publishedAt) || key.publishedAt < 0) throw new Error('time');
    const score = FEED_SCORES.find((value) => value === key.score);
    if (score === undefined) throw new Error('score');
    if (typeof key.draw !== 'number' || !Number.isInteger(key.draw) || key.draw < 0 || key.draw > 4294967295) throw new Error('draw');
    return {
      v: 2, viewer, mode, seed: parsed.seed, authorId, placeId,
      tag: parsed.tag, domainId: parsed.domainId, style: parsed.style,
      anchor: { id, publishedAt: key.publishedAt, score, draw: key.draw },
    };
  } catch (error) {
    if (error instanceof ContentValidationError) throw error;
    throw new ContentValidationError('The feed cursor is invalid.');
  }
}

// M-109: more reserved words, and nothing starting with "matlao" except on curated accounts.
const reservedHandles = new Set(['account', 'admin', 'admins', 'administrator', 'api', 'explore', 'help', 'helpdesk', 'matlao', 'me', 'moderator',
  'moderators', 'official', 'root', 'security', 'staff', 'support', 'system', 'team']);

/**
 * Public biography length for the account's current plan. Admin > Plans sets it
 * (allowance bioCharacters, M-052); without a stored value the defaults apply:
 * Free and Basic zero, Plus and Pro 3,000, Max and Ultra 5,000.
 */
export function biographyLimit(plan: string, limit?: number) {
  if (limit !== undefined) return limit;
  if (plan === 'Max' || plan === 'Ultra') return 5000;
  if (plan === 'Plus' || plan === 'Pro') return 3000;
  return 0;
}

export function publicBiography(source: string, plan: string, limit?: number) {
  return Array.from(source).slice(0, biographyLimit(plan, limit)).join('');
}

export function linksAllowed(plan: string) {
  return plan === 'Max' || plan === 'Ultra';
}

export type BiographyPart = { text: string; href?: string };

/** Website addresses become links only on Max and Ultra, and only as http(s) URLs. */
export function biographyParts(source: string, plan: string, limit?: number): BiographyPart[] {
  const visible = publicBiography(source, plan, limit);
  if (!visible) return [];
  if (!linksAllowed(plan)) return [{ text: visible }];
  const result: BiographyPart[] = [];
  let end = 0;
  for (const match of visible.matchAll(/\bhttps?:\/\/[^\s<>"']+/gi)) {
    let candidate = match[0].replace(/[.,!?;:]+$/, '');
    if (candidate.endsWith(')') && (candidate.match(/\)/g)?.length ?? 0) > (candidate.match(/\(/g)?.length ?? 0)) {
      candidate = candidate.slice(0, -1);
    }
    let url: URL;
    try { url = new URL(candidate); } catch { continue; }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') continue;
    if (!url.hostname || url.username || url.password || /[\\\u0000-\u001f\u007f]/.test(candidate)) continue;
    const start = match.index ?? 0;
    if (start > end) result.push({ text: visible.slice(end, start) });
    result.push({ text: candidate, href: url.href });
    end = start + candidate.length;
  }
  if (end < visible.length) result.push({ text: visible.slice(end) });
  return result.length ? result : [{ text: visible }];
}

export function parseHandle(value: unknown, options: { curated?: boolean } = {}): string | null {
  if (value === null || value === '') return null;
  if (typeof value !== 'string') throw new ContentValidationError('Choose a handle made of letters, numbers and underscores.');
  const handle = value.trim().replace(/^@/, '').toLowerCase();
  if (reservedHandles.has(handle)) throw new ContentValidationError('That handle is kept for Matlao. Choose another one.');
  if (!/^[a-z][a-z0-9_]{2,29}$/.test(handle)) {
    throw new ContentValidationError('Choose a handle of 3–30 characters, starting with a letter.');
  }
  if (handle.startsWith('matlao') && !options.curated) throw new ContentValidationError('Handles starting with “matlao” are kept for Matlao’s own accounts.');
  return handle;
}

/** Display name limits (M-109): 2–60 characters, one line, no control characters. */
export const DISPLAY_NAME_MAX = 60;
export const DISPLAY_NAME_DAYS = 14;
export function parseDisplayName(value: unknown, options: { curated?: boolean } = {}): string {
  if (typeof value !== 'string') throw new ContentValidationError('Write your name as text.');
  const name = value.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim();
  const length = Array.from(name).length;
  if (length < 2 || length > DISPLAY_NAME_MAX) throw new ContentValidationError(`Use a name of 2–${DISPLAY_NAME_MAX} characters.`);
  if (!/[\p{L}\p{N}]/u.test(name)) throw new ContentValidationError('Use a name with at least one letter or number.');
  if (!options.curated && /matlao/i.test(name.replace(/[^\p{L}]/gu, ''))) throw new ContentValidationError('Names with “Matlao” in them are kept for Matlao’s own accounts.');
  return name;
}

export type ProfilePatch = { displayName?: string; handle?: string | null; bio?: string; portraitAssetId?: string | null; /** The member agreed that this photo becomes public. */ makePortraitPublic?: boolean };
export function parseProfilePatch(value: unknown, options: { curated?: boolean } = {}): ProfilePatch {
  const source = objectInput(value);
  const patch: ProfilePatch = {};
  if ('displayName' in source) patch.displayName = parseDisplayName(source.displayName, options);
  if ('handle' in source) patch.handle = parseHandle(source.handle, options);
  if ('bio' in source) {
    if (typeof source.bio !== 'string') throw new ContentValidationError('Write the biography as text.');
    if (source.bio.length > 20000) throw new ContentValidationError('Keep your bio within the limit for your plan.');
    patch.bio = source.bio;
  }
  if ('portraitAssetId' in source) {
    patch.portraitAssetId = source.portraitAssetId === null || source.portraitAssetId === ''
      ? null
      : uuidInput(source.portraitAssetId, 'Portrait');
    if (source.makePortraitPublic === true) patch.makePortraitPublic = true;
  }
  if (!('displayName' in patch) && !('handle' in patch) && !('bio' in patch) && !('portraitAssetId' in patch)) {
    throw new ContentValidationError('Choose a profile detail to save.');
  }
  return patch;
}

/** v10 Studio fields (M-105). Every one is optional. */
export const STYLE_CATEGORIES = ['Braids', 'Natural', 'Cuts', 'Locs', 'Silk press', 'Colour', 'Wigs', 'Hair care'] as const;

/** PUT /api/me/interests: any of the styles, each once, in the list's own order (M-146). */
export function parseInterests(value: unknown): string[] {
  const chosen = objectInput(value).interests;
  if (!Array.isArray(chosen) || chosen.some((name) => !(STYLE_CATEGORIES as readonly unknown[]).includes(name))) {
    throw new ContentValidationError('Choose from the styles in the list.');
  }
  return STYLE_CATEGORIES.filter((name) => chosen.includes(name));
}

export type StylingCredit = { kind: 'self' } | { kind: 'other'; name: string };
/** The product or service shown in the post (M-220): the author's own, or one they recommend. */
export type AttachInput = { offeringId: string; paid: boolean };
/** `attach` is left out when nothing is chosen, so that earlier submissions keep their fingerprint. */
export type PostDetails = { title: string | null; styleCategory: string | null; stylingCredit: StylingCredit | null; transcript: string | null; attach?: AttachInput };
export type DraftDetails = PostDetails & { mediaDescriptions: Record<string, string> };

function optionalText(value: unknown, label: string, max: number) {
  if (value === undefined || value === null) return null;
  return textInput(value, label, max, false) || null;
}

export function postDetailsInput(body: Record<string, unknown>): PostDetails {
  const styleCategory = optionalText(body.styleCategory, 'Style category', 40);
  if (styleCategory && !(STYLE_CATEGORIES as readonly string[]).includes(styleCategory)) throw new ContentValidationError('Choose a style category from the list.');
  let stylingCredit: StylingCredit | null = null;
  if (body.stylingCredit !== undefined && body.stylingCredit !== null) {
    const credit = objectInput(body.stylingCredit);
    if (credit.kind === 'self') stylingCredit = { kind: 'self' };
    else if (credit.kind === 'other') {
      const name = optionalText(credit.name, 'Name to credit', 100);
      if (!name) throw new ContentValidationError('Enter a name for the credit or choose No credit.');
      stylingCredit = { kind: 'other', name };
    } else throw new ContentValidationError('Choose who to credit.');
  }
  const attach = body.attach === undefined || body.attach === null ? null : attachInput(body.attach);
  return { title: optionalText(body.title, 'Post title', 100), styleCategory, stylingCredit, transcript: optionalText(body.transcript, 'Transcript', 16000), ...(attach ? { attach } : {}) };
}

export function attachInput(value: unknown): AttachInput {
  const body = objectInput(value);
  if (body.paid !== undefined && typeof body.paid !== 'boolean') throw new ContentValidationError('Say whether you are paid or given something for this.');
  return { offeringId: uuidInput(body.offeringId, 'Offering'), paid: body.paid === true };
}

/** A draft keeps unfinished details: an unnamed "someone else" credit stays as typed. */
function draftDetailsInput(body: Record<string, unknown>, mediaIds: string[]): DraftDetails {
  const credit = body.stylingCredit === undefined || body.stylingCredit === null ? null : objectInput(body.stylingCredit);
  const loose = credit?.kind === 'other' ? { ...body, stylingCredit: null } : body;
  const details = postDetailsInput(loose);
  if (credit?.kind === 'other') details.stylingCredit = { kind: 'other', name: textInput(credit.name ?? '', 'Name to credit', 100, false) };
  const descriptions: Record<string, string> = {};
  if (body.mediaDescriptions !== undefined && body.mediaDescriptions !== null) {
    for (const [id, text] of Object.entries(objectInput(body.mediaDescriptions))) {
      if (!mediaIds.includes(id)) continue;
      const value = textInput(text, 'Media description', 1000, false);
      if (value) descriptions[id] = value;
    }
  }
  return { ...details, mediaDescriptions: descriptions };
}
