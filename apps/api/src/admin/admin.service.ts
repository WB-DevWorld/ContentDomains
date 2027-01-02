import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database.js';
import { mergePlaceInto } from '../places/place-merge.js';
import { placeKey } from '../content/place-key.js';
import type { SqlClient } from '../database.js';
import type { ActingAccount } from '../content/content.service.js';
import { tellRecommended } from '../content/attachments.js';
import { ContentValidationError, minimumNarrationSeconds, mayKeepNarrationPrivate, parseDisplayName } from '../content/content.policy.js';
import { applyChange, CURATED_DEFAULT_PLAN, curatedSettings, openRequest, planInput, staffRoles } from './staff-requests.js';
import { parseReview, record, refuseOwnCase, reviewId, reviewText, reviewVersion } from './admin.policy.js';
import { MODERATION_REASONS, MODERATION_TARGETS, OWNER_NOTICE, TARGETS, memberReasonLabel, nextStatus, parseModeration, reasonLabel, type ModerationTarget } from './moderation.policy.js';
import { cleanArticle, MINIMUM_ARTICLE_WORDS, wordCount } from '../enrichment/enrichment.js';
import { cleanKeywords } from '../enrichment/prompt.js';
import { articleSuggestions, type ProviderLimit, type WorkerStatus } from './article-health.js';

const ARTICLE_FILTERS = ['needs_article', 'writing', 'not_ai', 'ai', 'all'] as const;
type ArticleFilter = typeof ARTICLE_FILTERS[number];
import { AI_FEATURES, AI_FEATURE_LABELS, AiControlsError, aiBlock, loadAiControls, monthSpend, parseAiControls } from '../enrichment/ai-controls.js';
import { AUTO_APPLY_FACTOR, PRICE_SOURCES, refreshCheck } from '../enrichment/price-check.js';
import { applyStoredPrices, runPriceCheck, storedPriceCheck } from '../enrichment/price-update.js';
import { IMAGE_MODELS } from '../enrichment/images.js';
import { keepVersion } from '../content/transcripts.js';
import { ArticleSettingsError, PRICES_CHECKED_ON, TRANSCRIPTION, TYPICAL_ARTICLE, articleEstimates, parseArticleSettings, storedArticleSettings } from '../enrichment/settings.js';
import { dutiesOf } from '../auth/staff-duties.js';
import { SHOP_NOTICE, loadShopVisibility, shopShownIn } from '../shop/shop-visibility.js';
import { shopWork } from '../shop/shop-work.js';
import { bookingWork } from '../bookings/booking-work.js';
import { contactTopics, contactWork } from '../contact/contact.js';
import { hiddenKinds, readPushSettings } from '../push/push-policy.js';
import { linkFor } from '../push/notification-link.js';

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

/** Paid attempts without an article before the AI writer stops on a post (M-221). */
const ATTEMPT_LIMIT = 3;
const ATTEMPTS_SPENT = 'The AI writer tried three times and could not write an article from what this post says. Add the words of the voice note if they are missing, or write the article yourself.';
/** Fewer words than this from the creator seldom ground an article of 300. */
const LITTLE_MATERIAL_WORDS = 60;
/** A live post whose voice note everyone may hear, without its words and not waiting for them. */
const TRANSCRIPT_MISSING = "status='published' AND narration_asset_id IS NOT NULL AND narration_visibility='public' AND coalesce(narration_transcript,creator_transcript,'')='' AND article_status IS DISTINCT FROM 'writing'";

@Injectable()
export class AdminService {
  constructor(private readonly db: DatabaseService) {}

  // Admin home (M-101): how many things wait for a staff decision in each queue, so the
  // overview can lead with work instead of a list of links. Counts only, no content.
  // Moderation counts items that are flagged or carry a pending member report; items
  // that are only hidden were already decided and do not count.
  async attentionSummary(account: ActingAccount) {
    return this.db.transaction(async (client) => {
      const roles = (await client.query<{ role: string }>('SELECT role FROM staff_roles WHERE identity_id=$1', [account.identityId])).rows.map((held) => held.role);
      const duties = dutiesOf(roles);
      const sells = duties.includes('shop.orders');
      const books = duties.includes('bookings.view');
      // M-185: the shop's staff start on the same Overview, with their own work and nothing else.
      const shop = sells ? await shopWork(client) : null;
      // M-215: bookings and messages to Matlao wait for staff too, so they count here.
      const bookings = books ? await bookingWork(client) : null;
      const topics = contactTopics(roles);
      const contact = topics === undefined ? null : await contactWork(client, topics);
      if ((sells || books) && !roles.some((role) => role === 'admin' || role === 'moderator')) return { review: null, moderation: null, contact, bookings, shop };
      await this.requireStaff(client, account);
      const row = (await client.query<Record<string, number>>(
        `SELECT
           (SELECT count(*)::int FROM posts WHERE status IN ('processing','needs_review','failed')) AS posts,
           (SELECT count(*)::int FROM content_reports WHERE status IN ('pending','reviewing')) AS reports,
           (SELECT count(*)::int FROM place_requests WHERE status='pending') AS places,
           (SELECT count(*)::int FROM posts WHERE article_status='needs_staff' AND status='published') AS articles,
           (SELECT count(*)::int FROM post_attachments WHERE status='pending_review' AND kind='third_party_service') AS services,
           (SELECT count(*)::int FROM report_appeals WHERE status='pending') + (SELECT count(*)::int FROM moderation_reviews WHERE status='pending') AS appeals,
           (SELECT count(*)::int FROM posts WHERE flagged_at IS NOT NULL AND status NOT IN ('removed','deleted'))
           + (SELECT count(*)::int FROM content_offerings WHERE flagged_at IS NOT NULL AND status NOT IN ('removed','deleted'))
           + (SELECT count(*)::int FROM post_comments c WHERE c.status NOT IN ('removed','deleted') AND (c.flagged_at IS NOT NULL
               OR EXISTS(SELECT 1 FROM member_reports r WHERE r.target_kind='comment' AND r.target_id=c.id AND r.status='pending')))
           + (SELECT count(*)::int FROM accounts a WHERE a.profile_status NOT IN ('removed','deleted') AND (a.profile_flagged_at IS NOT NULL
               OR EXISTS(SELECT 1 FROM member_reports r WHERE r.target_kind='profile' AND r.target_id=a.id AND r.status='pending')))
           + (SELECT count(*)::int FROM offering_reviews WHERE flagged_at IS NOT NULL AND status NOT IN ('removed','deleted'))
           + (SELECT count(*)::int FROM shop_product_reviews WHERE flagged_at IS NOT NULL AND status<>'removed')
           + (SELECT count(*)::int FROM enquiry_messages m WHERE m.status NOT IN ('removed','deleted') AND EXISTS(SELECT 1 FROM message_reports r WHERE r.message_id=m.id)
               AND (m.flagged_at IS NOT NULL OR EXISTS(SELECT 1 FROM message_reports r WHERE r.message_id=m.id AND r.status='pending'))) AS moderation`)).rows[0] ?? {};
      const n = (key: string) => Number(row[key] ?? 0);
      // M-239: place updates that were not applied by themselves. Only an admin can decide them.
      const placeUpdates = roles.includes('admin') ? Number((await client.query<{ n: number }>("SELECT count(*)::int AS n FROM place_import_runs WHERE status='ready'")).rows[0]?.n ?? 0) : null;
      return {
        ...(placeUpdates === null ? {} : { placeUpdates: { total: placeUpdates } }),
        review: { posts: n('posts'), reports: n('reports'), places: n('places'), articles: n('articles'), services: n('services'), appeals: n('appeals'),
          total: n('posts') + n('reports') + n('places') + n('articles') + n('services') + n('appeals') },
        moderation: { total: n('moderation') },
        contact,
        bookings,
        shop,
      };
    });
  }

  async reviewQueue(account: ActingAccount) {
    return this.db.transaction(async (client) => {
      await this.requireStaff(client, account);
      const posts = await client.query<ReviewPost>(
        `${POST_SOURCE_SELECT} WHERE p.status IN ('processing','needs_review','failed') ORDER BY p.created_at,p.id LIMIT 50`,
      );
      // M-023: live posts whose article the AI writer could not ground.
      const articles = await client.query<{ id: string; caption: string; owner: string; updated_at: Date | string }>(
        "SELECT p.id,p.caption,a.display_name AS owner,p.updated_at FROM posts p JOIN accounts a ON a.id=p.account_id WHERE p.article_status='needs_staff' AND p.status='published' ORDER BY p.updated_at,p.id LIMIT 50");
      const reports = await client.query<{ id: string; post_id: string; reason: string; details: string; status: string; created_at: Date; attachment_id: string | null;
        attachment_status: string | null; provider: string | null; offering_name: string | null; offering_description: string | null; relevance_note: string | null; caption: string | null }>(
        `SELECT r.id,r.post_id,r.reason,r.details,r.status,r.created_at,r.attachment_id,pa.status AS attachment_status,provider.display_name AS provider,
           o.name AS offering_name,o.description AS offering_description,pa.relevance_note,p.caption
         FROM content_reports r JOIN posts p ON p.id=r.post_id LEFT JOIN post_attachments pa ON pa.id=r.attachment_id
         LEFT JOIN accounts provider ON provider.id=pa.provider_account_id LEFT JOIN content_offerings o ON o.id=pa.offering_id
         WHERE r.status IN ('pending','reviewing') ORDER BY r.created_at,r.id LIMIT 50`,
      );
      const requests = await client.query<{ id: string; name: string; parent_name: string; country_code: string; status: string; created_at: Date; posts: number; pin_latitude: number | null; pin_longitude: number | null }>(
        `SELECT r.id,r.name,r.parent_name,r.country_code,r.status,r.created_at,r.provisional_place_id,
          (SELECT count(*)::int FROM posts p WHERE p.place_id=r.provisional_place_id) AS posts,r.pin_latitude,r.pin_longitude
         FROM place_requests r WHERE r.status='pending' ORDER BY r.created_at,r.id LIMIT 50`,
      );
      // Requests made before M-037, when another account's service waited for staff.
      const services = await client.query<{ id: string; post_id: string; caption: string; creator: string; provider: string; provider_plan: string; offering_name: string; offering_description: string; relevance_note: string; created_at: Date | string }>(
        `SELECT pa.id,pa.post_id,p.caption,creator.display_name AS creator,provider.display_name AS provider,provider.plan AS provider_plan,
           o.name AS offering_name,o.description AS offering_description,pa.relevance_note,pa.created_at
         FROM post_attachments pa JOIN posts p ON p.id=pa.post_id JOIN accounts creator ON creator.id=p.account_id
         JOIN accounts provider ON provider.id=pa.provider_account_id JOIN content_offerings o ON o.id=pa.offering_id
         WHERE pa.status='pending_review' AND pa.kind='third_party_service' ORDER BY pa.created_at,pa.id LIMIT 50`);
      await this.audit(client, account.identityId, account.accountId, 'admin.review_queue_read', null, { posts: posts.rows.length, reports: reports.rows.length, placeRequests: requests.rows.length, serviceAttachments: services.rows.length });
      return {
        manualReview: true,
        posts: posts.rows.map((post) => this.postSummary(post)),
        reports: reports.rows.map((report) => ({ id: report.id, postId: report.post_id, postTitle: (report.caption || 'Untitled post').slice(0, 140), reason: report.reason, details: report.details, status: report.status, createdAt: new Date(report.created_at).toISOString(),
          ...(report.attachment_id ? { attachment: { id: report.attachment_id, status: report.attachment_status, provider: report.provider,
            service: { name: report.offering_name, description: (report.offering_description ?? '').slice(0, 600) }, relevanceNote: report.relevance_note } } : {}) })),
        placeRequests: requests.rows.map((request) => ({ id: request.id, name: request.name, parentName: request.parent_name, countryCode: request.country_code.trim(), status: request.status, createdAt: new Date(request.created_at).toISOString(), posts: Number(request.posts ?? 0), pin: request.pin_latitude === null || request.pin_latitude === undefined ? null : { latitude: request.pin_latitude, longitude: request.pin_longitude } })),
        articlesNeeded: articles.rows.map((row) => ({ id: row.id, title: (row.caption || 'Untitled post').slice(0, 140), owner: row.owner, updatedAt: new Date(row.updated_at).toISOString() })),
        serviceAttachments: services.rows.map((row) => ({ id: row.id, postId: row.post_id, postTitle: (row.caption || 'Untitled post').slice(0, 140), creator: row.creator,
          provider: row.provider, providerPlan: row.provider_plan, service: { name: row.offering_name, description: row.offering_description.slice(0, 600) },
          relevanceNote: row.relevance_note, createdAt: new Date(row.created_at).toISOString() })),
      };
    });
  }

