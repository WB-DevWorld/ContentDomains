import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  ContentValidationError, encodeCursor, parseOfferingTerms, encodeRankCursor, fingerprint, parseCursor, parseOfferingInput,
  naturalBackdate, parseDraftInput, parsePostInput, parseRankCursor, validateOfferingAssets, validatePostAssets,
} from '../src/content/content.policy.ts';

const collection = '11111111-1111-4111-8111-111111111111';
const place = '22222222-2222-4222-8222-222222222222';
const photo = '33333333-3333-4333-8333-333333333333';
const narration = '44444444-4444-4444-8444-444444444444';
const video = '55555555-5555-4555-8555-555555555555';
const post = parsePostInput({ clientRequestId: 'first-upload', collectionId: collection, domainId: 'hair', placeId: place, mediaIds: [photo], narrationId: narration, rightsConfirmed: true });
const assets = [
  { id: photo, kind: 'image', status: 'ready', duration_seconds: null },
  { id: narration, kind: 'audio', status: 'ready', duration_seconds: 60 },
];

test('Ultra30 seconds is a minimum and other plans require60 decoded seconds', () => {
  const short = assets.map((asset) => asset.id === narration ? { ...asset, duration_seconds: 30 } : asset);
  assert.doesNotThrow(() => validatePostAssets(post, 'Ultra', short));
  for (const plan of ['Free', 'Basic', 'Plus', 'Pro', 'Max']) {
    assert.throws(() => validatePostAssets(post, plan, short), ContentValidationError);
  }
  assert.doesNotThrow(() => validatePostAssets(post, 'Free', assets));
  assert.throws(() => validatePostAssets(post, 'Ultra', assets.map((asset) => asset.id === narration ? { ...asset, duration_seconds: 29.99 } : asset)), ContentValidationError);
});

test('ready audio requires trustworthy decoded duration; pending processing is not treated as publication', () => {
  for (const duration of [null, 'not-a-duration', 0]) {
    assert.throws(() => validatePostAssets(post, 'Free', assets.map((asset) => asset.id === narration ? { ...asset, duration_seconds: duration } : asset)), ContentValidationError);
  }
  assert.doesNotThrow(() => validatePostAssets(post, 'Free', assets.map((asset) => asset.id === narration ? { ...asset, status: 'processing', duration_seconds: null } : asset)));
});

test('private narration is Pro+ and never authorized by a client plan field', () => {
  const privatePost = parsePostInput({ ...post, narrationVisibility: 'private', plan: 'Ultra' });
  for (const plan of ['Free', 'Basic', 'Plus']) assert.throws(() => validatePostAssets(privatePost, plan, assets), ContentValidationError);
  for (const plan of ['Pro', 'Max', 'Ultra']) assert.doesNotThrow(() => validatePostAssets(privatePost, plan, assets));
});

test('media ownership evidence must include every selected asset and a distinct audio narration', () => {
  assert.throws(() => validatePostAssets(post, 'Pro', [assets[0]!]), ContentValidationError);
  assert.throws(() => validatePostAssets(post, 'Pro', assets.map((asset) => asset.id === narration ? { ...asset, kind: 'video' } : asset)), ContentValidationError);
  assert.throws(() => parsePostInput({ ...post, mediaIds: [photo, photo] }), ContentValidationError);
  assert.throws(() => parsePostInput({ ...post, narrationId: photo }), ContentValidationError);
  assert.throws(() => parsePostInput({ ...post, placeId: 'Accra' }), ContentValidationError);
  assert.throws(() => parsePostInput({ ...post, rightsConfirmed: false }), ContentValidationError);
  assert.throws(() => parsePostInput({ ...post, rightsConfirmed: undefined }), ContentValidationError);
});

test('the idempotency fingerprint changes when private context or visibility changes', () => {
  assert.equal(fingerprint(parsePostInput(post)), fingerprint(post));
  assert.notEqual(fingerprint(post), fingerprint({ ...post, privateContext: 'New source detail' }));
  assert.notEqual(fingerprint(post), fingerprint({ ...post, narrationVisibility: 'private' }));
});

test('Free may list services (M-131), every offering needs images, and listing video requires Pro+', () => {
  const product = parseOfferingInput({ clientRequestId: 'offer-one', kind: 'product', name: 'Hair comb', description: 'A reusable comb.', placeId: place, imageIds: [photo] });
  assert.throws(() => parseOfferingInput({ ...product, kind: 'service', serviceAreaIds: [place] }), /price of this service/);
  const service = parseOfferingInput({ ...product, kind: 'service', serviceAreaIds: [place], priceMinor: 30000 });
  assert.doesNotThrow(() => validateOfferingAssets(product, 'Free', assets));
  assert.doesNotThrow(() => validateOfferingAssets(service, 'Free', assets));
  assert.doesNotThrow(() => validateOfferingAssets(service, 'Basic', assets));
  assert.throws(() => parseOfferingInput({ ...product, imageIds: [], videoId: video }), ContentValidationError);
  const withVideo = parseOfferingInput({ ...product, videoId: video });
  const videoAssets = [...assets, { id: video, kind: 'video', status: 'ready', duration_seconds: 45 }];
  assert.throws(() => validateOfferingAssets(withVideo, 'Plus', videoAssets), ContentValidationError);
  assert.doesNotThrow(() => validateOfferingAssets(withVideo, 'Pro', videoAssets));
});

test('service primary locality cannot be omitted from declared operating areas', () => {
  assert.throws(() => parseOfferingInput({ clientRequestId: 'offer-two', kind: 'service', name: 'Braiding', description: 'Braiding service.', placeId: place, serviceAreaIds: [collection], imageIds: [photo], priceMinor: 30000 }), ContentValidationError);
});

