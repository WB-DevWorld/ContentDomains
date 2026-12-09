import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database.js';
import type { SqlClient } from '../database.js';
import type { ActingAccount } from '../content/content.service.js';
import { minimumNarrationSeconds, mayKeepNarrationPrivate } from '../content/content.policy.js';
import { parseReview, record, reviewId, reviewText, reviewVersion } from './admin.policy.js';

const FINE_KINDS = new Set(['town', 'village', 'hamlet', 'suburb', 'neighbourhood', 'locality']);
const REVIEWABLE = new Set(['processing', 'needs_review', 'failed']);
interface ReviewPost {
  id: string; account_id: string; collection_id: string; place_id: string; domain_id: string;
  caption: string; private_context: string; narration_asset_id: string; narration_visibility: string;
  narration_transcript: string | null; article: string | null; status: string; version: number;
  rights_confirmed_at: Date | string | null; rights_confirmed_by: string | null;
  allow_public_narration_reuse: boolean; created_at: Date | string;
  display_name: string; collection_name: string; place_name: string; country_code: string;
  parent_name: string | null;
}
interface ReviewAsset {
  id: string; account_id: string; kind: string; status: string;
  content_type: string; byte_length: string | number; duration_seconds: string | number | null;
}
const POST_SOURCE_SELECT = `SELECT p.*,a.display_name,c.name AS collection_name,
  l.name AS place_name,l.parent_name,l.country_code FROM posts p
  JOIN accounts a ON a.id=p.account_id JOIN collections c ON c.id=p.collection_id JOIN places l ON l.id=p.place_id`;

@Injectable()
export class AdminService {
  constructor(private readonly db: DatabaseService) {}

  async reviewQueue(account: ActingAccount) {
    return this.db.transaction(async (client) => {
      await this.requireStaff(client, account);
      const posts = await client.query<ReviewPost>(
        `${POST_SOURCE_SELECT} WHERE p.status IN ('processing','needs_review','failed') ORDER BY p.created_at,p.id LIMIT 50`,
      );
      const reports = await client.query<{ id: string; post_id: string; reason: string; details: string; status: string; created_at: Date }>(
        "SELECT id,post_id,reason,details,status,created_at FROM content_reports WHERE status IN ('pending','reviewing') ORDER BY created_at,id LIMIT 50",
      );
      const requests = await client.query<{ id: string; name: string; parent_name: string; country_code: string; status: string; created_at: Date }>(
        "SELECT id,name,parent_name,country_code,status,created_at FROM place_requests WHERE status='pending' ORDER BY created_at,id LIMIT 50",
      );
      await this.audit(client, account.identityId, account.accountId, 'admin.review_queue_read', null, { posts: posts.rows.length, reports: reports.rows.length, placeRequests: requests.rows.length });
      return {
        manualReview: true,
        posts: posts.rows.map((post) => this.postSummary(post)),
        reports: reports.rows.map((report) => ({ id: report.id, postId: report.post_id, reason: report.reason, details: report.details, status: report.status, createdAt: new Date(report.created_at).toISOString() })),
        placeRequests: requests.rows.map((request) => ({ id: request.id, name: request.name, parentName: request.parent_name, countryCode: request.country_code.trim(), status: request.status, createdAt: new Date(request.created_at).toISOString() })),
      };
    });
  }

  async postSource(account: ActingAccount, idValue: unknown) {
    const id = reviewId(idValue, 'Post');
    return this.db.transaction(async (client) => {
      await this.requireStaff(client, account);
      const rows = await client.query<ReviewPost>(`${POST_SOURCE_SELECT} WHERE p.id=$1`, [id]);
      const post = rows.rows[0];
      if (!post) throw new NotFoundException('Post not found.');
      const assets = await client.query<ReviewAsset & { position: number | null }>(
        `SELECT m.id,m.account_id,m.kind,m.status,m.content_type,m.byte_length,m.duration_seconds,pm.position
         FROM media_assets m LEFT JOIN post_media pm ON pm.asset_id=m.id AND pm.post_id=$1
         WHERE m.id=$2 OR pm.post_id=$1 ORDER BY pm.position NULLS LAST`, [id, post.narration_asset_id],
      );
      const dto = (asset: ReviewAsset) => ({
        id: asset.id, kind: asset.kind, status: asset.status, contentType: asset.content_type,
        byteLength: Number(asset.byte_length), durationSeconds: asset.duration_seconds === null ? undefined : Number(asset.duration_seconds),
        url: asset.status === 'ready' ? `/api/media/${asset.id}/content?reviewPostId=${post.id}` : undefined,
      });
      const narration = assets.rows.find((asset) => asset.id === post.narration_asset_id);
      await this.audit(client, account.identityId, post.account_id, 'admin.post_source_read', post.id, { version: post.version, narrationVisibility: post.narration_visibility });
      return {
        post: {
          ...this.postSummary(post), collection: { id: post.collection_id, name: post.collection_name },
          privateContext: post.private_context, article: post.article ?? undefined,
          media: assets.rows.filter((asset) => asset.id !== post.narration_asset_id).map(dto),
          narration: narration ? { ...dto(narration), transcript: post.narration_transcript ?? undefined } : undefined,
          reviewMode: 'human_review',
        },
      };
    });
  }