  /**
   * Staff approve or decline another account's service on a post. A paid plan is not
   * a relevance approval, so these wait for a person. Every rule is checked again at
   * approval, the decision is audited and the provider is told.
   */
  async reviewServiceAttachment(account: ActingAccount, idValue: unknown, value: unknown) {
    const id = reviewId(idValue, 'Attachment');
    const body = record(value);
    if (body.decision !== 'approve' && body.decision !== 'decline' && body.decision !== 'remove') throw new BadRequestException('Choose approve, decline or remove.');
    const note = body.note === undefined ? '' : reviewText(body.note, 'Note', 500, false);
    return this.db.transaction(async (client) => {
      await this.requireStaff(client, account);
      const found = await client.query<{ id: string; attachment_kind: string; post_id: string; provider_account_id: string; creator_id: string; creator_plan: string; allow: boolean; post_status: string; provider_plan: string; offering_status: string; offering_kind: string; name: string }>(
        `SELECT pa.id,pa.kind AS attachment_kind,pa.post_id,pa.provider_account_id,p.account_id AS creator_id,creator.plan AS creator_plan,p.allow_service_attachments AS allow,p.status AS post_status,
           provider.plan AS provider_plan,o.status AS offering_status,o.kind AS offering_kind,o.name
         FROM post_attachments pa JOIN posts p ON p.id=pa.post_id JOIN accounts creator ON creator.id=p.account_id
         JOIN accounts provider ON provider.id=pa.provider_account_id JOIN content_offerings o ON o.id=pa.offering_id
         WHERE pa.id=$1 AND pa.kind<>'own' FOR UPDATE OF pa`, [id]);
      const row = found.rows[0];
      if (!row) throw new NotFoundException('Service attachment not found.');
      await refuseOwnCase(client, account.identityId, row.provider_account_id);
      const current = (await client.query<{ status: string }>('SELECT status FROM post_attachments WHERE id=$1', [id])).rows[0]!.status;
      if (body.decision === 'remove') {
        // M-037: services go live without approval; after a report staff can take one down.
        if (current !== 'active') throw new ConflictException('This service is no longer on the post.');
        await client.query("UPDATE post_attachments SET status='inactive',reviewed_by=$2,reviewed_at=now(),updated_at=now() WHERE id=$1", [id, account.identityId]);
        await this.audit(client, account.identityId, row.provider_account_id, 'admin.service_attachment_removed', id, { postId: row.post_id, note: note || undefined });
        await this.notify(client, row.provider_account_id, `attachment:${id}:remove:${Date.now()}`, 'service_attachment', 'Your service was removed from a post',
          `Matlao removed “${row.name}” from the post after a report.${note ? ' ' + note : ''}${row.attachment_kind === 'recommended' ? '' : ' Your allowance is free to use again.'}`, row.post_id);
        // M-220: a recommended service was the author's choice, so they hear of it too.
        if (row.attachment_kind === 'recommended') await this.notify(client, row.creator_id, `attachment:${id}:remove:author:${Date.now()}`, 'service_attachment', 'A service was removed from your post',
          `Matlao removed “${row.name}” from your post after a report.${note ? ' ' + note : ''} The rest of your post stays as it is.`, row.post_id);
        return { attachment: { id, status: 'inactive' } };
      }
      if (current !== 'pending_review') throw new ConflictException('This service attachment was already decided or withdrawn.');
      if (body.decision === 'approve') {
        const blocked = await client.query(`SELECT 1 FROM account_blocks WHERE (blocker_account_id=$1 AND blocked_account_id=$2) OR (blocker_account_id=$2 AND blocked_account_id=$1) LIMIT 1`, [row.creator_id, row.provider_account_id]);
        const reason = row.post_status !== 'published' ? 'The post is no longer live.'
          : row.offering_status !== 'active' || row.offering_kind !== 'service' ? 'The service is no longer active.'
          : !['Plus', 'Pro', 'Max', 'Ultra'].includes(row.provider_plan) ? 'The provider’s plan no longer allows attaching services to other people’s posts.'
          : ['Pro', 'Max', 'Ultra'].includes(row.creator_plan) && !row.allow ? 'The creator has turned off service attachments on this post.'
          : blocked.rows.length ? 'The creator and the provider have blocked each other.' : null;
        if (reason) throw new ConflictException(reason + ' Decline it instead.');
      }
      const status = body.decision === 'approve' ? 'active' : 'inactive';
      await client.query('UPDATE post_attachments SET status=$2,reviewed_by=$3,reviewed_at=now(),updated_at=now() WHERE id=$1', [id, status, account.identityId]);
      await this.audit(client, account.identityId, row.provider_account_id, body.decision === 'approve' ? 'admin.service_attachment_approved' : 'admin.service_attachment_declined', id, { postId: row.post_id, note: note || undefined });
      await this.notify(client, row.provider_account_id, `attachment:${id}:${body.decision}:${Date.now()}`, 'service_attachment', body.decision === 'approve' ? 'Your service is on the post' : 'Your service was not added',
        body.decision === 'approve' ? `Matlao approved “${row.name}” on the post. People can now see it there.`
          : `Matlao did not add “${row.name}” to the post.${note ? ' ' + note : ''} Your allowance is free to use again.`, row.post_id);
      return { attachment: { id, status } };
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
      await refuseOwnCase(client, account.identityId, owner.rows[0].account_id);
      // Match the account-before-post ordering used by content writes.
      const currentAccount = await client.query<{ plan: string; managed: boolean }>('SELECT plan,managed FROM accounts WHERE id=$1 FOR UPDATE', [owner.rows[0].account_id]);
      const rows = await client.query<ReviewPost>('SELECT * FROM posts WHERE id=$1 FOR UPDATE', [id]);
      const post = rows.rows[0];
      if (!post || post.account_id !== owner.rows[0].account_id) throw new ConflictException('Post ownership changed. Reload the review.');
      if (post.version !== input.version) throw new ConflictException('This post changed after you opened it. Reload and review its current version.');
      if (!REVIEWABLE.has(post.status)) throw new ConflictException('Only a submitted post awaiting publication can be published through this review.');
      if (!post.rights_confirmed_at || !post.rights_confirmed_by) throw new ConflictException('The publisher must confirm media and recording permissions before this post can be published.');
      const collection = await client.query('SELECT id FROM collections WHERE id=$1 AND account_id=$2 AND deleted_at IS NULL FOR SHARE', [post.collection_id, post.account_id]);
      if (!collection.rows.length) throw new ConflictException('The selected collection is no longer owned by the publisher.');
      // A provisional place from the publisher's own pending request may be used (M-088).
      const locality = await client.query(
        `SELECT l.id FROM places l WHERE l.id=$1 AND l.is_fine AND (l.status='approved' OR (l.status='pending'
           AND EXISTS (SELECT 1 FROM place_requests r WHERE r.provisional_place_id=l.id AND r.account_id=$2 AND r.status='pending'))) FOR SHARE OF l`,
        [post.place_id, post.account_id]);
      if (!locality.rows.length) throw new ConflictException('Choose an approved fine locality before publication.');
      const assets = await client.query<ReviewAsset>(
        `SELECT m.* FROM media_assets m WHERE m.id=$1 OR m.id IN(SELECT asset_id FROM post_media WHERE post_id=$2) FOR SHARE`, [post.narration_asset_id, post.id],
      );
      const references = await client.query<{ asset_id: string }>('SELECT asset_id FROM post_media WHERE post_id=$1 ORDER BY position', [post.id]);
      const narration = assets.rows.find((asset) => asset.id === post.narration_asset_id);
      const visuals = assets.rows.filter((asset) => asset.id !== post.narration_asset_id);
      // Matlao-managed accounts may publish without narration and with up to 20 media (M-020).
      const unnarrated = !post.narration_asset_id && currentAccount.rows[0]?.managed === true;
      const maximumMedia = currentAccount.rows[0]?.managed === true ? 20 : 4;
      if (references.rows.length < 1 || references.rows.length > maximumMedia || visuals.length !== references.rows.length || assets.rows.some((asset) => asset.account_id !== post.account_id)) {
        throw new ConflictException('This post must use the publisher’s own media and a separate recording.');
      }
      if (unnarrated) {
        if (visuals.some((asset) => !['image','video'].includes(asset.kind))) throw new ConflictException('This post requires valid visual media.');
      } else if (!narration || narration.kind !== 'audio' || visuals.some((asset) => !['image','video'].includes(asset.kind))) {
        throw new ConflictException('This post requires valid visual media and a separate audio narration.');
      }
      if (assets.rows.some((asset) => asset.status !== 'ready')) throw new ConflictException('Wait until all media have passed server processing.');
      const plan = currentAccount.rows[0]?.plan ?? 'Free';
      const duration = unnarrated ? Infinity : narration!.duration_seconds === null ? Number.NaN : Number(narration!.duration_seconds);
      if (!unnarrated && (!Number.isFinite(duration) || duration < minimumNarrationSeconds(plan))) throw new ConflictException(`The narration must contain at least ${minimumNarrationSeconds(plan)} seconds of validated audio for the current plan.`);
      if (!unnarrated && post.narration_visibility === 'private' && !mayKeepNarrationPrivate(plan)) throw new ConflictException('The current plan cannot publish new private narration. The recording remains private.');
      // Narrations are single-use (M-015). Older data may still share one recording
      // between posts; never publish a second post that would expose it again.
      const priorUse = unnarrated ? { rows: [] as { id: string }[] } : await client.query<{ id: string }>(
        "SELECT id FROM posts WHERE narration_asset_id=$1 AND id<>$2 AND status<>'failed' LIMIT 1", [post.narration_asset_id, post.id],
      );
      if (priorUse.rows[0]) throw new ConflictException('This narration already belongs to another post. The publisher must record a new narration for this post.');
      const version = post.version + 1;
      const published = await client.query<{ published_at: Date }>(
        `UPDATE posts SET narration_transcript=$2,article=$3,status='published',article_origin='human_reviewed',
         processing_message=NULL,version=$4,reviewed_by=$5,reviewed_at=now(),published_at=coalesce(requested_published_at,now()),updated_at=now()
         WHERE id=$1 RETURNING published_at`, [post.id, unnarrated ? null : input.transcript, input.article, version, account.identityId],
      );
      await client.query(
        `INSERT INTO post_reviews(id,post_id,post_version,reviewer_identity_id,transcript,article,article_word_count,facts_checked,rights_reviewed,transcript_checked)
         VALUES($1,$2,$3,$4,$5,$6,$7,true,true,true)`, [randomUUID(), post.id, version, account.identityId, input.transcript, input.article, input.wordCount],
      );
      if (post.narration_asset_id) await keepVersion(client, post.id, post.narration_asset_id, 'staff', input.transcript, account.identityId);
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
      const notificationId = await this.notify(client, post.account_id, `post:${post.id}:published:${version}`, 'post_published', 'Your post is live', 'Your post and its AI-written article are live. Open the post to review the result.', post.id);
      await tellRecommended(client, { postId: post.id });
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
      await refuseOwnCase(client, account.identityId, post.account_id);
      if (post.version !== version || post.status === 'removed' || post.status === 'deleted') throw new ConflictException('This post changed. Reload before removing it.');
      await client.query("UPDATE posts SET status='removed',version=version+1,processing_message=$2,updated_at=now() WHERE id=$1", [id, reason]);
      await client.query("UPDATE post_attachments SET status='inactive',updated_at=now() WHERE post_id=$1", [id]);
      await client.query("UPDATE jobs SET status='completed',lease_token=NULL,locked_until=NULL,updated_at=now() WHERE kind='publish-post' AND payload->>'postId'=$1", [id]);
      // Kept with the other decisions, so the creator can ask for another look (M-146).
      await client.query(`INSERT INTO moderation_actions(target_kind,target_id,target_account_id,action,reason,note,previous_status,new_status,actor_identity_id)
        VALUES('post',$1,$2,'delete','other',$3,$4,'removed',$5)`, [id, post.account_id, reason, post.status, account.identityId]);
      await this.audit(client, account.identityId, post.account_id, 'admin.post_removed', id, { version: version + 1, reason });
      await this.notify(client, post.account_id, `post:${id}:removed:${version + 1}`, 'post_removed', 'Your post was removed', reason, id);
      return { post: { id, status: 'removed', version: version + 1 } };
    });
  }