test('feed cursor rejects malformed state and preserves stable ordering information', () => {
  const createdAt = '2026-12-09T12:00:00.000Z';
  assert.deepEqual(parseCursor(encodeCursor(createdAt, photo)), { createdAt, id: photo });
  assert.equal(parseCursor(undefined), null);
  assert.throws(() => parseCursor('not valid!'), ContentValidationError);
  assert.throws(() => parseCursor(Buffer.from(JSON.stringify({ createdAt: 'invalid', id: photo })).toString('base64url')), ContentValidationError);
  const ranked = encodeRankCursor({
    v: 2, viewer: photo, mode: 'discover', seed: 11, authorId: null, placeId: null,
    tag: 'locs', domainId: 'hair', style: '', anchor: { id: collection, publishedAt: 1, score: 2, draw: 0 },
  });
  assert.equal(parseRankCursor(ranked)?.anchor.id, collection);
  assert.equal(parseRankCursor(''), null);
  const legacy = Buffer.from(JSON.stringify({
    rankOffset: 12, mode: 'discover', seed: 11, authorId: null, placeId: null, tag: '', domainId: 'hair', style: '',
  })).toString('base64url');
  assert.throws(() => parseRankCursor(legacy), ContentValidationError);
  assert.throws(() => parseRankCursor(ranked.slice(0, -4) + '$$$$'), ContentValidationError);
});

test('curated original dates stay within 10 months, and seeded dates fall between 10 months and 2 weeks ago', () => {
  const now = new Date('2026-12-11T19:54:00Z');
  const at = (publishedAt: string, managed = true) => parsePostInput({ ...post, publishedAt }, { managed, now }).publishedAt;
  assert.equal(at('2026-12-11T19:54:00Z'), '2026-12-11T19:54:00.000Z');
  assert.equal(at('2026-12-11T19:55:00Z'), '2026-12-11T19:54:00.000Z', 'a slightly fast clock is read as now');
  assert.equal(at('2026-02-11T19:54:00Z'), '2026-02-11T19:54:00.000Z');
  assert.throws(() => at('2026-02-11T19:53:00Z'), /last 10 months/);
  assert.throws(() => at('2026-12-11T20:30:00Z'), /future/);
  assert.throws(() => at('2026-06-01T10:00:00Z', false), /Matlao-managed/);
  const newest = now.getTime() - 14 * 86_400_000;
  const oldest = new Date('2026-02-11T19:54:00Z').getTime();
  for (const value of [0, 0.25, 0.5, 0.999999]) {
    const date = naturalBackdate(now, () => value).getTime();
    assert.ok(date >= oldest && date <= newest, `seeded date ${new Date(date).toISOString()} is within the window`);
  }
});

test('a managed account can save a draft with as many items as it can post (M-076)', () => {
  const ids = Array.from({ length: 6 }, (_, index) => `00000000-0000-4000-8000-00000000000${index}`);
  assert.throws(() => parseDraftInput({ expectedVersion: 0, mediaIds: ids }), /Post media must contain 0–4 items/);
  assert.equal(parseDraftInput({ expectedVersion: 0, mediaIds: ids }, { managed: true }).mediaIds.length, 6);
});

test('offering price is optional for products and required for services (M-081, M-133), whole minor units, and duration is for services only', () => {
  assert.throws(() => parseOfferingTerms({}, 'service'), /price of this service/);
  assert.throws(() => parseOfferingTerms({ priceMinor: 0 }, 'service'), /price of this service/);
  assert.deepEqual(parseOfferingTerms({}, 'product'), { priceMinor: null, priceCurrency: null, durationMinutes: null });
  assert.deepEqual(parseOfferingTerms({ priceMinor: 32000, durationMinutes: 240 }, 'service'), { priceMinor: 32000, priceCurrency: 'GHS', durationMinutes: 240 });
  assert.deepEqual(parseOfferingTerms({ priceMinor: 4550, priceCurrency: 'ghs' }, 'product'), { priceMinor: 4550, priceCurrency: 'GHS', durationMinutes: null });
  assert.throws(() => parseOfferingTerms({ priceMinor: 12.5 }, 'product'), ContentValidationError);
  assert.throws(() => parseOfferingTerms({ priceMinor: -1 }, 'product'), ContentValidationError);
  assert.throws(() => parseOfferingTerms({ durationMinutes: 60 }, 'product'), ContentValidationError);
  assert.throws(() => parseOfferingTerms({ durationMinutes: 3 }, 'service'), ContentValidationError);
});

test('place keys match the 0055 trigger and the catalogue build script (M-088)', async () => {
  const { placeKey, FOLD_FROM, FOLD_TO, FOLD_DROP } = await import('../dist/content/place-key.js');
  const sql = await readFile(new URL('../migrations/0055_places_catalogue.sql', import.meta.url), 'utf8');
  assert.ok(sql.includes(`fold_from constant text := '${FOLD_FROM}${FOLD_DROP}'`));
  assert.ok(sql.includes(`fold_to constant text := '${FOLD_TO}'`));
  const script = await import('../scripts/build-places-seed.mjs');
  assert.equal(script.FOLD_FROM, FOLD_FROM);
  assert.equal(script.FOLD_TO, FOLD_TO);
  assert.equal(script.FOLD_DROP, FOLD_DROP);
  assert.equal(script.placeKey('Ọ̀yọ́ East-Legon'), placeKey('Ọ̀yọ́ East-Legon'));
  assert.equal(placeKey('  Côte-d’Ivoire '), 'cote d ivoire');
  assert.equal(placeKey('ƆSU'), 'osu');
  assert.equal(placeKey('Ọ̀yọ́'), 'oyo');
});