  async publishReviewedPost(account: ActingAccount, idValue: unknown, value: unknown) {
    const id = reviewId(idValue, 'Post');
    return this.db.transaction(async (client) => {
      await this.requireStaff(client, account);
      const input = parseReview(value);
      await this.lockPublicationJobs(client, id);
      const owner = await client.query<{ account_id: string }>('SELECT account_id FROM posts WHERE id=$1', [id]);
      if (!owner.rows[0]) throw new NotFoundException('Post not found.');
      // Match the account-before-post ordering used by content writes.
      const currentAccount = await client.query<{ plan: string }>('SELECT plan FROM accounts WHERE id=$1 FOR UPDATE', [owner.rows[0].account_id]);
      const rows = await client.query<ReviewPost>('SELECT * FROM posts WHERE id=$1 FOR UPDATE', [id]);
      const post = rows.rows[0];
      if (!post || post.account_id !== owner.rows[0].account_id) throw new ConflictException('Post ownership changed. Reload the review.');
      if (post.version !== input.version) throw new ConflictException('This post changed after you opened it. Reload and review its current version.');
      if (!REVIEWABLE.has(post.status)) throw new ConflictException('Only a submitted post awaiting publication can be published through this review.');
      if (!post.rights_confirmed_at || !post.rights_confirmed_by) throw new ConflictException('The publisher must confirm media and recording permissions before this post can be published.');
      const collection = await client.query('SELECT id FROM collections WHERE id=$1 AND account_id=$2 FOR SHARE', [post.collection_id, post.account_id]);
      if (!collection.rows.length) throw new ConflictException('The selected collection is no longer owned by the publisher.');
      const locality = await client.query("SELECT id FROM places WHERE id=$1 AND status='approved' AND is_fine=true FOR SHARE", [post.place_id]);
      if (!locality.rows.length) throw new ConflictException('Choose an approved fine locality before publication.');
      const assets = await client.query<ReviewAsset>(
        `SELECT m.* FROM media_assets m WHERE m.id=$1 OR m.id IN(SELECT asset_id FROM post_media WHERE post_id=$2) FOR SHARE`, [post.narration_asset_id, post.id],
      );
      const references = await client.query<{ asset_id: string }>('SELECT asset_id FROM post_media WHERE post_id=$1 ORDER BY position', [post.id]);
      const narration = assets.rows.find((asset) => asset.id === post.narration_asset_id);
      const visuals = assets.rows.filter((asset) => asset.id !== post.narration_asset_id);
      if (references.rows.length < 1 || references.rows.length > 4 || visuals.length !== references.rows.length || assets.rows.some((asset) => asset.account_id !== post.account_id)) {
        throw new ConflictException('This post must use the publisher’s own media and a separate recording.');
      }
      if (!narration || narration.kind !== 'audio' || visuals.some((asset) => !['image','video'].includes(asset.kind))) {
        throw new ConflictException('This post requires valid visual media and a separate audio narration.');
      }
      if (assets.rows.some((asset) => asset.status !== 'ready')) throw new ConflictException('Wait until all media have passed server processing.');
      const plan = currentAccount.rows[0]?.plan ?? 'Free';
      const duration = narration.duration_seconds === null ? Number.NaN : Number(narration.duration_seconds);
      if (!Number.isFinite(duration) || duration < minimumNarrationSeconds(plan)) throw new ConflictException(`The narration must contain at least ${minimumNarrationSeconds(plan)} seconds of validated audio for the current plan.`);
      if (post.narration_visibility === 'private' && !mayKeepNarrationPrivate(plan)) throw new ConflictException('The current plan cannot publish new private narration. The recording remains private.');
      const priorUse = await client.query<{ private_use: boolean; public_use: boolean }>(
        `SELECT coalesce(bool_or(narration_visibility='private'),false) AS private_use,
          coalesce(bool_or(narration_visibility='public' AND status IN ('processing','needs_review','published')),false) AS public_use
         FROM posts WHERE account_id=$1 AND narration_asset_id=$2 AND id<>$3`, [post.account_id, post.narration_asset_id, post.id],
      );
      if (post.narration_visibility === 'public' && priorUse.rows[0]?.private_use && !post.allow_public_narration_reuse) throw new ConflictException('The publisher must explicitly approve public reuse of this previously private recording.');
      if (post.narration_visibility === 'private' && priorUse.rows[0]?.public_use) throw new ConflictException('This recording is already used publicly. Choose a separate recording before publishing it as private.');
      const version = post.version + 1;
      const published = await client.query<{ published_at: Date }>(
        `UPDATE posts SET narration_transcript=$2,article=$3,status='published',article_origin='human_reviewed',
         processing_message=NULL,version=$4,reviewed_by=$5,reviewed_at=now(),published_at=now(),updated_at=now()
         WHERE id=$1 RETURNING published_at`, [post.id, input.transcript, input.article, version, account.identityId],
      );
      await client.query(
        `INSERT INTO post_reviews(id,post_id,post_version,reviewer_identity_id,transcript,article,article_word_count,facts_checked,rights_reviewed,transcript_checked)
         VALUES($1,$2,$3,$4,$5,$6,$7,true,true,true)`, [randomUUID(), post.id, version, account.identityId, input.transcript, input.article, input.wordCount],
      );
      // Clear the lease as well as status: a stale worker cannot replace this review result.
      await client.query(
        "UPDATE jobs SET status='completed',lease_token=NULL,locked_until=NULL,last_error=NULL,updated_at=now() WHERE kind='publish-post' AND payload->>'postId'=$1", [post.id],
      );
      for (const visual of visuals.filter((asset) => asset.kind === 'video')) {
        await client.query(
          "INSERT INTO usage_events(id,account_id,event_key,kind,quantity) VALUES($1,$2,$3,'video_publication',1) ON CONFLICT(event_key) DO NOTHING",
          [randomUUID(), post.account_id, `post:${post.id}:video:${visual.id}`],
        );
      }
      const notificationId = await this.notify(client, post.account_id, `post:${post.id}:published:${version}`, 'post_published', 'Your post is live', 'A Matlao reviewer published your post and article. Open the post to review the result.', post.id);
      await this.audit(client, account.identityId, post.account_id, 'admin.post_published', post.id, { previousVersion: post.version, version, articleOrigin: 'human_reviewed', articleWordCount: input.wordCount, factsChecked: true, rightsReviewed: true, transcriptChecked: true });
      return { post: { id: post.id, status: 'published', version, articleOrigin: 'human_reviewed', publishedAt: new Date(published.rows[0]!.published_at).toISOString() }, notificationId };
    });
  }