  moderationReasons() {
    return { reasons: MODERATION_REASONS };
  }

  /**
   * One moderation path for posts, products and services (M-020): flag, unflag,
   * move back to draft, hide, restore or delete, always with a listed reason.
   */
  async moderate(account: ActingAccount, kindValue: unknown, idValue: unknown, value: unknown) {
    const kind = moderationTarget(kindValue);
    const target = TARGETS[kind];
    const id = reviewId(idValue, target.label);
    const input = parseModeration(value);
    return this.db.transaction(async (client) => {
      await this.requireStaff(client, account);
      if (kind === 'post') await this.lockPublicationJobs(client, id);
      const found = await client.query<{ account_id: string; version: number; status: string; flagged_at: Date | null; post_id: string | null }>(
        `SELECT ${target.owner} AS account_id,${target.version} AS version,${target.status} AS status,${target.flag} AS flagged_at,${target.post} AS post_id FROM ${target.table} WHERE id=$1 FOR UPDATE`, [id]);
      const row = found.rows[0];
      if (!row || row.status === 'deleted') throw new NotFoundException('Content not found.');
      // Private messages stay private unless a participant reported them.
      if (kind === 'message' && !(await client.query('SELECT 1 FROM message_reports WHERE message_id=$1 LIMIT 1', [id])).rows.length) throw new NotFoundException('Content not found.');
      if (row.version !== input.version) throw new ConflictException('This content changed. Reload before moderating it.');
      await refuseOwnCase(client, account.identityId, row.account_id);
      // A review is also about the one who offers the service.
      const offeredBy = kind === 'review' ? (await client.query<{ account_id: string }>('SELECT seller_account_id AS account_id FROM offering_reviews WHERE id=$1', [id])).rows[0] : undefined;
      if (offeredBy) await refuseOwnCase(client, account.identityId, offeredBy.account_id);
      const status = nextStatus(kind, input.action, row.status);
      if (status === null) throw new ConflictException('That action does not apply to this content now.');
      if (input.action === 'flag' && row.flagged_at) throw new ConflictException('This content is already flagged.');
      if (input.action === 'unflag' && !row.flagged_at) throw new ConflictException('This content is not flagged.');
      const flag = input.action === 'flag' ? 'now()' : input.action === 'unflag' ? 'NULL' : target.flag;
      const version = row.version + 1;
      await client.query(`UPDATE ${target.table} SET ${target.status}=$2,${target.flag}=${flag},${target.version}=$3${target.touch ? ',updated_at=now()' : ''} WHERE id=$1`, [id, status, version]);
      if (input.action === 'delete') {
        if (kind === 'post') {
          await client.query("UPDATE post_attachments SET status='inactive',updated_at=now() WHERE post_id=$1", [id]);
          await client.query("UPDATE jobs SET status='completed',lease_token=NULL,locked_until=NULL,updated_at=now() WHERE kind='publish-post' AND payload->>'postId'=$1", [id]);
        } else if (kind === 'offering') {
          await client.query("UPDATE post_attachments SET status='inactive',updated_at=now() WHERE offering_id=$1", [id]);
        } else if (kind === 'profile') {
          await client.query("UPDATE accounts SET bio='',portrait_asset_id=NULL WHERE id=$1", [id]);
        }
      }
      if (kind === 'message') await client.query("UPDATE message_reports SET status='resolved' WHERE message_id=$1 AND status='pending'", [id]);
      if (kind === 'comment' || kind === 'profile') await this.closeMemberReports(client, account, kind, id);
      const reason = memberReasonLabel(input.reason);
      const message = input.note ? `${reason}. ${input.note}` : reason;
      if (kind === 'post' && ['hide', 'return_to_draft', 'delete'].includes(input.action)) {
        await client.query('UPDATE posts SET processing_message=$2 WHERE id=$1', [id, message]);
      }
      await client.query(`INSERT INTO moderation_actions(target_kind,target_id,target_account_id,action,reason,note,previous_status,new_status,actor_identity_id)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [kind, id, row.account_id, input.action, input.reason, input.note, row.status, status, account.identityId]);
      await this.audit(client, account.identityId, row.account_id, `moderation.${input.action}`, id, { kind, reason: input.reason, note: input.note, from: row.status, to: status, version });
      const notice = OWNER_NOTICE[input.action];
      if (notice) await this.notify(client, row.account_id, `${kind}:${id}:moderation:${version}`, notice.kind, `${notice.title} (${target.noun})`, `${notice.body} Reason: ${message}`, row.post_id);
      return { content: { kind, id, status, flagged: input.action === 'flag' ? true : input.action === 'unflag' ? false : Boolean(row.flagged_at), version } };
    });
  }

  /** Closes a private-message report without any action on the message. */
  async dismissMessageReports(account: ActingAccount, idValue: unknown, value: unknown) {
    const id = reviewId(idValue, 'Message');
    const note = typeof record(value).note === 'string' ? String(record(value).note).trim().slice(0, 2000) : '';
    return this.db.transaction(async (client) => {
      await this.requireStaff(client, account);
      const closed = await client.query<{ account_id: string }>(
        "UPDATE message_reports r SET status='resolved' FROM enquiry_messages m WHERE r.message_id=$1 AND m.id=r.message_id AND r.status='pending' RETURNING m.account_id", [id]);
      if (!closed.rows.length) throw new NotFoundException('No open report for this message.');
      await refuseOwnCase(client, account.identityId, closed.rows[0].account_id);
      await this.audit(client, account.identityId, closed.rows[0].account_id, 'moderation.report_dismissed', id, { kind: 'message', reports: closed.rows.length, note });
      return { dismissed: closed.rows.length };
    });
  }

  /** Closes the open reports of a comment or profile without any action on it. */
  async dismissMemberReports(account: ActingAccount, kindValue: unknown, idValue: unknown, value: unknown) {
    if (kindValue !== 'comment' && kindValue !== 'profile') throw new NotFoundException('Not found.');
    const kind = kindValue;
    const id = reviewId(idValue, kind === 'comment' ? 'Comment' : 'Profile');
    const note = typeof record(value).note === 'string' ? String(record(value).note).trim().slice(0, 2000) : '';
    return this.db.transaction(async (client) => {
      await this.requireStaff(client, account);
      const owner = await client.query<{ account_id: string }>(kind === 'comment' ? 'SELECT account_id FROM post_comments WHERE id=$1' : 'SELECT id AS account_id FROM accounts WHERE id=$1', [id]);
      if (owner.rows[0]) await refuseOwnCase(client, account.identityId, owner.rows[0].account_id);
      const closed = await this.closeMemberReports(client, account, kind, id);
      if (!closed) throw new NotFoundException(`No open report for this ${kind}.`);
      await this.audit(client, account.identityId, owner.rows[0]!.account_id, 'moderation.report_dismissed', id, { kind, reports: closed, note });
      return { dismissed: closed };
    });
  }

  /** Resolves open member reports and tells each reporter it was reviewed. */
  private async closeMemberReports(client: SqlClient, account: ActingAccount, kind: 'comment' | 'profile', id: string) {
    const closed = await client.query<{ id: string; account_id: string }>(
      "UPDATE member_reports SET status='resolved',resolved_by=$3,resolved_at=now() WHERE target_kind=$1 AND target_id=$2 AND status='pending' RETURNING id,account_id", [kind, id, account.identityId]);
    for (const report of closed.rows) {
      await this.notify(client, report.account_id, `member-report:${report.id}:resolved:${Date.now()}`, 'report_reviewed', 'Your report was reviewed', 'A Matlao moderator reviewed your report. Thank you for helping keep Matlao safe.', null);
    }
    return closed.rows.length;
  }

  /**
   * Staff AI panel (M-020): the keywords and article behind a post, with earlier
   * versions. Keywords are never shown to members or the public.
   */
  async staffArticle(account: ActingAccount, idValue: unknown) {
    const id = reviewId(idValue, 'Post');
    return this.db.transaction(async (client) => {
      await this.requireArticleEditor(client, account, id);
      return this.staffArticleView(client, id, account);
    });
  }

  /** Staff edit the article and/or keywords until the creator approves or edits. */
  async staffEditArticle(account: ActingAccount, idValue: unknown, value: unknown) {
    const id = reviewId(idValue, 'Post');
    const body = record(value);
    const version = reviewVersion(body.version);
    const article = body.article === undefined ? undefined : cleanArticle(body.article);
    if (article === null) throw new BadRequestException('Write the article as plain text, without HTML, in up to 50,000 characters.');
    if (article !== undefined && wordCount(article) < MINIMUM_ARTICLE_WORDS) throw new BadRequestException('The article needs at least 300 grounded words.');
    const keywords = body.keywords === undefined ? undefined : cleanKeywords(body.keywords);
    if (keywords === null) throw new BadRequestException('Send keywords as a list of short phrases.');
    // M-221: when no transcript could be made, staff who listened to a public voice note can write down its words.
    const transcript = body.transcript === undefined ? undefined : reviewText(body.transcript, 'Transcript', 16000);
    if (article === undefined && keywords === undefined && transcript === undefined) throw new BadRequestException('Change the article, the keywords or the transcript.');
    return this.db.transaction(async (client) => {
      await this.requireArticleEditor(client, account, id);
      const post = await this.lockEditablePost(client, id, version, account);
      await client.query(`UPDATE posts SET article=coalesce($2,article),article_keywords=coalesce($3,article_keywords),version=version+1,updated_at=now(),
        creator_locked_at=CASE WHEN $4 THEN coalesce(creator_locked_at,now()) ELSE creator_locked_at END WHERE id=$1`,
        [id, article ?? null, keywords ?? null, post.manager]);
      if (transcript !== undefined) {
        const added = await client.query<{ narration_asset_id: string }>(`UPDATE posts SET narration_transcript=$2,processing_message=CASE WHEN article_status='needs_staff' THEN NULL ELSE processing_message END WHERE id=$1 AND ${TRANSCRIPT_MISSING} RETURNING narration_asset_id`, [id, transcript]);
        if (!added.rows.length) throw new ConflictException('A transcript can be added only to a live, public voice note that has none.');
        await keepVersion(client, id, added.rows[0].narration_asset_id, 'staff', transcript, account.identityId);
        await this.audit(client, account.identityId, post.account_id, 'staff.transcript_added', id, { characters: transcript.length });
        await this.notify(client, post.account_id, `post:${id}:transcript:staff`, 'article_ready', 'Your voice note has its words', 'The words of your voice note now show on your post. Open it to check them. You can correct them there.', id);
      }
      if (article !== undefined) await client.query("INSERT INTO article_versions(post_id,article,keywords,source,actor_identity_id) SELECT id,article,article_keywords,'staff',$2 FROM posts WHERE id=$1", [id, account.identityId]);
      // M-023: the AI writer could not ground this live post's article, so staff wrote it. A post past
      // its plan's monthly AI articles (M-146) has no status, only the note saying why.
      if (article !== undefined) {
        const finished = await client.query("UPDATE posts SET article_status='ready',article_origin=coalesce(article_origin,'human_reviewed'),processing_message=NULL WHERE id=$1 AND (article_status IN ('needs_staff','writing') OR (article_status IS NULL AND article_origin IS NULL AND status='published' AND processing_message IS NOT NULL)) RETURNING version", [id]);
        if (finished.rows.length) await this.notify(client, post.account_id, `post:${id}:article:staff`, 'article_ready', 'Your article is ready', 'The AI writer added the article to your post. Open the post to check it, then approve it or edit it.', id);
      }
      await this.audit(client, account.identityId, post.account_id, 'staff.article_edited', id, { article: article !== undefined, transcript: transcript !== undefined ? true : undefined, keywords: keywords ?? undefined, version: version + 1 });
      return this.staffArticleView(client, id, account);
    });
  }

  /** Queues a new article from the stored transcript, post details and keywords. */
  async staffRegenerateArticle(account: ActingAccount, idValue: unknown, value: unknown) {
    const id = reviewId(idValue, 'Post');
    const body = record(value);
    const version = reviewVersion(body.version);
    const keywords = body.keywords === undefined ? undefined : cleanKeywords(body.keywords);
    if (keywords === null) throw new BadRequestException('Send keywords as a list of short phrases.');
    return this.db.transaction(async (client) => {
      await this.requireArticleEditor(client, account, id);
      const post = await this.lockEditablePost(client, id, version, account);
      if (post.article_regeneration === 'pending') throw new ConflictException('A new article is already being written.');
      if (((await this.failedAttempts(client, [id])).get(id) ?? 0) >= ATTEMPT_LIMIT) throw new ConflictException(ATTEMPTS_SPENT);
      const blocked = await aiBlock(client, 'rewrites');
      if (blocked) throw new ConflictException(blocked);
      if (keywords !== undefined) await client.query('UPDATE posts SET article_keywords=$2 WHERE id=$1', [id, keywords]);
      await client.query("UPDATE posts SET article_regeneration='pending',article_regeneration_message=NULL,version=version+1,updated_at=now() WHERE id=$1", [id]);
      await client.query("INSERT INTO jobs(id,kind,payload) VALUES($1,'regenerate-article',$2::jsonb)", [randomUUID(), JSON.stringify({ postId: id, requestedBy: account.identityId, ...(keywords !== undefined ? { keywords } : {}) })]);
      await this.audit(client, account.identityId, post.account_id, 'staff.article_regenerate_requested', id, { keywords: keywords ?? undefined });
      return this.staffArticleView(client, id, account);
    });
  }

  /**
   * Live posts by article state, for staff to find posts with no article or with an
   * article someone other than the AI writer wrote, and to generate them (M-027).
   */
  async articleList(account: ActingAccount, query: Record<string, unknown>) {
    const show = typeof query.show === 'string' && ARTICLE_FILTERS.includes(query.show as ArticleFilter) ? query.show as ArticleFilter : 'needs_article';
    const before = typeof query.before === 'string' && !Number.isNaN(Date.parse(query.before)) ? new Date(query.before).toISOString() : null;
    return this.db.transaction(async (client) => {
      const { managedOnly, manager } = await this.requireArticleStaff(client, account);
      const rows = await client.query<{ id: string; caption: string | null; created_at: Date | string; article_status: string | null; has_article: boolean; regeneration: string | null;
        locked: boolean; managed: boolean; display_name: string; written_by: string }>(
        `WITH live AS (
           SELECT p.id,p.caption,p.created_at,p.article_status,p.article IS NOT NULL AS has_article,p.article_regeneration AS regeneration,
             p.creator_locked_at IS NOT NULL AS locked,a.managed,a.display_name,
             CASE WHEN p.article IS NULL THEN 'none' ELSE coalesce((SELECT CASE WHEN v.source IN ('ai','regenerated') THEN 'ai' ELSE v.source END
               FROM article_versions v WHERE v.post_id=p.id ORDER BY v.created_at DESC,v.id DESC LIMIT 1),'unknown') END AS written_by
           FROM posts p JOIN accounts a ON a.id=p.account_id
           WHERE p.status='published' AND ($1::timestamptz IS NULL OR p.created_at<$1::timestamptz) AND (NOT $3::boolean OR a.managed))
         SELECT * FROM live WHERE CASE $2::text
           WHEN 'needs_article' THEN written_by='none'
           WHEN 'writing' THEN article_status='writing' OR regeneration='pending'
           WHEN 'not_ai' THEN written_by NOT IN ('ai','none')
           WHEN 'ai' THEN written_by='ai'
           ELSE true END
         ORDER BY created_at DESC,id DESC LIMIT 101`, [before, show, managedOnly]);
      const failed = await this.failedAttempts(client, rows.rows.slice(0, 100).map(row => row.id));
      const items = rows.rows.slice(0, 100).map(row => {
        const blockedReason = this.generateBlock({ ...row, locked: row.locked && !(row.managed && manager) }, failed.get(row.id));
        return { id: row.id, title: (row.caption || 'Untitled post').slice(0, 140), owner: row.display_name, managed: row.managed, createdAt: new Date(row.created_at).toISOString(),
          articleStatus: row.article_status ?? (row.has_article ? 'ready' : 'none'), writtenBy: row.written_by, creatorLocked: row.locked,
          regenerating: row.regeneration === 'pending', canGenerate: blockedReason === null, blockedReason };
      });
      return { show, items, next: rows.rows.length > 100 ? items[99].createdAt : null };
    });
  }

  /** Admins and moderators see every live post; account managers see managed accounts only. */
  private async requireArticleStaff(client: SqlClient, account: ActingAccount) {
    const roles = (await client.query<{ role: string }>("SELECT role FROM staff_roles WHERE identity_id=$1 AND role IN ('admin','moderator','account_manager')", [account.identityId])).rows.map(row => row.role);
    if (!roles.length) throw new ForbiddenException('An operator-assigned Matlao review role is required.');
    return { managedOnly: !roles.includes('admin') && !roles.includes('moderator'), manager: roles.includes('account_manager') };
  }

  /**
   * M-221: attempts by the AI writer that were paid for and gave no article, since the last article by
   * anybody or since the words of the voice note were added or corrected. A provider that did not answer does not count.
   */
  private async failedAttempts(client: SqlClient, ids: string[]) {
    const count = async (since: Map<string, Date>) => {
      const rows = await client.query<{ id: string; failed: number }>(
        `SELECT r.post_id AS id,count(*)::int AS failed FROM article_runs r LEFT JOIN unnest($1::uuid[],$2::timestamptz[]) AS s(id,since) ON s.id=r.post_id
         WHERE r.post_id=ANY($1::uuid[]) AND r.outcome='review' AND (r.output_tokens>0 OR r.audio_seconds>0)
           AND r.created_at>greatest(s.since,(SELECT max(v.created_at) FROM article_versions v WHERE v.post_id=r.post_id)) GROUP BY r.post_id`,
        [ids, ids.map(id => since.get(id)?.toISOString() ?? '-infinity')]);
      return new Map(rows.rows.map(row => [row.id, Number(row.failed)]));
    };
    const failed = await count(new Map());
    // The audit record is long: it is read only when a post has reached the limit.
    const spent = [...failed].filter(([, times]) => times >= ATTEMPT_LIMIT).map(([id]) => id);
    if (!spent.length) return failed;
    const added = await client.query<{ id: string; at: Date | string }>(
      "SELECT resource_id AS id,max(created_at) AS at FROM audit_events WHERE action IN ('staff.transcript_added','post.transcript_corrected') AND resource_id=ANY($1::text[]) GROUP BY resource_id", [spent]);
    return added.rows.length ? count(new Map(added.rows.map(row => [row.id, new Date(row.at)]))) : failed;
  }

  private generateBlock(row: { article_status: string | null; has_article: boolean; regeneration: string | null; locked: boolean; managed: boolean }, failed = 0) {
    if (row.locked) return row.managed ? 'An account manager approved or edited this article.' : 'The creator approved or edited this article.';
    if (row.article_status === 'writing') return 'The AI writer is already writing this article.';
    if (row.regeneration === 'pending') return 'A new article is already being written.';
    if (failed >= ATTEMPT_LIMIT) return ATTEMPTS_SPENT;
    return null;
  }

  /**
   * Queue AI articles for up to 100 posts. A post with no article gets a first article;
   * a post with one gets a rewrite that keeps the current article if the writer cannot
   * ground a new one. Posts the creator approved or edited are skipped, except managed
   * posts for account managers (M-020). The work is the AI writer's, not staff's.
   */
  async generateArticles(account: ActingAccount, value: unknown) {
    const body = record(value);
    const ids = Array.isArray(body.postIds) ? [...new Set(body.postIds.map(id => reviewId(id, 'Post')))] : [];
    if (!ids.length || ids.length > 100) throw new BadRequestException('Choose between 1 and 100 posts.');
    return this.db.transaction(async (client) => {
      const { managedOnly, manager } = await this.requireArticleStaff(client, account);
      // Admin AI settings (M-032): staff-requested articles count as rewrites.
      const blocked = await aiBlock(client, 'rewrites');
      if (blocked) throw new ConflictException(blocked);
      const found = await client.query<{ id: string; account_id: string; status: string; article_status: string | null; has_article: boolean; regeneration: string | null; locked: boolean; managed: boolean }>(
        `SELECT p.id,p.account_id,p.status,p.article_status,p.article IS NOT NULL AS has_article,p.article_regeneration AS regeneration,p.creator_locked_at IS NOT NULL AS locked,a.managed
         FROM posts p JOIN accounts a ON a.id=p.account_id WHERE p.id=ANY($1::uuid[]) ORDER BY p.id FOR UPDATE OF p`, [ids]);
      const failed = await this.failedAttempts(client, ids);
      const results: { id: string; queued: boolean; kind?: 'write' | 'rewrite'; reason?: string }[] = [];
      for (const id of ids) {
        const post = found.rows.find(row => row.id === id);
        if (!post || post.status !== 'published') { results.push({ id, queued: false, reason: 'Only live posts can get an AI article.' }); continue; }
        if (managedOnly && !post.managed) { results.push({ id, queued: false, reason: 'Account managers can only generate articles for managed accounts.' }); continue; }
        const reason = this.generateBlock({ ...post, locked: post.locked && !(post.managed && manager) }, failed.get(id));
        if (reason) { results.push({ id, queued: false, reason }); continue; }
        if (!post.has_article) {
          await client.query("UPDATE posts SET article_status='writing',processing_message=NULL,version=version+1,updated_at=now() WHERE id=$1", [id]);
          await client.query("INSERT INTO jobs(id,kind,payload) VALUES($1,'write-article',$2::jsonb)", [randomUUID(), JSON.stringify({ postId: id, requestedBy: account.identityId })]);
        } else {
          await client.query("UPDATE posts SET article_regeneration='pending',article_regeneration_message=NULL,version=version+1,updated_at=now() WHERE id=$1", [id]);
          await client.query("INSERT INTO jobs(id,kind,payload) VALUES($1,'regenerate-article',$2::jsonb)", [randomUUID(), JSON.stringify({ postId: id, requestedBy: account.identityId })]);
        }
        await this.audit(client, account.identityId, post.account_id, 'staff.article_generate_requested', id, { kind: post.has_article ? 'rewrite' : 'write' });
        results.push({ id, queued: true, kind: post.has_article ? 'rewrite' : 'write' });
      }
      return { queued: results.filter(item => item.queued).length, results };
    });
  }

  /**
   * Ordinary posts: staff edit the article and keywords until the creator approves or
   * edits. Managed-account posts: account managers may always edit, and their edit or
   * approval locks the post against other staff (M-020).
   */
  private async lockEditablePost(client: SqlClient, id: string, version: number, account?: ActingAccount) {
    const found = await client.query<{ account_id: string; version: number; status: string; creator_locked_at: Date | null; article_regeneration: string | null; managed: boolean }>(
      'SELECT p.account_id,p.version,p.status,p.creator_locked_at,p.article_regeneration,a.managed FROM posts p JOIN accounts a ON a.id=p.account_id WHERE p.id=$1 FOR UPDATE OF p', [id]);
    const post = found.rows[0];
    if (!post || post.status === 'deleted') throw new NotFoundException('Post not found.');
    const manager = post.managed && account
      ? (await client.query("SELECT 1 FROM staff_roles WHERE identity_id=$1 AND role='account_manager'", [account.identityId])).rows.length > 0 : false;
    if (post.creator_locked_at && !manager) throw new ConflictException(post.managed ? 'A Matlao account manager approved or edited this post. Other staff can now only moderate it.' : 'The creator approved or edited this article. Staff can now only moderate the post.');
    if (!['published', 'hidden', 'returned'].includes(post.status)) throw new ConflictException('Use the review queue for posts that are not live yet.');
    if (post.version !== version) throw new ConflictException('This post changed. Reload before editing its article.');
    return { ...post, manager };
  }

  private async staffArticleView(client: SqlClient, id: string, account: ActingAccount) {
    const found = await client.query<{ article: string | null; article_keywords: string[]; article_origin: string | null; status: string; version: number; creator_locked_at: Date | string | null; article_regeneration: string | null; article_regeneration_message: string | null;
      managed: boolean; manager: boolean; article_status: string | null; processing_message: string | null; transcript_missing: boolean; material: string }>(
      `SELECT p.article,p.article_keywords,p.article_origin,p.status,p.version,p.creator_locked_at,p.article_regeneration,p.article_regeneration_message,p.article_status,p.processing_message,
         a.managed,(a.managed AND EXISTS(SELECT 1 FROM staff_roles r WHERE r.identity_id=$2 AND r.role='account_manager')) AS manager,
         (SELECT count(*)>0 FROM posts t WHERE t.id=p.id AND ${TRANSCRIPT_MISSING}) AS transcript_missing,
         concat_ws(' ',p.narration_transcript,p.caption,p.private_context,(SELECT string_agg(m.description,' ') FROM post_media m WHERE m.post_id=p.id)) AS material
       FROM posts p JOIN accounts a ON a.id=p.account_id WHERE p.id=$1`, [id, account.identityId]);
    const post = found.rows[0];
    if (!post || post.status === 'deleted') throw new NotFoundException('Post not found.');
    const versions = await client.query<{ id: string; article: string; keywords: string[]; source: string; created_at: Date | string; staff: string | null }>(
      `SELECT v.id,v.article,v.keywords,v.source,v.created_at,i.display_name AS staff FROM article_versions v LEFT JOIN identities i ON i.id=v.actor_identity_id
       WHERE v.post_id=$1 ORDER BY v.created_at DESC,v.id LIMIT 20`, [id]);
    const attempts = await client.query<{ id: string; outcome: string; writer_model: string; cost: string; created_at: Date | string }>(
      'SELECT id,outcome,writer_model,estimated_cost_usd AS cost,created_at FROM article_runs WHERE post_id=$1 ORDER BY created_at DESC,id LIMIT 20', [id]);
    const failed = (await this.failedAttempts(client, [id])).get(id) ?? 0;
    return {
      post: { id, status: post.status, version: post.version, article: post.article ?? '', keywords: post.article_keywords ?? [], articleOrigin: post.article_origin,
        creatorLockedAt: post.creator_locked_at ? new Date(post.creator_locked_at).toISOString() : null,
        // The same rule as lockEditablePost: an account manager's own edit locks a curated post for other staff only (M-020).
        lockedBy: post.creator_locked_at ? post.managed ? 'manager' : 'creator' : null, canEdit: !post.creator_locked_at || post.manager,
        needsStaff: post.article_status === 'needs_staff' ? post.processing_message : null, transcriptMissing: post.transcript_missing,
        // The writer uses only what the creator gave (M-018); an article needs 300 words of it.
        littleMaterial: wordCount(post.material) < LITTLE_MATERIAL_WORDS, attemptsSpent: failed >= ATTEMPT_LIMIT ? ATTEMPTS_SPENT : null,
        regeneration: post.article_regeneration ? { state: post.article_regeneration, message: post.article_regeneration_message } : null },
      versions: versions.rows.map(row => ({ id: row.id, article: row.article, keywords: row.keywords, source: row.source, staff: row.staff, createdAt: new Date(row.created_at).toISOString() })),
      attempts: attempts.rows.map(row => ({ id: row.id, written: row.outcome === 'published', model: row.writer_model, estimatedCostUsd: Number(row.cost), createdAt: new Date(row.created_at).toISOString() })),
    };
  }

  /** Matlao-managed accounts (M-020 stage 3, M-022). Account managers only. */
  async managedAccounts(account: ActingAccount) {
    return this.db.transaction(async (client) => {
      const roles = await staffRoles(client, account);
      if (!roles.has('account_manager') && !roles.has('admin')) throw new ForbiddenException('An operator-assigned Matlao account manager role is required.');
      const settings = await curatedSettings(client);
      const rows = await client.query<{ id: string; kind: string; display_name: string; handle: string | null; plan: string; created_at: Date | string; manager: string | null; posts: string; published: string }>(
        `SELECT a.id,a.kind,a.display_name,a.handle,a.plan,a.created_at,i.display_name AS manager,
           (SELECT count(*) FROM posts p WHERE p.account_id=a.id AND p.status<>'deleted')::text AS posts,
           (SELECT count(*) FROM posts p WHERE p.account_id=a.id AND p.status='published')::text AS published
         FROM accounts a LEFT JOIN identities i ON i.id=a.managed_by WHERE a.managed ORDER BY a.created_at DESC,a.id LIMIT 1000`);
      return { isAdmin: roles.has('admin'), staffCanCreate: settings.staffCanCreate, defaultPlan: CURATED_DEFAULT_PLAN,
        items: rows.rows.map(row => ({ id: row.id, displayName: row.display_name, handle: row.handle, plan: row.plan, canSwitchIn: row.kind === 'personal', createdAt: new Date(row.created_at).toISOString(),
        managedBy: row.manager ?? 'Staff member', posts: Number(row.posts), published: Number(row.published) })) };
    });
  }

  /**
   * M-109: an admin creates a curated account at once; an account manager's new account waits
   * for an admin's approval, and only while "Staff can create curated accounts" is on. New
   * curated accounts start on Basic (supersedes M-024's Ultra); an admin can raise it.
   */
  async createManagedAccount(account: ActingAccount, value: unknown) {
    const body = record(value);
    const reason = body.reason === undefined || body.reason === '' ? 'New curated account' : reviewText(body.reason, 'Reason', 500);
    const plan = planInput(body.plan === undefined ? CURATED_DEFAULT_PLAN : body.plan);
    return this.db.transaction(async (client) => {
      const roles = await staffRoles(client, account);
      if (!roles.has('account_manager') && !roles.has('admin')) throw new ForbiddenException('An operator-assigned Matlao account manager role is required.');
      let displayName: string;
      try { displayName = parseDisplayName(body.displayName, { curated: true }); }
      catch (error) { if (error instanceof ContentValidationError) throw new BadRequestException(error.message); throw error; }
      if (roles.has('admin')) {
        const created = await applyChange(client, account.identityId, 'curated_create', null, { displayName, plan }, reason);
        return { account: { id: created.accountId!, displayName, plan, managed: true } };
      }
      if (!(await curatedSettings(client)).staffCanCreate) throw new ForbiddenException('An admin has turned off creating curated accounts.');
      return { pending: true, ...(await openRequest(client, account, 'curated_create', null, { displayName, plan }, reason)) };
    });
  }

  /** M-109: an admin changes a curated account's plan at once; an account manager's change waits for an admin. */
  async setManagedAccountPlan(account: ActingAccount, idValue: unknown, value: unknown) {
    const id = reviewId(idValue, 'Account');
    const body = record(value);
    const plan = planInput(body.plan);
    const reason = body.reason === undefined || body.reason === '' ? 'Curated plan change' : reviewText(body.reason, 'Reason', 500);
    return this.db.transaction(async (client) => {
      const roles = await staffRoles(client, account);
      if (!roles.has('account_manager') && !roles.has('admin')) throw new ForbiddenException('An operator-assigned Matlao account manager role is required.');
      const found = await client.query<{ plan: string }>('SELECT plan FROM accounts WHERE id=$1 AND managed FOR UPDATE', [id]);
      if (!found.rows[0]) throw new NotFoundException('Curated account not found.');
      if (roles.has('admin')) {
        await applyChange(client, account.identityId, 'curated_plan', id, { plan }, reason);
        return { account: { id, plan } };
      }
      if (found.rows[0].plan === plan) return { account: { id, plan } };
      return { account: { id, plan: found.rows[0].plan }, pending: true, ...(await openRequest(client, account, 'curated_plan', id, { plan, from: found.rows[0].plan }, reason)) };
    });
  }

  /** Review staff, or an account manager working on a managed account's post (M-020). */
  private async requireArticleEditor(client: SqlClient, account: ActingAccount, postId: string) {
    const allowed = await client.query(
      `SELECT 1 FROM staff_roles r WHERE r.identity_id=$1 AND (r.role IN ('admin','moderator') OR (r.role='account_manager'
         AND EXISTS(SELECT 1 FROM posts p JOIN accounts a ON a.id=p.account_id WHERE p.id=$2 AND a.managed)))`, [account.identityId, postId]);
    if (!allowed.rows.length) throw new ForbiddenException('An operator-assigned Matlao review role is required.');
  }

  private async requireAccountManager(client: SqlClient, account: ActingAccount) {
    const role = await client.query("SELECT role FROM staff_roles WHERE identity_id=$1 AND role='account_manager'", [account.identityId]);
    if (!role.rows.length) throw new ForbiddenException('An operator-assigned Matlao account manager role is required.');
  }

  /** Flagged, hidden and returned content, newest change first. */
  async moderationQueue(account: ActingAccount) {
    return this.db.transaction(async (client) => {
      await this.requireStaff(client, account);
      const touched = (kind: string, alias: string, fallback: string) => `coalesce((SELECT max(m.created_at) FROM moderation_actions m WHERE m.target_kind='${kind}' AND m.target_id=${alias}.id),${fallback})`;
      // Member reports of comments and profiles (launch checklist 2.3).
      const pending = (kind: string, alias: string) => `EXISTS(SELECT 1 FROM member_reports r WHERE r.target_kind='${kind}' AND r.target_id=${alias}.id AND r.status='pending')`;
      const reasons = (kind: string, alias: string) => `ARRAY(SELECT r.reason FROM member_reports r WHERE r.target_kind='${kind}' AND r.target_id=${alias}.id AND r.status='pending' ORDER BY r.created_at)`;
      const reported = (kind: string, alias: string, base: string) => `greatest(${base},(SELECT max(r.created_at) FROM member_reports r WHERE r.target_kind='${kind}' AND r.target_id=${alias}.id AND r.status='pending'))`;
      const rows = await client.query<{ kind: string; id: string; title: string; status: string; flagged: boolean; owner: string; updated_at: Date | string; post_id: string | null; reports: string[] | null }>(
        `SELECT * FROM (
           SELECT 'post' AS kind,p.id,coalesce(nullif(p.caption,''),'Untitled post') AS title,p.status,p.flagged_at IS NOT NULL AS flagged,a.display_name AS owner,p.updated_at,p.id AS post_id,NULL::text[] AS reports
           FROM posts p JOIN accounts a ON a.id=p.account_id WHERE p.flagged_at IS NOT NULL OR p.status IN ('hidden','returned')
           UNION ALL
           SELECT 'offering',o.id,o.name,o.status,o.flagged_at IS NOT NULL,a.display_name,o.updated_at,NULL::uuid,NULL::text[]
           FROM content_offerings o JOIN accounts a ON a.id=o.account_id WHERE o.flagged_at IS NOT NULL OR o.status IN ('hidden','returned')
           UNION ALL
           SELECT 'comment',c.id,c.body,c.status,c.flagged_at IS NOT NULL,a.display_name,${reported('comment', 'c', touched('comment', 'c', 'c.created_at'))},c.post_id,${reasons('comment', 'c')}
           FROM post_comments c JOIN accounts a ON a.id=c.account_id WHERE c.flagged_at IS NOT NULL OR c.status='hidden' OR ${pending('comment', 'c')}
           UNION ALL
           SELECT 'profile',a.id,'Profile photo and bio of '||a.display_name,a.profile_status,a.profile_flagged_at IS NOT NULL,a.display_name,${reported('profile', 'a', touched('profile', 'a', 'a.created_at'))},NULL::uuid,${reasons('profile', 'a')}
           FROM accounts a WHERE a.profile_flagged_at IS NOT NULL OR a.profile_status='hidden' OR ${pending('profile', 'a')}
           UNION ALL
           SELECT 'review',r.id,r.body,r.status,r.flagged_at IS NOT NULL,a.display_name,${touched('review', 'r', 'r.created_at')},NULL::uuid,NULL::text[]
           FROM offering_reviews r JOIN accounts a ON a.id=r.reviewer_account_id WHERE r.flagged_at IS NOT NULL OR r.status='hidden'
           UNION ALL
           SELECT 'product_review',r.id,r.body,r.status,r.flagged_at IS NOT NULL,a.display_name,${touched('product_review', 'r', 'r.created_at')},NULL::uuid,NULL::text[]
           FROM shop_product_reviews r JOIN accounts a ON a.id=r.reviewer_account_id WHERE r.flagged_at IS NOT NULL OR r.status='hidden'
           UNION ALL
           SELECT 'message',m.id,m.body,m.status,m.flagged_at IS NOT NULL,a.display_name,${touched('message', 'm', 'm.created_at')},NULL::uuid,
             ARRAY(SELECT r.reason FROM message_reports r WHERE r.message_id=m.id AND r.status='pending' ORDER BY r.created_at)
           FROM enquiry_messages m JOIN accounts a ON a.id=m.account_id
           WHERE EXISTS(SELECT 1 FROM message_reports r WHERE r.message_id=m.id) AND (m.flagged_at IS NOT NULL OR m.status='hidden'
             OR EXISTS(SELECT 1 FROM message_reports r WHERE r.message_id=m.id AND r.status='pending'))
         ) items WHERE status NOT IN ('removed','deleted') ORDER BY updated_at DESC,id LIMIT 100`);
      return { items: rows.rows.map(row => ({ kind: row.kind, id: row.id, title: row.title.slice(0, 280), status: row.status, flagged: row.flagged, owner: row.owner, updatedAt: new Date(row.updated_at).toISOString(),
        ...(row.kind === 'comment' && row.post_id ? { postId: row.post_id } : {}), ...(row.reports?.length ? { reports: row.reports } : {}) })) };
    });
  }

  async moderationHistory(account: ActingAccount, kindValue: unknown, idValue: unknown) {
    const kind = moderationTarget(kindValue);
    const id = reviewId(idValue, 'Content');
    return this.db.transaction(async (client) => {
      await this.requireStaff(client, account);
      const config = TARGETS[kind];
      const found = await client.query<{ status: string; version: number; flagged_at: Date | null }>(`SELECT ${config.status} AS status,${config.version} AS version,${config.flag} AS flagged_at FROM ${config.table} WHERE id=$1`, [id]);
      const target = found.rows[0];
      if (!target || target.status === 'deleted') throw new NotFoundException('Content not found.');
      if (kind === 'message' && !(await client.query('SELECT 1 FROM message_reports WHERE message_id=$1 LIMIT 1', [id])).rows.length) throw new NotFoundException('Content not found.');
      const rows = await client.query<{ id: string; action: string; reason: string; note: string; previous_status: string; new_status: string; created_at: Date | string; actor_name: string | null }>(
        `SELECT m.id,m.action,m.reason,m.note,m.previous_status,m.new_status,m.created_at,i.display_name AS actor_name
         FROM moderation_actions m LEFT JOIN identities i ON i.id=m.actor_identity_id
         WHERE m.target_kind=$1 AND m.target_id=$2 ORDER BY m.created_at DESC,m.id LIMIT 200`, [kind, id]);
      return { current: { status: target.status, version: target.version, flagged: Boolean(target.flagged_at) }, items: rows.rows.map(row => ({ id: row.id, action: row.action, reason: row.reason, reasonLabel: reasonLabel(row.reason), note: row.note,
        from: row.previous_status, to: row.new_status, staff: row.actor_name ?? 'Staff member', createdAt: new Date(row.created_at).toISOString() })) };
    });
  }

  /**
   * Members' requests for another review of a report they made (M-083). Staff see the
   * original report, the request and a link to the item, act on the item with the
   * usual moderation tools if needed, then record whether the decision was kept or changed.
   */
  async reportAppeals(account: ActingAccount) {
    return this.db.transaction(async (client) => {
      await this.requireStaff(client, account);
      const rows = await client.query<{ id: string; source: string; report_id: string; reason: string; created_at: Date | string; member: string;
        kind: string | null; target_id: string | null; post_id: string | null; report_reason: string | null; report_details: string | null; reviewed_at: Date | string | null; review_note: string | null }>(
        `SELECT ap.id,ap.source,ap.report_id,ap.reason,ap.created_at,a.display_name AS member,
           coalesce(CASE WHEN cr.id IS NULL THEN NULL WHEN cr.attachment_id IS NULL THEN 'post' ELSE 'service' END,mr.target_kind,CASE WHEN xr.id IS NULL THEN NULL ELSE 'message' END) AS kind,
           coalesce(cr.post_id,mr.target_id,xm.enquiry_id) AS target_id,coalesce(cr.post_id,c.post_id) AS post_id,
           coalesce(cr.reason,mr.reason,xr.reason) AS report_reason,coalesce(cr.details,mr.details,xr.details) AS report_details,
           coalesce(cr.resolved_at,mr.resolved_at) AS reviewed_at,cr.resolution_note AS review_note
         FROM report_appeals ap JOIN accounts a ON a.id=ap.account_id
         LEFT JOIN content_reports cr ON ap.source='content' AND cr.id=ap.report_id
         LEFT JOIN member_reports mr ON ap.source='member' AND mr.id=ap.report_id
         LEFT JOIN post_comments c ON mr.target_kind='comment' AND c.id=mr.target_id
         LEFT JOIN message_reports xr ON ap.source='message' AND xr.id=ap.report_id
         LEFT JOIN enquiry_messages xm ON xm.id=xr.message_id
         WHERE ap.status='pending' ORDER BY ap.created_at,ap.id LIMIT 100`);
      return { items: rows.rows.map((row) => ({
        id: row.id, kind: row.kind, reportId: row.report_id, targetId: row.target_id, postId: row.post_id, member: row.member,
        reason: row.reason, report: { reason: row.report_reason, reasonLabel: row.report_reason ? reasonLabel(row.report_reason) : null, details: row.report_details ?? '',
          reviewedAt: row.reviewed_at ? new Date(row.reviewed_at).toISOString() : null, note: row.review_note },
        createdAt: new Date(row.created_at).toISOString(),
      })) };
    });
  }

  async decideReportAppeal(account: ActingAccount, idValue: unknown, value: unknown) {
    const id = reviewId(idValue, 'Appeal');
    return this.db.transaction(async (client) => {
      await this.requireStaff(client, account);
      const body = record(value);
      if (body.outcome !== 'kept' && body.outcome !== 'changed') throw new BadRequestException('Choose whether the decision was kept or changed.');
      const note = reviewText(body.note, 'Note to the member', 800);
      if (!note.trim()) throw new BadRequestException('Tell the member what was decided.');
      const found = await client.query<{ account_id: string; status: string; source: string; report_id: string }>('SELECT account_id,status,source,report_id FROM report_appeals WHERE id=$1 FOR UPDATE', [id]);
      const appeal = found.rows[0];
      if (!appeal) throw new NotFoundException('Appeal not found.');
      if (appeal.status !== 'pending') throw new ConflictException('This appeal has already been decided.');
      // Neither the member who asks again nor the one the report was about.
      const about = await client.query<{ account_id: string }>(
        `SELECT p.account_id FROM content_reports r JOIN posts p ON p.id=r.post_id WHERE $1='content' AND r.id=$2
         UNION SELECT pa.provider_account_id FROM content_reports r JOIN post_attachments pa ON pa.id=r.attachment_id WHERE $1='content' AND r.id=$2
         UNION SELECT c.account_id FROM member_reports r JOIN post_comments c ON r.target_kind='comment' AND c.id=r.target_id WHERE $1='member' AND r.id=$2
         UNION SELECT r.target_id FROM member_reports r WHERE $1='member' AND r.target_kind='profile' AND r.id=$2
         UNION SELECT m.account_id FROM message_reports r JOIN enquiry_messages m ON m.id=r.message_id WHERE $1='message' AND r.id=$2`, [appeal.source, appeal.report_id]);
      for (const side of [appeal, ...about.rows]) await refuseOwnCase(client, account.identityId, side.account_id);
      await client.query('UPDATE report_appeals SET status=$2,decided_by=$3,decided_at=now(),decision_note=$4 WHERE id=$1', [id, body.outcome, account.identityId, note]);
      await this.audit(client, account.identityId, appeal.account_id, 'admin.report_appeal_decided', id, { source: appeal.source, reportId: appeal.report_id, outcome: body.outcome, note });
      await this.notify(client, appeal.account_id, `report-appeal:${id}`, 'report_reviewed',
        body.outcome === 'changed' ? 'We changed our decision on your report' : 'We looked at your report again', note, null);
      return { appeal: { id, status: body.outcome } };
    });
  }

  async resolveReport(account: ActingAccount, idValue: unknown, value: unknown) {
    const id = reviewId(idValue, 'Report');
    return this.db.transaction(async (client) => {
      await this.requireStaff(client, account);
      const body = record(value);
      if (body.resolution !== 'resolved' && body.resolution !== 'dismissed') throw new BadRequestException('Choose resolved or dismissed.');
      const note = reviewText(body.note, 'Review note', 3000);
      const result = await client.query<{ post_id: string; account_id: string; status: string; attachment_id: string | null }>('SELECT post_id,account_id,status,attachment_id FROM content_reports WHERE id=$1 FOR UPDATE', [id]);
      const report = result.rows[0];
      if (!report) throw new NotFoundException('Report not found.');
      if (!['pending','reviewing'].includes(report.status)) throw new ConflictException('This report has already been reviewed.');
      const about = await client.query<{ account_id: string }>('SELECT account_id FROM posts WHERE id=$1 UNION SELECT provider_account_id FROM post_attachments WHERE id=$2', [report.post_id, report.attachment_id]);
      for (const side of about.rows) await refuseOwnCase(client, account.identityId, side.account_id);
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
      const found = await client.query<{ name: string; parent_name: string; country_code: string; status: string; resolved_place_id: string | null; provisional_place_id: string | null }>('SELECT * FROM place_requests WHERE id=$1 FOR UPDATE', [id]);
      const request = found.rows[0];
      if (!request) throw new NotFoundException('Place request not found.');
      if (request.status !== 'pending') throw new ConflictException('This place request has already been reviewed.');
      const provisional = request.provisional_place_id;
      let placeId: string;
      let requestStatus: 'approved' | 'merged' = 'approved';
      if (body.existingPlaceId) {
        placeId = reviewId(body.existingPlaceId, 'Existing locality');
        const place = await client.query("SELECT id FROM places WHERE id=$1 AND status='approved' AND is_fine AND country_code=$2 FOR SHARE", [placeId, request.country_code]);
        if (!place.rows.length) throw new BadRequestException('Choose an approved fine locality in the requested country.');
        requestStatus = 'merged';
        // Everything on the provisional place moves to the existing one (M-088).
        if (provisional) await mergePlaceInto(client, provisional, placeId);
      } else {
        if (typeof body.kind !== 'string' || !FINE_KINDS.has(body.kind)) throw new BadRequestException('Choose town, village, hamlet, suburb, neighbourhood or locality.');
        const name = reviewText(body.name ?? request.name, 'Locality name', 160);
        const parentName = reviewText(body.parentName ?? request.parent_name, 'Parent area', 160);
        const regionName = reviewText(body.regionName, 'Region', 160, false);
        const broad = await client.query(
          `SELECT id FROM places WHERE country_code=$1 AND is_fine=false AND status='approved'
           AND name_keys LIKE '%|' || $2 || '|%' LIMIT 1`, [request.country_code, placeKey(name)],
        );
        if (broad.rows.length) throw new BadRequestException('This name identifies an existing broad place. Review a finer area instead.');
        const duplicate = await client.query(
          "SELECT id FROM places WHERE country_code=$1 AND split_part(name_keys,'|',2)=$2 AND lower(coalesce(parent_name,''))=lower($3) AND status='approved' AND is_fine AND id<>coalesce($4::uuid,'00000000-0000-0000-0000-000000000000') LIMIT 1",
          [request.country_code, placeKey(name), parentName, provisional],
        );
        if (duplicate.rows.length) throw new ConflictException('A matching locality already exists. Find it under “Same as a place we have” to merge this request.');
        if (provisional) {
          // Approve the provisional place itself, so posts already using it keep their place.
          placeId = provisional;
          await client.query(
            `UPDATE places SET name=$2,parent_name=$3,region_name=$4,kind=$5,status='approved',source='staff_review',updated_at=now() WHERE id=$1`,
            [placeId, name, parentName, regionName || null, body.kind],
          );
        } else {
          placeId = randomUUID();
          await client.query(
            `INSERT INTO places(id,name,parent_name,region_name,country_code,kind,is_fine,status,source,source_id)
             VALUES($1,$2,$3,$4,$5,$6,true,'approved','staff_review',$7)`, [placeId, name, parentName, regionName || null, request.country_code, body.kind, id],
          );
        }
      }
      await client.query('UPDATE place_requests SET status=$2,resolved_place_id=$3 WHERE id=$1', [id, requestStatus, placeId]);
      await client.query('INSERT INTO place_reviews(id,request_id,place_id,reviewer_identity_id,evidence_note,source_url) VALUES($1,$2,$3,$4,$5,$6)', [randomUUID(), id, placeId, account.identityId, evidence, sourceUrl]);
      await this.audit(client, account.identityId, account.accountId, 'admin.place_approved', placeId, { requestId: id, requestStatus, sourceUrl });
      const place = await client.query<{ id: string; name: string; parent_name: string; country_code: string }>('SELECT id,name,parent_name,country_code FROM places WHERE id=$1', [placeId]);
      const row = place.rows[0]!;
      return { place: { id: row.id, name: row.name, parentName: row.parent_name, countryCode: row.country_code.trim() }, request: { id, status: requestStatus } };
    });
  }

  /**
   * Turn down a place request (M-088): the provisional place is retired, so nobody can choose it
   * again. Posts already using it keep the name the member typed; the note says why.
   */
  async rejectPlace(account: ActingAccount, idValue: unknown, value: unknown) {
    const id = reviewId(idValue, 'Place request');
    return this.db.transaction(async (client) => {
      await this.requireStaff(client, account);
      const body = record(value);
      const note = reviewText(body.note, 'Reason', 500);
      if (note.length < 5) throw new BadRequestException('Say briefly why this place was not added.');
      const found = await client.query<{ status: string; provisional_place_id: string | null }>('SELECT status,provisional_place_id FROM place_requests WHERE id=$1 FOR UPDATE', [id]);
      const request = found.rows[0];
      if (!request) throw new NotFoundException('Place request not found.');
      if (request.status !== 'pending') throw new ConflictException('This place request has already been reviewed.');
      await client.query("UPDATE place_requests SET status='rejected',review_note=$2 WHERE id=$1", [id, note]);
      if (request.provisional_place_id) await client.query("UPDATE places SET status='retired',updated_at=now() WHERE id=$1 AND status='pending'", [request.provisional_place_id]);
      await this.audit(client, account.identityId, account.accountId, 'admin.place_rejected', request.provisional_place_id, { requestId: id });
      return { request: { id, status: 'rejected' } };
    });
  }

  /** `country` is where the reader connects from: news of the Shop is left out where the Shop is hidden (M-218). */
  async notifications(account: ActingAccount, country: string | null = null) {
    const shop = shopShownIn((await loadShopVisibility(this.db)).settings, country);
    const result = await this.db.query<{ id: string; kind: string; title: string; body: string; post_id: string | null; event_key: string; created_at: Date; read_at: Date | null }>(
      'SELECT id,kind,title,body,post_id,event_key,created_at,read_at FROM notifications WHERE account_id=$1 AND NOT (kind = ANY($2::text[]))' + (shop ? '' : ` AND NOT ${SHOP_NOTICE}`) + ' ORDER BY created_at DESC,id DESC LIMIT 100',
      [account.accountId, await this.hiddenNotificationKinds(account.accountId)],
    );
    return { items: result.rows.map((notification) => ({ id: notification.id, kind: notification.kind, title: notification.title, body: notification.body, postId: notification.post_id, link: linkFor({ kind: notification.kind, eventKey: notification.event_key, postId: notification.post_id }), createdAt: new Date(notification.created_at).toISOString(), readAt: notification.read_at ? new Date(notification.read_at).toISOString() : null })) };
  }

  /** Kinds the member switched off in notification settings (M-062); safety, moderation and billing notices always show. */
  private async hiddenNotificationKinds(accountId: string) {
    const row = (await this.db.query<{ value: unknown }>('SELECT value FROM notification_settings WHERE account_id=$1', [accountId])).rows[0];
    return hiddenKinds(readPushSettings(row?.value));
  }

  async markNotificationRead(account: ActingAccount, idValue: unknown) {
    const id = reviewId(idValue, 'Notification');
    const result = await this.db.query<{ id: string; read_at: Date }>('UPDATE notifications SET read_at=coalesce(read_at,now()) WHERE id=$1 AND account_id=$2 RETURNING id,read_at', [id, account.accountId]);
    const notification = result.rows[0];
    if (!notification) throw new NotFoundException('Notification not found.');
    return { notification: { id, readAt: new Date(notification.read_at).toISOString() } };
  }

  /** Article writer choice, prices and spend (M-019). Admins only, not moderators. */
  async articleSettings(account: ActingAccount) {
    return this.db.transaction(async (client) => {
      await this.requireAdmin(client, account);
      return this.articleSettingsView(client);
    });
  }

  async updateArticleSettings(account: ActingAccount, value: unknown) {
    const body = record(value);
    const version = body.version;
    if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 0) throw new BadRequestException('Reload settings before saving.');
    let settings;
    try { settings = parseArticleSettings(body.settings); } catch (error) {
      if (error instanceof ArticleSettingsError) throw new BadRequestException(error.message);
      throw error;
    }
    return this.db.transaction(async (client) => {
      await this.requireAdmin(client, account);
      const current = await client.query<{ version: number }>("SELECT version FROM platform_settings WHERE key='articles' FOR UPDATE");
      if ((current.rows[0]?.version ?? 0) !== version) throw new ConflictException('Article settings changed in another tab. Reload them before saving.');
      await client.query(`INSERT INTO platform_settings(key,value,version,updated_by,updated_at) VALUES('articles',$1::jsonb,1,$2,now())
        ON CONFLICT(key) DO UPDATE SET value=excluded.value,version=platform_settings.version+1,updated_by=excluded.updated_by,updated_at=now()`,
      [JSON.stringify(settings), account.identityId]);
      await this.audit(client, account.identityId, account.accountId, 'article_settings.update', 'articles', { writer: settings.writer, model: settings.models[settings.writer] });
      return this.articleSettingsView(client);
    });
  }

  private async articleSettingsView(client: SqlClient) {
    const rows = await client.query<{ key: string; value: unknown; version: number; updated_at: Date | string }>("SELECT key,value,version,updated_at FROM platform_settings WHERE key IN ('articles','article_worker')");
    const saved = rows.rows.find(row => row.key === 'articles');
    const worker = rows.rows.find(row => row.key === 'article_worker');
    const settings = storedArticleSettings(saved?.value);
    const spend = await client.query<{ writer_provider: string; writer_model: string; runs: string; published: string; cost: string | null; unwritten_cost: string | null }>(
      `SELECT writer_provider,writer_model,count(*) AS runs,count(*) FILTER (WHERE outcome='published') AS published,sum(estimated_cost_usd) AS cost,
         sum(estimated_cost_usd) FILTER (WHERE outcome='review') AS unwritten_cost
       FROM article_runs WHERE created_at>now()-interval '30 days' GROUP BY writer_provider,writer_model ORDER BY writer_provider,writer_model`);
    return {
      settings, version: saved?.version ?? 0, saved: Boolean(saved), updatedAt: saved ? new Date(saved.updated_at).toISOString() : null,
      pricesCheckedOn: PRICES_CHECKED_ON, transcription: TRANSCRIPTION, typicalArticle: TYPICAL_ARTICLE,
      options: articleEstimates(settings),
      worker: worker ? worker.value : null,
      health: await this.articleHealth(client, (worker?.value ?? null) as WorkerStatus, settings.writer),
      lastThirtyDays: spend.rows.map(row => ({ provider: row.writer_provider, model: row.writer_model, runs: Number(row.runs), published: Number(row.published), estimatedCostUsd: Number(row.cost ?? 0), withoutArticleUsd: Number(row.unwritten_cost ?? 0) })),
    };
  }

  /**
   * On/off switches, prices, monthly budget and spend for every AI feature that costs
   * money (M-032). Admins only. The operator's environment keys still apply.
   */
  async aiSettings(account: ActingAccount) {
    return this.db.transaction(async (client) => {
      await this.requireAdmin(client, account);
      return this.aiSettingsView(client);
    });
  }

  async updateAiSettings(account: ActingAccount, value: unknown) {
    const body = record(value);
    const version = body.version;
    if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 0) throw new BadRequestException('Reload settings before saving.');
    let controls;
    try { controls = parseAiControls(body.controls); } catch (error) {
      if (error instanceof AiControlsError) throw new BadRequestException(error.message);
      throw error;
    }
    return this.db.transaction(async (client) => {
      await this.requireAdmin(client, account);
      const current = await client.query<{ version: number }>("SELECT version FROM platform_settings WHERE key='ai_controls' FOR UPDATE");
      if ((current.rows[0]?.version ?? 0) !== version) throw new ConflictException('AI settings changed in another tab. Reload them before saving.');
      await client.query(`INSERT INTO platform_settings(key,value,version,updated_by,updated_at) VALUES('ai_controls',$1::jsonb,1,$2,now())
        ON CONFLICT(key) DO UPDATE SET value=excluded.value,version=platform_settings.version+1,updated_by=excluded.updated_by,updated_at=now()`,
      [JSON.stringify(controls), account.identityId]);
      await this.audit(client, account.identityId, account.accountId, 'ai_settings.update', 'ai_controls', { features: controls.features, imageModel: controls.imageModel, monthlyBudgetUsd: controls.monthlyBudgetUsd, autoUpdatePrices: controls.autoUpdatePrices });
      return this.aiSettingsView(client);
    });
  }

  /** Read the providers' published prices now and show what differs. Nothing changes yet. */
  async checkAiPrices(account: ActingAccount) {
    await this.db.transaction(client => this.requireAdmin(client, account));
    await runPriceCheck(this.db);
    return this.db.transaction(async (client) => {
      await this.audit(client, account.identityId, account.accountId, 'ai_settings.prices_checked', 'ai_price_check', {});
      return this.aiSettingsView(client);
    });
  }

  /** Apply published prices from the last check, all of them or the chosen ones. */
  async applyAiPrices(account: ActingAccount, value: unknown) {
    const body = record(value);
    const keys = body.keys === undefined ? undefined : Array.isArray(body.keys) && body.keys.every(key => typeof key === 'string' && key.length <= 100) && body.keys.length <= 50 ? body.keys as string[] : null;
    if (keys === null) throw new BadRequestException('Choose prices from the last check.');
    return this.db.transaction(async (client) => {
      await this.requireAdmin(client, account);
      const check = await storedPriceCheck(client);
      if (!check) throw new ConflictException('Check prices first.');
      if (Date.now() - Date.parse(check.checkedAt) > 7 * 24 * 60 * 60 * 1000) throw new ConflictException('The last price check is more than a week old. Check prices again first.');
      const result = await applyStoredPrices(client, { automatic: false, keys, actor: account.identityId });
      await this.audit(client, account.identityId, account.accountId, 'ai_settings.prices_applied', 'ai_price_check', { applied: result.applied });
      return { ...(await this.aiSettingsView(client)), applied: result.applied };
    });
  }

  private async aiSettingsView(client: SqlClient) {
    const { controls, version, saved } = await loadAiControls(client);
    const articles = storedArticleSettings((await client.query<{ value: unknown }>("SELECT value FROM platform_settings WHERE key='articles'")).rows[0]?.value);
    const worker = (await client.query<{ value: WorkerStatus }>("SELECT value FROM platform_settings WHERE key='article_worker'")).rows[0]?.value ?? null;
    const spend = await monthSpend(client);
    const check = await storedPriceCheck(client);
    const budget = controls.monthlyBudgetUsd;
    return {
      controls, version, saved,
      features: AI_FEATURES.map(feature => ({ feature, label: AI_FEATURE_LABELS[feature], on: controls.features[feature], spentThisMonthUsd: spend.byFeature[feature] })),
      spend: { monthStart: new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)).toISOString(), totalUsd: spend.totalUsd, budgetUsd: budget,
        remainingUsd: budget === null ? null : Math.max(0, Math.round((budget - spend.totalUsd) * 1e6) / 1e6), budgetReached: budget !== null && spend.totalUsd >= budget },
      imageModels: [...IMAGE_MODELS],
      // Whether the worker has the keys a feature needs. Yes/no only; keys never leave the server.
      operator: worker ? { autoArticles: worker.autoArticles, openai: worker.writers?.openai ?? false, anthropic: worker.writers?.anthropic ?? false, reportedAt: worker.reportedAt } : null,
      priceCheck: check ? refreshCheck(check, articles, controls) : null,
      priceSources: PRICE_SOURCES, autoApplyFactor: AUTO_APPLY_FACTOR,
    };
  }

  /** Queue and article health for the admin settings page. Counts only, no content. */
  private async articleHealth(client: SqlClient, worker: WorkerStatus, writer: 'openai' | 'anthropic') {
    const jobs = await client.query<{ kind: string; status: string; count: string; oldest: Date | string | null }>(
      `SELECT kind,status,count(*)::text AS count,min(created_at) AS oldest FROM jobs
       WHERE kind IN ('publish-post','write-article','regenerate-article') AND (status IN ('pending','running','blocked') OR updated_at>now()-interval '24 hours')
       GROUP BY kind,status ORDER BY kind,status`);
    const articles = await client.query<{ writing: string; needs_staff: string }>(
      "SELECT count(*) FILTER (WHERE article_status='writing' AND status<>'deleted')::text AS writing,count(*) FILTER (WHERE article_status='needs_staff' AND status='published')::text AS needs_staff FROM posts");
    const limitRow = await client.query<{ value: ProviderLimit }>("SELECT value FROM platform_settings WHERE key='provider_limit'");
    const now = new Date();
    const rows = jobs.rows.map(row => ({ kind: row.kind, status: row.status, count: Number(row.count), oldest: row.oldest ? new Date(row.oldest).toISOString() : null }));
    const sum = (status: string) => rows.filter(row => row.status === status).reduce((total, row) => total + row.count, 0);
    const pendingOldest = rows.filter(row => row.status === 'pending' && row.oldest).map(row => Date.parse(row.oldest!)).sort((a, b) => a - b)[0];
    const counts = { blocked: sum('blocked'), failed: sum('failed'), pendingOldestMinutes: pendingOldest === undefined ? null : (now.getTime() - pendingOldest) / 60_000,
      articlesWriting: Number(articles.rows[0]?.writing ?? 0), articlesNeedingStaff: Number(articles.rows[0]?.needs_staff ?? 0) };
    const providerLimit = limitRow.rows[0]?.value ?? null;
    return {
      jobs: rows,
      articlesWriting: counts.articlesWriting,
      articlesNeedingStaff: counts.articlesNeedingStaff,
      providerLimit: providerLimit ? { provider: providerLimit.provider, reason: providerLimit.reason, since: providerLimit.since ?? null, lastSeen: providerLimit.lastSeen ?? null } : null,
      suggestions: articleSuggestions({ now, worker, writer, limit: providerLimit, counts }),
    };
  }

  private async requireAdmin(client: SqlClient, account: ActingAccount) {
    const role = await client.query("SELECT role FROM staff_roles WHERE identity_id=$1 AND role='admin'", [account.identityId]);
    if (!role.rows.length) throw new ForbiddenException('An operator-assigned Matlao admin role is required.');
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

function moderationTarget(value: unknown): ModerationTarget {
  if (MODERATION_TARGETS.includes(value as ModerationTarget)) return value as ModerationTarget;
  throw new BadRequestException('Choose something to moderate.');
}

/** Moves every reference from one place to another and marks the first as merged into it (M-088). */
