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
  collectionId: string;
  domainId: 'hair';
  placeId: string;
  mediaIds: string[];
  narrationId: string;
  narrationVisibility: NarrationVisibility;
  caption: string;
  privateContext: string;
  rightsConfirmed: true;
  allowPublicNarrationReuse: boolean;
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
}

export interface AssetEvidence {
  id: string;
  kind: string;
  status: string;
  duration_seconds: string | number | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PRIVATE_PLANS = new Set(['Pro', 'Max', 'Ultra']);
const SERVICE_PLANS = new Set(['Basic', 'Plus', 'Pro', 'Max', 'Ultra']);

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

export function parsePostInput(value: unknown): PostInput {
  const body = objectInput(value);
  const domainId = body.domainId ?? 'hair';
  if (domainId !== 'hair') throw new ContentValidationError('This content domain is not available yet.');
  const narrationVisibility = body.narrationVisibility ?? 'public';
  if (narrationVisibility !== 'public' && narrationVisibility !== 'private') {
    throw new ContentValidationError('Choose public or private narration.');
  }
  const mediaIds = idList(body.mediaIds, 'Post media', 1, 4);
  const narrationId = uuidInput(body.narrationId, 'Narration');
  if (mediaIds.includes(narrationId)) throw new ContentValidationError('Use a separate audio recording for narration.');
  if (body.rightsConfirmed !== true) throw new ContentValidationError('Confirm that you have permission to publish this media and recording.');
  return {
    clientRequestId: textInput(body.clientRequestId, 'Submission reference', 128),
    collectionId: uuidInput(body.collectionId, 'Collection'),
    domainId,
    placeId: uuidInput(body.placeId, 'Locality'),
    mediaIds,
    narrationId,
    narrationVisibility,
    caption: textInput(body.caption, 'Caption', 3000, false),
    privateContext: textInput(body.privateContext, 'Additional context', 20000, false),
    rightsConfirmed: true,
    allowPublicNarrationReuse: body.allowPublicNarrationReuse === true,
  };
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
    if (asset.status === 'failed') throw new ContentValidationError('A selected file failed processing. Upload it again before submitting.');
  }
  const narration = byId.get(input.narrationId);
  if (!narration || narration.kind !== 'audio') {
    throw new ContentValidationError('Choose a separate audio recording from your current account library.');
  }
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