  async removePost(account: ActingAccount, idValue: unknown, value: unknown) {
    const id = reviewId(idValue, 'Post');
    return this.db.transaction(async (client) => {
      await this.requireStaff(client, account);
      const body = record(value);
      const version = reviewVersion(body.version);
      const reason = reviewText(body.reason, 'Removal reason', 2000);
      await this.lockPublicationJobs(client, id);
      const posts = await client.query<{ account_id: string; version: number; status: string }>('SELECT account_id,version,status FROM posts WHERE id=$1 FOR UPDATE', [id]);
      const post = posts.rows[0];
      if (!post) throw new NotFoundException('Post not found.');
      if (post.version !== version || post.status === 'removed') throw new ConflictException('This post changed. Reload before removing it.');
      await client.query("UPDATE posts SET status='removed',version=version+1,processing_message=$2,updated_at=now() WHERE id=$1", [id, reason]);
      await client.query("UPDATE post_attachments SET status='inactive',updated_at=now() WHERE post_id=$1", [id]);
      await client.query("UPDATE jobs SET status='completed',lease_token=NULL,locked_until=NULL,updated_at=now() WHERE kind='publish-post' AND payload->>'postId'=$1", [id]);
      await this.audit(client, account.identityId, post.account_id, 'admin.post_removed', id, { version: version + 1, reason });
      await this.notify(client, post.account_id, `post:${id}:removed:${version + 1}`, 'post_removed', 'Your post was removed', reason, id);
      return { post: { id, status: 'removed', version: version + 1 } };
    });
  }

