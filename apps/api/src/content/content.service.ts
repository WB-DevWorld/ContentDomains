import { ConflictException, Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database.js';
import type { SqlClient } from '../database.js';
import {
  ContentValidationError, countryCodeInput, encodeCursor, fingerprint, objectInput,
  parseCursor, parseLimit, parseOfferingInput, parsePostInput, textInput, uuidInput,
  validateOfferingAssets, validatePostAssets,
} from './content.policy.js';
import type { AssetEvidence } from './content.policy.js';
import { requireDifferentServiceAreas } from './content.attachment-policy.js';

export interface ActingAccount {
  identityId: string;
  accountId: string;
  plan: string;
  displayName: string;
}

interface PlaceRow {
  id: string; name: string; parent_name: string | null; region_name: string | null; country_code: string;
}
interface AssetRow extends AssetEvidence {
  content_type: string; byte_length: string | number;
}
interface PostRow {
  id: string; account_id: string; collection_id: string; domain_id: string; place_id: string;
  caption: string; private_context: string; narration_asset_id: string;
  narration_visibility: 'public' | 'private'; narration_transcript: string | null;
  article: string | null; article_origin?: 'human_reviewed' | 'ai_assisted' | null; status: string; processing_message: string | null;
  created_at: Date | string; published_at: Date | string | null; updated_at: Date | string;
  display_name: string; collection_name: string; place_name: string;
  parent_name: string | null; region_name: string | null; country_code: string;
}
interface OfferingRow {
  id: string; account_id: string; kind: 'product' | 'service'; name: string; description: string;
  place_id: string; status: string; version: number; created_at: Date | string;
  display_name: string; place_name: string; parent_name: string | null;
  region_name: string | null; country_code: string; owner_plan: string;
}
interface EnquiryRow {
  id: string; sender_account_id: string; recipient_account_id: string; offering_id: string;
  post_id: string | null; offering_snapshot: Record<string, unknown>; status: string;
  created_at: Date | string; updated_at: Date | string;
  sender_name: string; recipient_name: string;
}

const POST_SELECT = `SELECT p.*, a.display_name, c.name AS collection_name,
  l.name AS place_name, l.parent_name, l.region_name, l.country_code
  FROM posts p JOIN accounts a ON a.id=p.account_id
  JOIN collections c ON c.id=p.collection_id JOIN places l ON l.id=p.place_id`;
const OFFER_SELECT = `SELECT o.*, a.plan AS owner_plan, a.display_name, l.name AS place_name,
  l.parent_name, l.region_name, l.country_code
  FROM content_offerings o JOIN accounts a ON a.id=o.account_id JOIN places l ON l.id=o.place_id`;
const ENQUIRY_SELECT = `SELECT e.*, sender.display_name AS sender_name, recipient.display_name AS recipient_name
  FROM enquiries e JOIN accounts sender ON sender.id=e.sender_account_id
  JOIN accounts recipient ON recipient.id=e.recipient_account_id`;

function placeDto(row: PlaceRow) {
  return {
    id: row.id, name: row.name, parentName: row.parent_name ?? undefined,
    regionName: row.region_name ?? undefined, countryCode: row.country_code.trim(),
  };
}
function dateString(value: Date | string): string { return new Date(value).toISOString(); }

@Injectable()
export class ContentService {
  constructor(private readonly db: DatabaseService) {}

  async listCollections(account: ActingAccount) {
    const result = await this.db.query<{ id: string; name: string }>(
      'SELECT id,name FROM collections WHERE account_id=$1 ORDER BY lower(name),id', [account.accountId],
    );
    return { items: result.rows };
  }

  async createCollection(account: ActingAccount, value: unknown) {
    const name = textInput(objectInput(value).name, 'Collection name', 100);
    const inserted = await this.db.query<{ id: string; name: string }>(
      'INSERT INTO collections(id,account_id,name) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id,name',
      [randomUUID(), account.accountId, name],
    );
    const collection = inserted.rows[0] ?? (await this.db.query<{ id: string; name: string }>(
      'SELECT id,name FROM collections WHERE account_id=$1 AND lower(name)=lower($2)', [account.accountId, name],
    )).rows[0];
    return { collection };
  }

  async searchPlaces(query: Record<string, unknown>) {
    const q = textInput(query.q, 'Search', 120, false);
    const country = query.countryCode ? countryCodeInput(query.countryCode) : null;
    // Escape wildcard input: a literal % must not turn into an unbounded wildcard.
    const escaped = q.replace(/[\\%_]/g, '\\$&');
    const rows = await this.db.query<PlaceRow>(
      `SELECT id,name,parent_name,region_name,country_code FROM places
       WHERE status='approved' AND is_fine=true
         AND ($2::text IS NULL OR country_code=$2)
         AND (name ILIKE $1 OR EXISTS(SELECT 1 FROM unnest(aliases) AS alias WHERE alias ILIKE $1))
       ORDER BY CASE WHEN lower(name)=lower($3) THEN 0 ELSE 1 END,lower(name),id LIMIT 30`,
      [`%${escaped}%`, country, q],
    );
    return { items: rows.rows.map(placeDto) };
  }

  async requestPlace(account: ActingAccount, value: unknown) {
    const body = objectInput(value);
    const name = textInput(body.name, 'Area name', 160);
    const parentName = textInput(body.parentName, 'Parent town, city or district', 160);
    const countryCode = countryCodeInput(body.countryCode);
    const inserted = await this.db.query<{ id: string; status: string }>(
      `INSERT INTO place_requests(id,account_id,name,parent_name,country_code)
       VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING id,status`,
      [randomUUID(), account.accountId, name, parentName, countryCode],
    );
    const request = inserted.rows[0] ?? (await this.db.query<{ id: string; status: string }>(
      `SELECT id,status FROM place_requests WHERE account_id=$1 AND lower(name)=lower($2)
       AND lower(parent_name)=lower($3) AND country_code=$4 AND status='pending'`,
      [account.accountId, name, parentName, countryCode],
    )).rows[0];
    return { request: { ...request, name, parentName, countryCode } };
  }

  async createPost(account: ActingAccount, value: unknown) {
    const input = parsePostInput(value);
    const requestFingerprint = fingerprint(input);
    return this.db.transaction(async (client) => {
      // Serialize this account's idempotency and quota reservations, not the entire app.
      const locked = await client.query<{ plan: string }>('SELECT plan FROM accounts WHERE id=$1 FOR UPDATE', [account.accountId]);
      if (!locked.rows[0]) throw new NotFoundException('Account not found.');
      const plan = locked.rows[0].plan;
      const previous = await client.query<{ id: string; request_fingerprint: string }>(
        'SELECT id,request_fingerprint FROM posts WHERE account_id=$1 AND client_request_id=$2',
        [account.accountId, input.clientRequestId],
      );
      if (previous.rows[0]) {
        if (previous.rows[0].request_fingerprint !== requestFingerprint) throw new ConflictException('This submission reference was already used for different content.');
        return { post: await this.readPost(client, previous.rows[0].id, account.accountId) };
      }
      const collection = await client.query<{ id: string }>(
        'SELECT id FROM collections WHERE id=$1 AND account_id=$2 FOR SHARE', [input.collectionId, account.accountId],
      );
      if (!collection.rows[0]) throw new ContentValidationError('Choose a collection owned by your current account.');
      await this.requireApprovedPlaces(client, [input.placeId]);
      const assets = await this.ownedAssets(client, account.accountId, [...input.mediaIds, input.narrationId]);
      validatePostAssets(input, plan, assets);
      const priorUsage = await client.query<{ had_private: boolean; has_public: boolean }>(
        `SELECT coalesce(bool_or(narration_visibility='private'),false) AS had_private,
          coalesce(bool_or(narration_visibility='public' AND status IN ('processing','needs_review','published')),false) AS has_public
         FROM posts WHERE account_id=$1 AND narration_asset_id=$2`, [account.accountId, input.narrationId],
      );
      if (input.narrationVisibility === 'public' && priorUsage.rows[0]?.had_private && !input.allowPublicNarrationReuse) {
        throw new ContentValidationError(
          'This recording was previously used privately. Confirm that you want this same recording to become publicly playable, or choose another recording.',
          'public_narration_reuse_confirmation_required',
        );
      }
      if (input.narrationVisibility === 'private' && priorUsage.rows[0]?.has_public) {
        throw new ContentValidationError('This recording is already used in a public post or public submission. Choose a separate recording to keep this narration private.');
      }
      const videoCount = assets.filter((asset) => input.mediaIds.includes(asset.id) && asset.kind === 'video').length;
      if (videoCount && ['Free', 'Basic', 'Plus'].includes(plan)) {
        const used = await client.query<{ count: string }>(
          `SELECT count(*)::text AS count FROM post_media pm JOIN posts p ON p.id=pm.post_id
           JOIN media_assets m ON m.id=pm.asset_id
           WHERE p.account_id=$1 AND m.kind='video' AND p.status IN ('processing','needs_review','published','removed')
           AND p.created_at >= (date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')`,
          [account.accountId],
        );
        if (Number(used.rows[0]?.count ?? 0) + videoCount > 10) {
          throw new ContentValidationError('Your plan allows ten post video uses per month. Processing submissions reserve a use until they succeed or fail.');
        }
      }
      const id = randomUUID();
      await client.query(
        `INSERT INTO posts(id,account_id,client_request_id,request_fingerprint,collection_id,domain_id,place_id,
          caption,private_context,narration_asset_id,narration_visibility,rights_confirmed_by,allow_public_narration_reuse,status)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'processing')`,
        [id, account.accountId, input.clientRequestId, requestFingerprint, input.collectionId, input.domainId,
          input.placeId, input.caption, input.privateContext, input.narrationId, input.narrationVisibility, account.identityId, input.allowPublicNarrationReuse],
      );
      for (const [position, assetId] of input.mediaIds.entries()) {
        await client.query('INSERT INTO post_media(post_id,asset_id,position) VALUES($1,$2,$3)', [id, assetId, position]);
      }
      await client.query("INSERT INTO jobs(id,kind,payload) VALUES($1,'publish-post',$2::jsonb)", [randomUUID(), JSON.stringify({ postId: id })]);
      return { post: await this.readPost(client, id, account.accountId) };
    });
  }

  async listPosts(query: Record<string, unknown>, ownerAccountId?: string) {
    const cursor = parseCursor(query.cursor);
    const limit = parseLimit(query.limit);
    const placeId = query.placeId ? uuidInput(query.placeId, 'Locality') : null;
    if (query.domainId !== undefined && query.domainId !== 'hair') throw new ContentValidationError('This content domain is not available yet.');
    const rows = await this.db.query<PostRow>(
      `${POST_SELECT} WHERE ${ownerAccountId ? 'p.account_id=$1' : "p.status='published' AND $1::uuid IS NULL"}
       AND ($2::timestamptz IS NULL OR (p.created_at,p.id)<($2::timestamptz,$3::uuid))
       AND ($4::uuid IS NULL OR p.place_id=$4) AND p.domain_id='hair'
       ORDER BY p.created_at DESC,p.id DESC LIMIT $5`,
      [ownerAccountId ?? null, cursor?.createdAt ?? null, cursor?.id ?? null, placeId, limit + 1],
    );
    const selected = rows.rows.slice(0, limit);
    const items = await this.projectPosts(this.db, selected, ownerAccountId);
    const last = selected.at(-1);
    return { items, nextCursor: rows.rows.length > limit && last ? encodeCursor(last.created_at, last.id) : null };
  }

  async getPost(id: unknown, viewerAccountId?: string) {
    return { post: await this.readPost(this.db, uuidInput(id, 'Post'), viewerAccountId) };
  }

  async requireAccessiblePost(id: string, viewerAccountId?: string, publishedOnly = false) {
    const post = await this.db.query<{ id: string; account_id: string; status: string }>(
      'SELECT id,account_id,status FROM posts WHERE id=$1', [id],
    );
    const row = post.rows[0];
    if (!row || (row.status !== 'published' && (publishedOnly || row.account_id !== viewerAccountId))) {
      throw new NotFoundException('Post not found.');
    }
    return row;
  }

  private async readPost(client: SqlClient, id: string, viewerAccountId?: string) {
    const rows = await client.query<PostRow>(`${POST_SELECT} WHERE p.id=$1`, [id]);
    const post = rows.rows[0];
    if (!post || (post.status !== 'published' && post.account_id !== viewerAccountId)) throw new NotFoundException('Post not found.');
    return (await this.projectPosts(client, [post], viewerAccountId))[0];
  }

  private async projectPosts(client: SqlClient, posts: PostRow[], viewerAccountId?: string) {
    if (!posts.length) return [];
    const rows = await client.query<AssetRow & { post_id: string; position: number }>(
      `SELECT m.id,m.kind,m.status,m.content_type,m.byte_length,m.duration_seconds,pm.post_id,pm.position
       FROM post_media pm JOIN media_assets m ON m.id=pm.asset_id
       WHERE pm.post_id=ANY($1::uuid[]) ORDER BY pm.post_id,pm.position`, [posts.map((post) => post.id)],
    );
    // Never retrieve private narration assets for another account's public projection.
    const narrationIds = posts.filter((post) => post.narration_visibility === 'public' || post.account_id === viewerAccountId).map((post) => post.narration_asset_id);
    const narrations = narrationIds.length ? await client.query<AssetRow>(
      'SELECT id,kind,status,content_type,byte_length,duration_seconds FROM media_assets WHERE id=ANY($1::uuid[])', [narrationIds],
    ) : { rows: [] as AssetRow[] };
    const byNarration = new Map(narrations.rows.map((asset) => [asset.id, asset]));
    const ownOffers = await client.query<{ post_id: string; kind: 'product' | 'service' }>(
      `SELECT pa.post_id,o.kind FROM post_attachments pa JOIN posts p ON p.id=pa.post_id
       JOIN content_offerings o ON o.id=pa.offering_id JOIN accounts a ON a.id=o.account_id
       WHERE pa.post_id=ANY($1::uuid[]) AND pa.kind='own' AND pa.status='active' AND o.status='active'
       AND pa.provider_account_id=p.account_id AND o.account_id=p.account_id
       AND (o.kind='product' OR a.plan IN ('Basic','Plus','Pro','Max','Ultra'))`, [posts.map((post) => post.id)],
    );
    const ownOfferKind = new Map(ownOffers.rows.map((offer) => [offer.post_id, offer.kind]));
    return posts.map((post) => {
      const owner = post.account_id === viewerAccountId;
      const narration = byNarration.get(post.narration_asset_id);
      return {
        id: post.id, accountId: post.account_id, domainId: post.domain_id, status: post.status,
        caption: post.caption, createdAt: dateString(post.created_at),
        updatedAt: dateString(post.updated_at), publishedAt: post.published_at ? dateString(post.published_at) : null,
        author: { id: post.account_id, displayName: post.display_name },
        collection: { id: post.collection_id, name: post.collection_name },
        place: placeDto({ ...post, id: post.place_id, name: post.place_name }),
        media: rows.rows.filter((asset) => asset.post_id === post.id).map((asset) => this.assetDto(asset, post.id)),
        narrationVisibility: post.narration_visibility,
        ...(narration ? { narration: { ...this.assetDto(narration, post.id), transcript: post.narration_transcript ?? undefined } } : {}),
        ...(post.article ? { article: post.article } : {}),
        ...(post.article_origin ? { articleOrigin: post.article_origin } : {}),
        ...(ownOfferKind.has(post.id) ? { ownOfferingKind: ownOfferKind.get(post.id) } : {}),
        ...(owner ? { privateContext: post.private_context, processingMessage: post.processing_message ?? undefined } : {}),
      };
    });
  }

  private assetDto(asset: AssetRow, postId?: string, offeringId?: string) {
    const scope = postId ? `?postId=${encodeURIComponent(postId)}` : offeringId ? `?offeringId=${encodeURIComponent(offeringId)}` : '';
    return {
      id: asset.id, kind: asset.kind, status: asset.status, contentType: asset.content_type,
      byteLength: Number(asset.byte_length),
      ...(asset.duration_seconds === null ? {} : { durationSeconds: Number(asset.duration_seconds) }),
      ...(asset.status === 'ready' ? { url: `/api/media/${asset.id}/content${scope}` } : {}),
    };
  }

  private async ownedAssets(client: SqlClient, accountId: string, ids: string[]) {
    const result = await client.query<AssetRow>(
      `SELECT id,kind,status,content_type,byte_length,duration_seconds FROM media_assets
       WHERE account_id=$1 AND id=ANY($2::uuid[]) FOR SHARE`, [accountId, ids],
    );
    if (result.rows.length !== ids.length) throw new ContentValidationError('Choose media owned by your current account.');
    return result.rows;
  }

  private async requireApprovedPlaces(client: SqlClient, ids: string[]) {
    const unique = [...new Set(ids)];
    const found = await client.query<{ id: string }>(
      "SELECT id FROM places WHERE id=ANY($1::uuid[]) AND status='approved' AND is_fine=true FOR SHARE", [unique],
    );
    if (found.rows.length !== unique.length) {
      throw new ContentValidationError('Choose an approved town, village, suburb or local area. A country, region, large city or pending request cannot be used yet.');
    }
  }

  async createOffering(account: ActingAccount, value: unknown) {
    const input = parseOfferingInput(value);
    const requestFingerprint = fingerprint(input);
    return this.db.transaction(async (client) => {
      const locked = await client.query<{ plan: string }>('SELECT plan FROM accounts WHERE id=$1 FOR UPDATE', [account.accountId]);
      if (!locked.rows[0]) throw new NotFoundException('Account not found.');
      const existing = await client.query<{ id: string; request_fingerprint: string }>(
        'SELECT id,request_fingerprint FROM content_offerings WHERE account_id=$1 AND client_request_id=$2', [account.accountId, input.clientRequestId],
      );
      if (existing.rows[0]) {
        if (existing.rows[0].request_fingerprint !== requestFingerprint) throw new ConflictException('This offering reference was already used for different content.');
        return { offering: await this.readOffering(client, existing.rows[0].id, account.accountId) };
      }
      await this.requireApprovedPlaces(client, [input.placeId, ...input.serviceAreaIds]);
      const mediaIds = [...input.imageIds, ...(input.videoId ? [input.videoId] : [])];
      const assets = await this.ownedAssets(client, account.accountId, mediaIds);
      validateOfferingAssets(input, locked.rows[0].plan, assets);
      const id = randomUUID();
      await client.query(
        `INSERT INTO content_offerings(id,account_id,client_request_id,request_fingerprint,kind,name,description,place_id)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
        [id, account.accountId, input.clientRequestId, requestFingerprint, input.kind, input.name, input.description, input.placeId],
      );
      for (const placeId of input.serviceAreaIds) await client.query('INSERT INTO offering_areas(offering_id,place_id) VALUES($1,$2)', [id, placeId]);
      for (const [position, assetId] of mediaIds.entries()) {
        await client.query('INSERT INTO offering_media(offering_id,asset_id,kind,position) VALUES($1,$2,$3,$4)', [id, assetId, assetId === input.videoId ? 'video' : 'image', position]);
      }
      return { offering: await this.readOffering(client, id, account.accountId) };
    });
  }

  async listOfferings(accountId: string, viewerAccountId?: string) {
    uuidInput(accountId, 'Account');
    const owner = accountId === viewerAccountId;
    const rows = await this.db.query<OfferingRow>(
      `${OFFER_SELECT} WHERE o.account_id=$1 ${owner ? '' : "AND o.status='active' AND (o.kind='product' OR a.plan IN ('Basic','Plus','Pro','Max','Ultra'))"}
       ORDER BY o.created_at DESC,o.id DESC LIMIT 100`, [accountId],
    );
    return { items: await this.projectOfferings(this.db, rows.rows) };
  }

  async getOffering(id: unknown, viewerAccountId?: string) {
    return { offering: await this.readOffering(this.db, uuidInput(id, 'Offering'), viewerAccountId) };
  }

  private async readOffering(client: SqlClient, id: string, viewerAccountId?: string) {
    const rows = await client.query<OfferingRow>(
      `${OFFER_SELECT} WHERE o.id=$1`, [id],
    );
    const row = rows.rows[0];
    if (!row || (row.account_id !== viewerAccountId && (row.status !== 'active' || (row.kind === 'service' && row.owner_plan === 'Free')))) {
      throw new NotFoundException('Offering not found.');
    }
    return (await this.projectOfferings(client, [row]))[0];
  }

  private async projectOfferings(client: SqlClient, rows: OfferingRow[]) {
    if (!rows.length) return [];
    const ids = rows.map((row) => row.id);
    const media = await client.query<AssetRow & { offering_id: string; position: number }>(
      `SELECT m.id,m.kind,m.status,m.content_type,m.byte_length,m.duration_seconds,om.offering_id,om.position
       FROM offering_media om JOIN media_assets m ON m.id=om.asset_id
       WHERE om.offering_id=ANY($1::uuid[]) ORDER BY om.offering_id,om.position`, [ids],
    );
    const areas = await client.query<PlaceRow & { offering_id: string }>(
      `SELECT p.id,p.name,p.parent_name,p.region_name,p.country_code,oa.offering_id
       FROM offering_areas oa JOIN places p ON p.id=oa.place_id WHERE oa.offering_id=ANY($1::uuid[]) ORDER BY p.name`, [ids],
    );
    return rows.map((row) => ({
      id: row.id, accountId: row.account_id, kind: row.kind, name: row.name, description: row.description,
      status: row.status, version: row.version, createdAt: dateString(row.created_at),
      owner: { id: row.account_id, displayName: row.display_name },
      place: placeDto({ ...row, id: row.place_id, name: row.place_name }),
      serviceAreas: areas.rows.filter((area) => area.offering_id === row.id).map(placeDto),
      media: media.rows.filter((asset) => asset.offering_id === row.id &&
        (asset.kind !== 'video' || ['Pro', 'Max', 'Ultra'].includes(row.owner_plan))).map((asset) => this.assetDto(asset, undefined, row.id)),
      action: 'enquiry' as const,
    }));
  }

  async createEnquiry(account: ActingAccount, value: unknown) {
    const body = objectInput(value);
    const input = {
      clientRequestId: textInput(body.clientRequestId, 'Enquiry reference', 128),
      offeringId: uuidInput(body.offeringId, 'Offering'),
      postId: body.postId ? uuidInput(body.postId, 'Post') : null,
      message: textInput(body.message, 'Message', 5000),
    };
    const requestFingerprint = fingerprint(input);
    return this.db.transaction(async (client) => {
      await client.query('SELECT id FROM accounts WHERE id=$1 FOR UPDATE', [account.accountId]);
      const existing = await client.query<{ id: string; request_fingerprint: string }>(
        'SELECT id,request_fingerprint FROM enquiries WHERE sender_account_id=$1 AND client_request_id=$2', [account.accountId, input.clientRequestId],
      );
      if (existing.rows[0]) {
        if (existing.rows[0].request_fingerprint !== requestFingerprint) throw new ConflictException('This enquiry reference was already used for a different request.');
        return { enquiry: await this.readEnquiry(client, existing.rows[0].id, account.accountId) };
      }
      const offering = await this.readOffering(client, input.offeringId);
      if (offering.accountId === account.accountId) throw new ContentValidationError('Choose another account’s offering to send an enquiry.');
      await this.assertUnblocked(client, account.accountId, offering.accountId);
      if (input.postId) {
        await this.requireEnquiryAttachment(client, input.postId, input.offeringId, account.accountId);
      }
      const snapshot = {
        id: offering.id, accountId: offering.accountId, owner: offering.owner,
        kind: offering.kind, name: offering.name, description: offering.description,
        version: offering.version, place: offering.place, serviceAreas: offering.serviceAreas,
      };
      const id = randomUUID();
      await client.query(
        `INSERT INTO enquiries(id,sender_account_id,recipient_account_id,client_request_id,request_fingerprint,offering_id,post_id,offering_snapshot)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb)`,
        [id, account.accountId, offering.accountId, input.clientRequestId, requestFingerprint, input.offeringId, input.postId, JSON.stringify(snapshot)],
      );
      await client.query(
        'INSERT INTO enquiry_messages(id,enquiry_id,account_id,client_request_id,body) VALUES($1,$2,$3,$4,$5)',
        [randomUUID(), id, account.accountId, input.clientRequestId, input.message],
      );
      return { enquiry: await this.readEnquiry(client, id, account.accountId) };
    });
  }

  async listEnquiries(account: ActingAccount) {
    const rows = await this.db.query<EnquiryRow>(
      `${ENQUIRY_SELECT} WHERE e.sender_account_id=$1 OR e.recipient_account_id=$1 ORDER BY e.updated_at DESC,e.id DESC LIMIT 100`, [account.accountId],
    );
    return { items: rows.rows.map((row) => this.enquiryDto(row)) };
  }

  async getEnquiry(account: ActingAccount, id: unknown) {
    return { enquiry: await this.readEnquiry(this.db, uuidInput(id, 'Enquiry'), account.accountId) };
  }

  async replyToEnquiry(account: ActingAccount, idValue: unknown, value: unknown) {
    const id = uuidInput(idValue, 'Enquiry');
    const body = objectInput(value);
    const clientRequestId = textInput(body.clientRequestId, 'Reply reference', 128);
    const message = textInput(body.message, 'Message', 5000);
    return this.db.transaction(async (client) => {
      const found = await client.query<{ sender_account_id: string; recipient_account_id: string; status: string }>(
        `SELECT sender_account_id,recipient_account_id,status FROM enquiries WHERE id=$1
         AND (sender_account_id=$2 OR recipient_account_id=$2) FOR UPDATE`, [id, account.accountId],
      );
      const enquiry = found.rows[0];
      if (!enquiry) throw new NotFoundException('Enquiry not found.');
      const previous = await client.query<{ body: string }>(
        'SELECT body FROM enquiry_messages WHERE enquiry_id=$1 AND account_id=$2 AND client_request_id=$3', [id, account.accountId, clientRequestId],
      );
      if (previous.rows[0]) {
        if (previous.rows[0].body !== message) throw new ConflictException('This reply reference was already used for another message.');
        return { enquiry: await this.readEnquiry(client, id, account.accountId) };
      }
      if (enquiry.status === 'closed' || enquiry.status === 'reported') throw new ForbiddenException('This enquiry does not accept further replies.');
      await this.assertUnblocked(client, enquiry.sender_account_id, enquiry.recipient_account_id);
      await client.query(
        'INSERT INTO enquiry_messages(id,enquiry_id,account_id,client_request_id,body) VALUES($1,$2,$3,$4,$5)',
        [randomUUID(), id, account.accountId, clientRequestId, message],
      );
      await client.query(
        `UPDATE enquiries SET status=CASE WHEN recipient_account_id=$2 THEN 'responded' ELSE status END,updated_at=now() WHERE id=$1`, [id, account.accountId],
      );
      return { enquiry: await this.readEnquiry(client, id, account.accountId) };
    });
  }

  private async readEnquiry(client: SqlClient, id: string, accountId: string) {
    const rows = await client.query<EnquiryRow>(
      `${ENQUIRY_SELECT} WHERE e.id=$1 AND (e.sender_account_id=$2 OR e.recipient_account_id=$2)`, [id, accountId],
    );
    if (!rows.rows[0]) throw new NotFoundException('Enquiry not found.');
    const messages = await client.query<{ id: string; account_id: string; body: string; created_at: Date | string }>(
      'SELECT id,account_id,body,created_at FROM enquiry_messages WHERE enquiry_id=$1 ORDER BY created_at,id LIMIT 500', [id],
    );
    return {
      ...this.enquiryDto(rows.rows[0]),
      messages: messages.rows.map((message) => ({ id: message.id, accountId: message.account_id, message: message.body, createdAt: dateString(message.created_at) })),
    };
  }

  private enquiryDto(row: EnquiryRow) {
    return {
      id: row.id, offeringId: row.offering_id, postId: row.post_id, status: row.status,
      sender: { id: row.sender_account_id, displayName: row.sender_name },
      recipient: { id: row.recipient_account_id, displayName: row.recipient_name },
      offering: row.offering_snapshot, createdAt: dateString(row.created_at), updatedAt: dateString(row.updated_at),
    };
  }

  private async assertUnblocked(client: SqlClient, first: string, second: string) {
    const blocked = await client.query(
      `SELECT 1 FROM account_blocks WHERE (blocker_account_id=$1 AND blocked_account_id=$2)
       OR (blocker_account_id=$2 AND blocked_account_id=$1) LIMIT 1`, [first, second],
    );
    if (blocked.rows.length) throw new ForbiddenException('This interaction is unavailable.');
  }

  private async requireEnquiryAttachment(client: SqlClient, postId: string, offeringId: string, senderId: string) {
    const found = await client.query<{ account_id: string; place_id: string; kind: string; provider_plan: string }>(
      `SELECT p.account_id,p.place_id,pa.kind,provider.plan AS provider_plan
       FROM post_attachments pa JOIN posts p ON p.id=pa.post_id
       JOIN content_offerings o ON o.id=pa.offering_id JOIN accounts provider ON provider.id=pa.provider_account_id
       JOIN accounts creator ON creator.id=p.account_id
       WHERE pa.post_id=$1 AND pa.offering_id=$2 AND pa.status='active' AND p.status='published' AND o.status='active'
       AND o.account_id=pa.provider_account_id
       AND (o.kind='product' OR provider.plan IN ('Basic','Plus','Pro','Max','Ultra'))
       AND ((pa.kind='own' AND pa.provider_account_id=p.account_id)
         OR (pa.kind='third_party_service' AND o.kind='service' AND pa.provider_account_id<>p.account_id
          AND pa.reviewed_at IS NOT NULL AND pa.reviewed_by IS NOT NULL
          AND provider.plan IN ('Plus','Pro','Max','Ultra')
          AND NOT(creator.plan IN ('Pro','Max','Ultra') AND p.allow_service_attachments=false)
          AND NOT EXISTS(SELECT 1 FROM account_blocks b WHERE
            (b.blocker_account_id=p.account_id AND b.blocked_account_id=pa.provider_account_id)
            OR (b.blocker_account_id=pa.provider_account_id AND b.blocked_account_id=p.account_id))))
       FOR SHARE OF p,pa,o`, [postId, offeringId],
    );
    const placement = found.rows[0];
    if (!placement) throw new ContentValidationError('This offering is not an active eligible attachment on the referenced post.');
    await this.assertUnblocked(client, senderId, placement.account_id);
    if (placement.kind === 'third_party_service' && ['Plus','Pro'].includes(placement.provider_plan)) {
      await requireDifferentServiceAreas(client, offeringId, placement.place_id);
    }
  }
}