  async resolveReport(account: ActingAccount, idValue: unknown, value: unknown) {
    const id = reviewId(idValue, 'Report');
    return this.db.transaction(async (client) => {
      await this.requireStaff(client, account);
      const body = record(value);
      if (body.resolution !== 'resolved' && body.resolution !== 'dismissed') throw new BadRequestException('Choose resolved or dismissed.');
      const note = reviewText(body.note, 'Review note', 3000);
      const result = await client.query<{ post_id: string; account_id: string; status: string }>('SELECT post_id,account_id,status FROM content_reports WHERE id=$1 FOR UPDATE', [id]);
      const report = result.rows[0];
      if (!report) throw new NotFoundException('Report not found.');
      if (!['pending','reviewing'].includes(report.status)) throw new ConflictException('This report has already been reviewed.');
      await client.query('UPDATE content_reports SET status=$2,resolved_by=$3,resolved_at=now(),resolution_note=$4 WHERE id=$1', [id, body.resolution, account.identityId, note]);
      await this.audit(client, account.identityId, report.account_id, 'admin.report_resolved', id, { postId: report.post_id, resolution: body.resolution, note });
      await this.notify(client, report.account_id, `report:${id}:resolved`, 'report_reviewed', 'Your report was reviewed', 'A Matlao moderator reviewed your report. Thank you for helping us review content.', report.post_id);
      return { report: { id, status: body.resolution } };
    });
  }

  async approvePlace(account: ActingAccount, idValue: unknown, value: unknown) {
    const id = reviewId(idValue, 'Place request');
    return this.db.transaction(async (client) => {
      await this.requireStaff(client, account);
      const body = record(value);
      if (body.confirmedFine !== true) throw new BadRequestException('Confirm that the place is a genuine fine locality.');
      const evidence = reviewText(body.evidence, 'Locality review evidence', 3000);
      if (evidence.length < 20) throw new BadRequestException('Describe the evidence used to verify this locality.');
      const sourceUrl = body.sourceUrl ? reviewText(body.sourceUrl, 'Source URL', 2000) : null;
      if (sourceUrl) {
        try { if (new URL(sourceUrl).protocol !== 'https:') throw new Error(); }
        catch { throw new BadRequestException('A source URL must be an HTTPS URL.'); }
      }
      const found = await client.query<{ name: string; parent_name: string; country_code: string; status: string; resolved_place_id: string | null }>('SELECT * FROM place_requests WHERE id=$1 FOR UPDATE', [id]);
      const request = found.rows[0];
      if (!request) throw new NotFoundException('Place request not found.');
      if (request.status !== 'pending') throw new ConflictException('This place request has already been reviewed.');
      let placeId: string;
      let requestStatus: 'approved' | 'merged' = 'approved';
      if (body.existingPlaceId) {
        placeId = reviewId(body.existingPlaceId, 'Existing locality');
        const place = await client.query("SELECT id FROM places WHERE id=$1 AND status='approved' AND is_fine AND country_code=$2 FOR SHARE", [placeId, request.country_code]);
        if (!place.rows.length) throw new BadRequestException('Choose an approved fine locality in the requested country.');
        requestStatus = 'merged';
      } else {
        if (typeof body.kind !== 'string' || !FINE_KINDS.has(body.kind)) throw new BadRequestException('Choose town, village, hamlet, suburb, neighbourhood or locality.');
        const name = reviewText(body.name ?? request.name, 'Locality name', 160);
        const parentName = reviewText(body.parentName ?? request.parent_name, 'Parent area', 160);
        const regionName = reviewText(body.regionName, 'Region', 160, false);
        const broad = await client.query(
          `SELECT id FROM places WHERE country_code=$1 AND is_fine=false AND status='approved'
           AND (lower(name)=lower($2) OR EXISTS(SELECT 1 FROM unnest(aliases) AS alias WHERE lower(alias)=lower($2))) LIMIT 1`, [request.country_code, name],
        );
        if (broad.rows.length) throw new BadRequestException('This name identifies an existing broad place. Review a finer area instead.');
        const duplicate = await client.query(
          "SELECT id FROM places WHERE country_code=$1 AND lower(name)=lower($2) AND lower(coalesce(parent_name,''))=lower($3) AND status='approved' AND is_fine LIMIT 1",
          [request.country_code, name, parentName],
        );
        if (duplicate.rows.length) throw new ConflictException('A matching locality already exists. Review it and use existingPlaceId to merge this request.');
        placeId = randomUUID();
        await client.query(
          `INSERT INTO places(id,name,parent_name,region_name,country_code,kind,is_fine,status,source,source_id)
           VALUES($1,$2,$3,$4,$5,$6,true,'approved','staff_review',$7)`, [placeId, name, parentName, regionName || null, request.country_code, body.kind, id],
        );
      }
      await client.query('UPDATE place_requests SET status=$2,resolved_place_id=$3 WHERE id=$1', [id, requestStatus, placeId]);
      await client.query('INSERT INTO place_reviews(id,request_id,place_id,reviewer_identity_id,evidence_note,source_url) VALUES($1,$2,$3,$4,$5,$6)', [randomUUID(), id, placeId, account.identityId, evidence, sourceUrl]);
      await this.audit(client, account.identityId, account.accountId, 'admin.place_approved', placeId, { requestId: id, requestStatus, sourceUrl });
      const place = await client.query<{ id: string; name: string; parent_name: string; country_code: string }>('SELECT id,name,parent_name,country_code FROM places WHERE id=$1', [placeId]);
      const row = place.rows[0]!;
      return { place: { id: row.id, name: row.name, parentName: row.parent_name, countryCode: row.country_code.trim() }, request: { id, status: requestStatus } };
    });
  }

  async notifications(account: ActingAccount) {
    const result = await this.db.query<{ id: string; kind: string; title: string; body: string; post_id: string | null; created_at: Date; read_at: Date | null }>(
      'SELECT id,kind,title,body,post_id,created_at,read_at FROM notifications WHERE account_id=$1 ORDER BY created_at DESC,id DESC LIMIT 100', [account.accountId],
    );
    return { items: result.rows.map((notification) => ({ id: notification.id, kind: notification.kind, title: notification.title, body: notification.body, postId: notification.post_id, createdAt: new Date(notification.created_at).toISOString(), readAt: notification.read_at ? new Date(notification.read_at).toISOString() : null })) };
  }

  async markNotificationRead(account: ActingAccount, idValue: unknown) {
    const id = reviewId(idValue, 'Notification');
    const result = await this.db.query<{ id: string; read_at: Date }>('UPDATE notifications SET read_at=coalesce(read_at,now()) WHERE id=$1 AND account_id=$2 RETURNING id,read_at', [id, account.accountId]);
    const notification = result.rows[0];
    if (!notification) throw new NotFoundException('Notification not found.');
    return { notification: { id, readAt: new Date(notification.read_at).toISOString() } };
  }

  private async requireStaff(client: SqlClient, account: ActingAccount) {
    // Recheck the grant for each operation using the current statement snapshot.
    // The runtime role can only SELECT staff_roles; grants are never cached here.
    const role = await client.query("SELECT role FROM staff_roles WHERE identity_id=$1 AND role IN ('admin','moderator')", [account.identityId]);
    if (!role.rows.length) throw new ForbiddenException('An operator-assigned Matlao review role is required.');
  }

  private async lockPublicationJobs(client: SqlClient, postId: string) {
    // The worker locks its job before touching a post. Keep the same order here.
    await client.query("SELECT id FROM jobs WHERE kind='publish-post' AND payload->>'postId'=$1 ORDER BY id FOR UPDATE", [postId]);
  }

  private postSummary(post: ReviewPost) {
    return { id: post.id, accountId: post.account_id, version: post.version, domainId: post.domain_id, status: post.status, caption: post.caption,
      createdAt: new Date(post.created_at).toISOString(), author: { id: post.account_id, displayName: post.display_name },
      place: { id: post.place_id, name: post.place_name, parentName: post.parent_name ?? undefined, countryCode: post.country_code.trim() },
      narrationVisibility: post.narration_visibility };
  }

  private async audit(client: SqlClient, actorId: string, accountId: string, action: string, resourceId: string | null, metadata: unknown) {
    await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)', [randomUUID(), actorId, accountId, action, resourceId, JSON.stringify(metadata)]);
  }

  private async notify(client: SqlClient, accountId: string, eventKey: string, kind: string, title: string, body: string, postId: string | null) {
    const id = randomUUID();
    const result = await client.query<{ id: string }>(
      `INSERT INTO notifications(id,account_id,event_key,kind,title,body,post_id) VALUES($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT(event_key) DO UPDATE SET event_key=excluded.event_key RETURNING id`, [id, accountId, eventKey, kind, title, body, postId],
    );
    return result.rows[0]!.id;
  }
}
