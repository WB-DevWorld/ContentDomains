import { MAX_SEARCH_WORDS, exactQuery, isLookWord, isTradeWord, searchWords, wordQuery, wordStyles } from './search-words.js';
import { SearchPlaces, countryLabel, type SearchArea } from './search-places.js';
import { lookName, parseAskSettings } from './asks.js';
import { HAIR_WORDS, closestWord, isWorkWord, otherSearches, readSearch, type OfferTerms, type ReadSearch, type SearchNote } from './search-help.js';
import { loadBookingSettings } from '../bookings/booking-settings.js';
import { deactivatedAmong, deactivationNotice, refuseWhileHeld } from './deactivation.js';
import { organizationTypeView } from '../auth/organization-types.js';
import { allowance, loadSettings } from '../billing/plan-settings.js';
import { narrationSeconds, videosUsed } from '../billing/monthly-use.js';
import { cleanArticle, MINIMUM_ARTICLE_WORDS, wordCount } from '../enrichment/enrichment.js';
import { ConflictException, Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { randomBytes, randomUUID } from 'node:crypto';
import { DatabaseService } from '../database.js';
import { authorChoiceSql, chooseForPost, providerAddedSql, tellRecommended } from './attachments.js';
import type { Rows, SqlClient } from '../database.js';
import { placeKey } from './place-key.js';
import { distanceMeters } from '../places/places-import.js';
import { captionTags, feedAnchor, isAfterFeedAnchor, rankFeedRows } from './feed-rank.js';
import {
  biographyParts, ContentValidationError, OTHER_AREAS_ONLY, STYLE_CATEGORIES, countryCodeInput, DraftConflictError, encodeCursor, encodeRankCursor, fingerprint, linksAllowed, objectInput, parseDraftInput, parseDraftRevision,
  MAX_LIST_OFFSET, encodeOffsetCursor, parseOffsetCursor, parseCursor, parseFeedDomain, parseFeedMode, parseFeedSeed, parseFeedStyle, parseOfferTerms, parseInterests, parseLimit, parseOfferingInput, parseProfilePatch, DISPLAY_NAME_DAYS,
  parseOptionalTag, parsePostInput, parseRankCursor, hashtagsInput, publicBiography, textInput, uuidInput, validateOfferingAssets, validatePostAssets,
} from './content.policy.js';
import type { FeedModeName } from './content.policy.js';
import type { AssetEvidence } from './content.policy.js';
import { requireDifferentServiceAreas, sameServiceAreas } from './content.attachment-policy.js';
import { requireOfferingRoom } from './content.reviews.js';
import { MODERATION_REASONS } from '../admin/moderation.policy.js';
import { readWhatsapp, saveWhatsapp } from './whatsapp.js';
import { listContacts, removeContact, saveContact } from './contacts.js';
import { keepVersion, transcriptState } from './transcripts.js';
import { enforceWriteLimit } from './write-limits.js';
import { loadAdsSettings } from '../promotions/ads-settings.js';
import { assertOpenDomain } from './content-domains.js';
import { claimHandle, holdHandle } from './handle-holds.js';
import {
  assetSeenSql, checkSharedPeople, collectionSeenSql, linkKey, newLinkToken, parseSharedIds, parseVisibility,
  portraitSql, postSeenSql, privacyView, replaceShares, requirePlanFor, setMediaVisibility, sharedPeople,
} from './privacy.js';
export { COLLECTION_PLAN, PLAN_ORDER } from './privacy.js';

export interface ActingAccount {
  identityId: string;
  accountId: string;
  plan: string;
  displayName: string;
  /** The country this request comes from, where a sale depends on it (M-235). */
  seenIn?: string | null;
}

/** Request facts a search passes to paid promotion (M-058); never trusted for identity. */
export interface SearchContext { userAgent: string | null; address: string | null; edgeCountry: string | null }
export interface SponsoredRequest {
  q: string; area: string; domain: string; filtered: boolean; viewerAccountId?: string; context?: SearchContext;
  /** Where the slot shows: matching Explore searches (default), the Feed (column and between posts) or people lists (M-132). */
  placement?: 'search' | 'feed' | 'people';
  /** How many slots to fill; the placement's admin setting otherwise. */
  slots?: number;
  /** The page's own style category, which matches interest targeting for everyone on it. */
  category?: string;
  /** Of these post ids, the ones the same search would return to this viewer. */
  match: (postIds: string[]) => Promise<string[]>;
}
export interface SponsoredRef { campaignId: string; postId: string; creatorId?: string; token: string; promotedBy: { id: string; displayName: string } | null; viewability: { percent: number; ms: number } }
export interface CreatedEnquiry { enquiryId: string; senderAccountId: string; recipientAccountId: string; offeringId: string | null; postId: string | null }

interface PlaceRow {
  id: string; name: string; parent_name: string | null; region_name: string | null; country_code: string;
}
interface AssetRow extends AssetEvidence {
  content_type: string; byte_length: string | number;
}
export interface PostRow {
  author_managed?: boolean; author_asks_open?: boolean;
  title?: string | null; style_category?: string | null; styling_credit?: string | null; styling_credit_self?: boolean;
  id: string; account_id: string; collection_id: string; domain_id: string; place_id: string;
  caption: string; private_context: string; narration_asset_id: string;
  narration_visibility: 'public' | 'private'; narration_transcript: string | null;
  visibility: string; shared_with_account_id: string | null; link_token: string | null; privacy_from: string;
  article: string | null; article_origin?: 'human_reviewed' | 'ai_assisted' | null; article_edited_at?: Date | string | null; article_status?: string | null; creator_locked_at?: Date | string | null; status: string; version: number; processing_message: string | null;
  created_at: Date | string; published_at: Date | string | null; updated_at: Date | string;
  display_name: string; collection_name: string; place_name: string;
  parent_name: string | null; region_name: string | null; country_code: string;
}
interface OfferingRow {
  id: string; account_id: string; kind: 'product' | 'service'; name: string; description: string;
  place_id: string; status: string; version: number; created_at: Date | string;
  price_minor?: number | null; price_currency?: string | null; duration_minutes?: number | null; home_visits?: boolean;
  display_name: string; place_name: string; parent_name: string | null;
  region_name: string | null; country_code: string; owner_plan: string; account_kind: string; recommendations_open: boolean;
}
interface EnquiryRow {
  id: string; sender_account_id: string; recipient_account_id: string; offering_id: string | null;
  post_id: string | null; offering_snapshot: Record<string, unknown>; status: string;
  created_at: Date | string; updated_at: Date | string;
  sender_name: string; recipient_name: string; unread: boolean;
}

/** Every column a post is shown from. Not p.*: search_words (migration 0149) is large and only for finding posts. */
const POST_COLUMNS = ['id', 'account_id', 'collection_id', 'domain_id', 'place_id', 'title', 'style_category', 'styling_credit', 'styling_credit_self',
  'caption', 'private_context', 'narration_asset_id', 'narration_visibility', 'narration_transcript', 'visibility', 'shared_with_account_id', 'link_token', 'privacy_from',
  'article', 'article_origin', 'article_edited_at', 'article_status', 'creator_locked_at', 'status', 'version', 'processing_message', 'created_at', 'published_at', 'updated_at',
].map((column) => `p.${column}`).join(', ');
const postSelect = (more = '') => `SELECT ${POST_COLUMNS}${more}, a.display_name, a.managed AS author_managed, (a.asks_open AND a.deactivated_at IS NULL AND coalesce(a.profile_status,'visible')<>'hidden') AS author_asks_open, c.name AS collection_name,
  l.name AS place_name, l.parent_name, l.region_name, l.country_code
  FROM posts p JOIN accounts a ON a.id=p.account_id
  JOIN collections c ON c.id=p.collection_id JOIN places l ON l.id=p.place_id`;
export const POST_SELECT = postSelect();
const OFFER_SELECT = `SELECT o.*, a.plan AS owner_plan, a.display_name, a.kind AS account_kind, a.recommendations_open, l.name AS place_name,
  l.parent_name, l.region_name, l.country_code
  FROM content_offerings o JOIN accounts a ON a.id=o.account_id JOIN places l ON l.id=o.place_id`;
/** Who offers it. An organisation is never called by the first word of its name. */
const offerOwner = (row: { account_id: string; display_name: string; account_kind: string }) =>
  ({ id: row.account_id, displayName: row.display_name, ...(row.account_kind === 'organization' ? { organization: true } : {}) });
/**
 * A person's notice about message `m` of enquiry `e`, whose event_key is one of these: the first message has the
 * enquiry's own key, a reply names itself and, since EA-307, its enquiry. Reading the notice and reading the
 * conversation are the same thing, so "unread" needs no mark of its own.
 */
const MESSAGE_NOTICE = `n.event_key IN ('enquiry-message:'||m.id||':'||e.id, 'enquiry-message:'||m.id,
  CASE WHEN m.account_id=e.sender_account_id AND m.client_request_id=e.client_request_id THEN 'enquiry:'||e.id END)`;

/** $1 is the account that looks. A message counts as read once they wrote after it. */
const ENQUIRY_SELECT = `SELECT e.*, sender.display_name AS sender_name, recipient.display_name AS recipient_name,
  EXISTS(SELECT 1 FROM enquiry_messages m JOIN notifications n ON n.account_id=$1 AND n.read_at IS NULL AND ${MESSAGE_NOTICE}
    WHERE m.enquiry_id=e.id AND m.account_id<>$1
      AND NOT EXISTS(SELECT 1 FROM enquiry_messages own WHERE own.enquiry_id=e.id AND own.account_id=$1 AND own.created_at>m.created_at)) AS unread
  FROM enquiries e JOIN accounts sender ON sender.id=e.sender_account_id
  JOIN accounts recipient ON recipient.id=e.recipient_account_id`;

/** Up to eight lower-case words from a saved-posts search, each at most 60 characters. */
export function savedSearchTerms(value: unknown): string[] {
  if (value === undefined || value === null || value === '') return [];
  if (typeof value !== 'string') throw new ContentValidationError('Search must be text.');
  return value.normalize('NFKC').toLowerCase().trim().split(/\s+/u)
    .map(term => term.replace(/^#/u, '')).filter(Boolean).slice(0, 8).map(term => term.slice(0, 60));
}

function placeDto(row: PlaceRow) {
  return {
    id: row.id, name: row.name, parentName: row.parent_name ?? undefined,
    regionName: row.region_name ?? undefined, countryCode: row.country_code.trim(),
  };
}
function dateString(value: Date | string): string { return new Date(value).toISOString(); }

/** The ranked feed ranks the newest public posts only, so a request never reads the whole table (M-071). */
const FEED_CANDIDATE_LIMIT = 1500;
/** Newest public posts read to order people and collection lists (M-116). */
const RECENT_OWNER_WINDOW_MIN = 2000;
const RECENT_OWNER_WINDOW_MAX = 100_000;
/** The same when the people must also match a style, an area or a kind of account (M-198). */
const FILTERED_OWNER_WINDOW = 10_000;
/** Extra owners passed to a page in case blocks or hidden collections remove some. */
const RECENT_OWNER_SPARE = 200;
/** Search: names of collections, places and people matched per kind, and posts read for the places list. */
const SEARCH_NAME_MATCHES = 2000;
const SEARCH_PLACE_POSTS = 100;
/** Newest posts a search with words, a price or a visit looks through before it reads every match (M-198). */
const SEARCH_WINDOW = 2000;

/** Must stay identical to the offerings_service_words index expression (migration 0128). */
const SERVICE_SEARCH_DOCUMENT = "to_tsvector('simple'::regconfig, o.name || ' ' || o.description)";
/** Services shown with a search, and posts and people a nearby search looks for around a place. */
const SEARCH_SERVICES = 12;

/**
 * One word of a search and everything it names; any of them may match (M-168). placeAsTyped: a
 * place's name holds the word whole, as typed; otherwise places only start with it.
 */
type WordMatch = { query: string; collections: string[]; places: string[]; placeAsTyped: boolean; accounts: string[]; styles: string[] };

/** What a search matches (M-116). text: undefined = no words asked, so every public post; null = words given but none searchable. */
type SearchMatch = {
  text?: string | null; collections: string[]; places: string[]; accounts: string[];
  areaPlaces: string[] | null; viewerAccountId: string | null; domain: string;
  /** One of the style categories, or null for every style (M-146). */
  style: string | null;
  /** The same search word by word, so each word may match a different thing about a post (M-168). */
  words: WordMatch[];
  /** Price and home-visit filters: only posts whose own attached service meets them (M-173). */
  terms: OfferTerms;
};

/** What everyone may know about asking an account: that it can be asked. */
const takesAsks = (managed?: boolean, open?: boolean) => (managed || !open ? {} : { takesAsks: true });

/** Words read for spelling help, and how long they are kept: they change slowly and the read is not small. */
const SPELLING_WORDS = 20_000;
const SPELLING_MS = 10 * 60_000;
/** What a second try of a search takes over from the first: the visitor's country, and the place meant when its words are still there. */
/** check: only which posts and services are found, without reading what it is. */
type SecondTry = { home: string | null; meant: (typed: string[]) => SearchArea | null; check?: boolean };
/** How many other wordings are tried in the whole country (EA-239). */
const WIDER_TRIES = 2;
const hasTerms = (terms: OfferTerms) => terms.maxPriceMinor !== null || terms.homeVisits;
/** SQL for services within the price and visit filters. The price is a checked whole number, so it is written in place. */
const withinTerms = (terms: OfferTerms) => [
  ...(terms.maxPriceMinor === null ? [] : [`o.price_minor <= ${Math.trunc(terms.maxPriceMinor)} AND o.price_currency='GHS'`]),
  ...(terms.homeVisits ? ['o.home_visits'] : []),
].map((condition) => ` AND ${condition}`).join('');

type CoverImage = { url: string; postId: string; width?: number; height?: number };

@Injectable()

export class ContentService {
  private sponsor: ((request: SponsoredRequest) => Promise<SponsoredRef[]>) | null = null;
  private readonly enquiryListeners: ((enquiry: CreatedEnquiry) => Promise<void>)[] = [];
  /** Paid promotion supplies sponsored slots for search (M-058). A failure never breaks search. */
  onSponsored(fn: (request: SponsoredRequest) => Promise<SponsoredRef[]>) { this.sponsor = fn; }
  /** Called after a new enquiry is committed, for promotion attribution (M-058). */
  onEnquiry(fn: (enquiry: CreatedEnquiry) => Promise<void>) { this.enquiryListeners.push(fn); }

  private readonly searchPlacesNamed: SearchPlaces;
  constructor(private readonly db: DatabaseService) { this.searchPlacesNamed = new SearchPlaces(db); }

  async listCollections(account: ActingAccount) {
    const result = await this.db.query<{ id: string; name: string; visibility: string; link_token: string | null }>(
      'SELECT c.id,c.name,c.visibility,c.link_token FROM collections c WHERE c.account_id=$1 AND c.deleted_at IS NULL ORDER BY lower(c.name),c.id', [account.accountId],
    );
    const people = await sharedPeople(this.db, 'collection', result.rows.filter((row) => row.visibility === 'person').map((row) => row.id));
    return { items: result.rows.map((row) => ({ id: row.id, name: row.name, ...privacyView(row, people.get(row.id)) })) };
  }

  /**
   * Who can see a collection (M-037, M-047). Public is the default; Basic and above may
   * make it private, Plus and above may share it with chosen people, Pro and above may
   * share it with anyone who has the link. A plan that later drops keeps the stricter
   * setting. applyTo 'everything' makes every post in it, and the files in those posts,
   * follow this setting; 'each' lets every post keep its own; leaving it out keeps
   * whatever each post already does.
   */
  async setCollectionVisibility(account: ActingAccount, idValue: unknown, value: unknown) {
    const id = uuidInput(idValue, 'Collection');
    const body = objectInput(value);
    const visibility = parseVisibility(body.visibility);
    const applyTo = applyChoice(body.applyTo);
    const ids = parseSharedIds(body);
    return this.db.transaction(async (client) => {
      await requirePlanFor(client, account.accountId, visibility);
      if (visibility !== 'private') await refuseWhileDeactivated(client, account.accountId, 'Your account is deactivated, so your collections stay hidden. Reactivate it in Account and settings first.');
      const current = (await client.query<{ link_token: string | null }>('SELECT link_token FROM collections WHERE id=$1 AND account_id=$2 AND deleted_at IS NULL FOR UPDATE', [id, account.accountId])).rows[0];
      if (!current) throw new NotFoundException('Collection not found.');
      const people = visibility === 'person' ? ids ?? await this.currentShares(client, 'collection_shares', 'collection_id', id) : [];
      if (visibility === 'person') await checkSharedPeople(client, account.accountId, people);
      // A new link is made when link sharing starts or when the owner asks for a fresh one.
      const token = visibility === 'link' ? (current.link_token && body.newLink !== true ? current.link_token : newLinkToken()) : null;
      await client.query('UPDATE collections SET visibility=$3,shared_with_account_id=NULL,link_token=$4 WHERE id=$1 AND account_id=$2', [id, account.accountId, visibility, token]);
      await replaceShares(client, 'collection', id, people, account.accountId);
      if (applyTo === 'everything') {
        const posts = await client.query<{ id: string }>("UPDATE posts SET privacy_from='collection' WHERE collection_id=$1 AND account_id=$2 AND status<>'deleted' RETURNING id", [id, account.accountId]);
        await this.followPost(client, account.accountId, posts.rows.map((row) => row.id));
      } else if (applyTo === 'each') {
        await client.query("UPDATE posts SET privacy_from='own' WHERE collection_id=$1 AND account_id=$2", [id, account.accountId]);
      }
      const following = await this.syncCollectionFollowers(client, id, account.accountId);
      const row = (await client.query<{ id: string; name: string; visibility: string; link_token: string | null }>('SELECT id,name,visibility,link_token FROM collections WHERE id=$1', [id])).rows[0];
      const named = await sharedPeople(client, 'collection', [id]);
      return { collection: { id: row.id, name: row.name, ...privacyView(row, named.get(id)) }, postsFollowing: following };
    });
  }

  /** What a change to this collection's setting would touch, so the owner is told first. */
  async collectionPrivacyImpact(account: ActingAccount, idValue: unknown) {
    const id = uuidInput(idValue, 'Collection');
    const owned = await this.db.query<{ visibility: string }>('SELECT visibility FROM collections WHERE id=$1 AND account_id=$2', [id, account.accountId]);
    if (!owned.rows.length) throw new NotFoundException('Collection not found.');
    const counts = await this.db.query<{ posts: number; following: number; differ: number; files: number; files_own: number }>(
      `WITH own_posts AS (SELECT id,privacy_from,visibility,narration_asset_id FROM posts WHERE collection_id=$1 AND account_id=$2 AND status<>'deleted'),
       files AS (SELECT pm.asset_id AS id FROM post_media pm JOIN own_posts op ON op.id=pm.post_id UNION SELECT narration_asset_id FROM own_posts WHERE narration_asset_id IS NOT NULL)
       SELECT (SELECT count(*)::int FROM own_posts) AS posts,
         (SELECT count(*)::int FROM own_posts WHERE privacy_from='collection') AS following,
         (SELECT count(*)::int FROM own_posts WHERE privacy_from='own' AND visibility<>$3) AS differ,
         (SELECT count(*)::int FROM files f JOIN media_assets m ON m.id=f.id AND m.account_id=$2) AS files,
         (SELECT count(*)::int FROM files f JOIN media_assets m ON m.id=f.id AND m.account_id=$2 AND m.privacy_from='own') AS files_own`,
      [id, account.accountId, owned.rows[0].visibility]);
    const row = counts.rows[0];
    return { posts: row.posts, postsFollowing: row.following, postsWithOtherSettings: row.differ, files: row.files, filesWithOwnSettings: row.files_own };
  }

  private async currentShares(client: SqlClient, table: string, column: string, id: string) {
    return (await client.query<{ account_id: string }>(`SELECT account_id FROM ${table} WHERE ${column}=$1`, [id])).rows.map((row) => row.account_id);
  }

  /** Files in these posts follow the post's setting. Only the owner's own files are changed. */
  private async followPost(client: SqlClient, ownerId: string, postIds: string[]) {
    if (!postIds.length) return;
    await client.query(
      `UPDATE media_assets SET privacy_from='post',updated_at=now() WHERE account_id=$1 AND id IN (
         SELECT asset_id FROM post_media WHERE post_id=ANY($2::uuid[])
         UNION SELECT narration_asset_id FROM posts WHERE id=ANY($2::uuid[]) AND narration_asset_id IS NOT NULL)`, [ownerId, postIds]);
  }

  /** Copies the collection's setting onto every post that follows it. */
  private async syncCollectionFollowers(client: SqlClient, collectionId: string, ownerId: string) {
    const collection = (await client.query<{ visibility: string }>('SELECT visibility FROM collections WHERE id=$1', [collectionId])).rows[0];
    const posts = await client.query<{ id: string; link_token: string | null }>(
      "SELECT id,link_token FROM posts WHERE collection_id=$1 AND account_id=$2 AND privacy_from='collection' AND status<>'deleted' FOR UPDATE", [collectionId, ownerId]);
    for (const post of posts.rows) {
      // A following post keeps a link of its own for its owner; others use the collection's.
      const token = collection.visibility === 'link' ? post.link_token ?? newLinkToken() : null;
      await client.query('UPDATE posts SET visibility=$2,shared_with_account_id=NULL,link_token=$3,hidden_by_deactivation=false,updated_at=now() WHERE id=$1', [post.id, collection.visibility, token]);
      if (collection.visibility === 'public') await tellRecommended(client, { postId: post.id });
    }
    const ids = posts.rows.map((post) => post.id);
    if (ids.length) {
      await client.query(`DELETE FROM post_shares WHERE post_id=ANY($1::uuid[]) AND NOT ($3='person' AND account_id IN (SELECT account_id FROM collection_shares WHERE collection_id=$2))`, [ids, collectionId, collection.visibility]);
      if (collection.visibility === 'person') {
        await client.query('INSERT INTO post_shares(post_id,account_id) SELECT p.id,cs.account_id FROM unnest($1::uuid[]) AS p(id) CROSS JOIN collection_shares cs WHERE cs.collection_id=$2 ON CONFLICT DO NOTHING', [ids, collectionId]);
      }
    }
    return ids.length;
  }

  /** Finds people to share with by name or username (M-047). Signed in only; at most 10. */
  async findPeopleToShare(account: ActingAccount, query: Record<string, unknown>) {
    const q = textInput(query.q, 'Search', 80, false).trim().replace(/^@/, '');
    if (q.length < 2) return { items: [] };
    const pattern = '%' + q.replace(/[\\%_]/g, (character) => '\\' + character) + '%';
    const rows = await this.db.query<{ id: string; display_name: string; handle: string | null }>(
      `SELECT a.id,a.display_name,a.handle FROM accounts a
       WHERE a.id<>$2 AND coalesce(a.profile_status,'visible')<>'hidden'
         AND (a.display_name ILIKE $1 OR coalesce(a.handle,'') ILIKE $1)${query.handles === '1' ? ' AND a.handle IS NOT NULL AND a.deactivated_at IS NULL' : ''}
         AND NOT EXISTS (SELECT 1 FROM account_blocks b WHERE (b.blocker_account_id=a.id AND b.blocked_account_id=$2) OR (b.blocker_account_id=$2 AND b.blocked_account_id=a.id))
       ORDER BY (lower(coalesce(a.handle,''))=lower($3)) DESC, starts_with(lower(coalesce(a.handle,'')),lower($3)) DESC, lower(a.display_name), a.id LIMIT 10`, [pattern, account.accountId, q]);
    return { items: rows.rows.map((row) => ({ id: row.id, displayName: row.display_name, handle: row.handle })) };
  }

  async createCollection(account: ActingAccount, value: unknown) {
    const name = textInput(objectInput(value).name, 'Collection name', 100);
    return this.db.transaction(async (client) => {
      await enforceWriteLimit(client, account, 'collection');
      const inserted = await client.query<{ id: string; name: string }>(
        'INSERT INTO collections(id,account_id,name) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id,name',
        [randomUUID(), account.accountId, name],
      );
      const collection = inserted.rows[0] ?? (await client.query<{ id: string; name: string }>(
        'SELECT id,name FROM collections WHERE account_id=$1 AND lower(name)=lower($2) AND deleted_at IS NULL', [account.accountId, name],
      )).rows[0];
      return { collection };
    });
  }

  /**
   * Place search (M-088). Case, accents, punctuation and spacing are ignored ("ɔsu", "OSU",
   * "eastlegon"), aliases count ("Labadi" finds La), every typed word must start a word of the
   * place, its parent or region ("osu accra"), and a near miss ("Dzorwlu") is offered as a
   * suggestion when nothing matches. Broad places (regions, big cities) never complete a post:
   * they come back separately so the picker can say "choose an area within Accra".
   */
  async searchPlaces(query: Record<string, unknown>) {
    const q = textInput(query.q, 'Search', 120, false);
    const country = query.countryCode ? countryCodeInput(query.countryCode) : null;
    // The key holds only a-z, 0-9 and single spaces, so it carries no LIKE wildcards.
    const key = placeKey(q);
    const like = key;
    const words = like.split(' ').filter(Boolean);
    const compact = like.replace(/ /g, '');
    // Among equals, places on Matlao's own list and larger ones come before unknown hamlets (M-223).
    const rows = await this.db.query<PlaceRow & { is_fine: boolean; name_keys: string; kind: string }>(
      `SELECT kind,id,name,parent_name,region_name,country_code,is_fine,name_keys FROM places
       WHERE status='approved' AND ($2::text IS NULL OR country_code=$2)
         AND ($1='' OR NOT EXISTS (SELECT 1 FROM unnest($3::text[]) AS w WHERE search_words NOT LIKE '% ' || w || '%')
              OR replace(search_words,' ','') LIKE '%' || $4 || '%')
       ORDER BY (is_fine OR name_keys NOT LIKE '%|' || $1 || '|%'),
                CASE WHEN name_keys LIKE '%|' || $1 || '|%' THEN 0
                     WHEN name_keys LIKE '%|' || $1 || '%' THEN 1
                     WHEN replace(name_keys,' ','') LIKE '%' || $4 || '%' THEN 2 ELSE 3 END,
                (source IS NOT DISTINCT FROM 'matlao-catalogue') DESC, population DESC NULLS LAST, lower(name), id
       LIMIT 60`,
      [like, country, words, compact],
    );
    // Somebody who types a large city means that city: its areas come before villages of the same name (M-223, EA-405).
    // Two villages stay near the top, because a list on a page can be as short as eight.
    const cityName = (row: { name: string }) => row.name.split(',')[0]!.trim();
    const cities = key ? rows.rows.filter((row) => !row.is_fine && placeKey(cityName(row)) === key) : [];
    const areas = cities.length ? (await this.db.query<PlaceRow>(
      `SELECT p.id,p.name,p.parent_name,p.region_name,p.country_code FROM places p
       JOIN LATERAL (SELECT min(CASE WHEN lower(split_part(p.parent_name,',',1))=c.name THEN 0 ELSE 1 END) AS far FROM unnest($2::text[],$3::text[]) AS c(country,name)
         WHERE c.country=p.country_code AND (lower(split_part(p.parent_name,',',1))=c.name OR lower(p.region_name)=c.name)) city ON city.far IS NOT NULL
       WHERE p.status='approved' AND p.is_fine AND p.country_code=ANY($2::text[])
       ORDER BY city.far,(p.name_keys NOT LIKE '%|' || $1 || '%'),
                (p.source IS NOT DISTINCT FROM 'matlao-catalogue') DESC,p.population DESC NULLS LAST,lower(p.name),p.id
       LIMIT 30`, [key, cities.map((row) => row.country_code), cities.map((row) => cityName(row).toLowerCase())])).rows : [];
    const named = cities.length ? rows.rows.filter((row) => row.is_fine && row.name_keys.includes(`|${key}|`)) : [];
    const ordered = [...areas.slice(0, 5), ...named.slice(0, 2), ...areas.slice(5, 15), ...named, ...areas, ...rows.rows.filter((row) => row.is_fine)];
    const items = [...new Map(ordered.map((row) => [row.id, row])).values()].slice(0, 30).map(placeDto);
    // A broad place counts only when its own name was typed, not when it is just the parent.
    const broad = key.length < 2 ? [] : rows.rows.filter((row) => !row.is_fine && row.name_keys.includes('|' + key)).slice(0, 3).map((row) => ({ ...placeDto(row), kind: row.kind }));
    let suggestions: ReturnType<typeof placeDto>[] = [];
    if (!items.length && key.length >= 4) {
      const candidates = await this.db.query<PlaceRow & { name_keys: string }>(
        `SELECT id,name,parent_name,region_name,country_code,name_keys FROM places
         WHERE status='approved' AND is_fine AND ($2::text IS NULL OR country_code=$2)
           AND name_keys LIKE '%|' || left($1,1) || '%'
         LIMIT 5000`, [key, country],
      );
      const limit = key.length <= 5 ? 1 : 2;
      suggestions = candidates.rows
        .map((row) => ({ row, distance: Math.min(...row.name_keys.split('|').filter(Boolean).map((name) => editDistance(key, name))) }))
        .filter((item) => item.distance <= limit)
        .sort((a, b) => a.distance - b.distance || a.row.name.localeCompare(b.row.name))
        .slice(0, 5).map((item) => placeDto(item.row));
    }
    return { items, broad, suggestions };
  }

  /**
   * "Use my location" (M-092): the nearest approved places to a point the member's device gave,
   * from Matlao's own catalogue. The point is used for this lookup only: never stored or logged.
   */
  async nearbyPlaces(value: unknown) {
    const body = objectInput(value);
    const latitude = Number(body.latitude);
    const longitude = Number(body.longitude);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
      throw new ContentValidationError('Your location could not be read. Choose the place from the list instead.');
    }
    for (const span of [0.05, 0.2, 0.6]) {
      const rows = await this.db.query<PlaceRow & { latitude: number; longitude: number }>(
        `SELECT id,name,parent_name,region_name,country_code,latitude,longitude FROM places
         WHERE status='approved' AND is_fine AND latitude IS NOT NULL
           AND latitude BETWEEN $1::float8-$3::float8 AND $1::float8+$3::float8
           AND longitude BETWEEN $2::float8-$3::float8/greatest(cos(radians($1::float8)),0.2) AND $2::float8+$3::float8/greatest(cos(radians($1::float8)),0.2)
         LIMIT 2000`, [latitude, longitude, span],
      );
      if (!rows.rows.length) continue;
      const items = rows.rows
        .map((row) => ({ ...placeDto(row), latitude: row.latitude, longitude: row.longitude, distanceMeters: Math.round(distanceMeters(latitude, longitude, row.latitude, row.longitude)) }))
        .sort((a, b) => a.distanceMeters - b.distanceMeters)
        .slice(0, 6);
      return { items, countryCode: items[0]!.countryCode };
    }
    return { items: [], countryCode: null };
  }

  async requestPlace(account: ActingAccount, value: unknown) {
    const body = objectInput(value);
    const name = textInput(body.name, 'Area name', 160);
    const parentName = textInput(body.parentName, 'Parent town, city or district', 160);
    const countryCode = countryCodeInput(body.countryCode);
    const pin = pinInput(body.pin);
    return this.db.transaction(async (client) => {
      const key = placeKey(name);
      if (key.length < 2) throw new ContentValidationError('Type the name of the town, neighbourhood or area.');
      // A country, region or big city on its own is not specific enough (M-088, design 8 Dec §7).
      const broad = await client.query<{ name: string }>(
        `SELECT name FROM places WHERE country_code=$1 AND status='approved' AND NOT is_fine AND name_keys LIKE '%|' || $2 || '|%' LIMIT 1`, [countryCode, key],
      );
      if (broad.rows[0]) throw new ContentValidationError(`${broad.rows[0].name} is a whole city or region. Type the neighbourhood, town or area within it.`);
      // Offer places we already have under that name before adding a new one.
      if (body.confirmNew !== true) {
        const matches = await client.query<PlaceRow>(
          `SELECT id,name,parent_name,region_name,country_code FROM places
           WHERE country_code=$1 AND status='approved' AND is_fine AND name_keys LIKE '%|' || $2 || '|%' ORDER BY lower(name),id LIMIT 5`, [countryCode, key],
        );
        if (matches.rows.length) return { request: null, place: null, matches: matches.rows.map(placeDto) };
      }
      const previous = await client.query<{ id: string; status: string; provisional_place_id: string | null }>(
        `SELECT id,status,provisional_place_id FROM place_requests WHERE account_id=$1 AND lower(name)=lower($2)
         AND lower(parent_name)=lower($3) AND country_code=$4 AND status='pending'`,
        [account.accountId, name, parentName, countryCode],
      );
      let request = previous.rows[0];
      if (!request) {
        // Each request lands in the staff queue, so one account cannot flood it.
        await enforceWriteLimit(client, account, 'place_request');
        const id = randomUUID();
        const placeId = randomUUID();
        await client.query(
          `INSERT INTO places(id,name,parent_name,country_code,kind,is_fine,status,source,source_id,latitude,longitude)
           VALUES($1,$2,$3,$4,'locality',true,'pending','member_request',$5,$6,$7)`, [placeId, name, parentName, countryCode, id, pin?.latitude ?? null, pin?.longitude ?? null],
        );
        const inserted = await client.query<{ id: string; status: string; provisional_place_id: string }>(
          `INSERT INTO place_requests(id,account_id,name,parent_name,country_code,provisional_place_id,pin_latitude,pin_longitude)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id,status,provisional_place_id`,
          [id, account.accountId, name, parentName, countryCode, placeId, pin?.latitude ?? null, pin?.longitude ?? null],
        );
        request = inserted.rows[0]!;
      } else if (!request.provisional_place_id) {
        // A request from before M-088 gets its provisional place now.
        const placeId = randomUUID();
        await client.query(
          `INSERT INTO places(id,name,parent_name,country_code,kind,is_fine,status,source,source_id)
           VALUES($1,$2,$3,$4,'locality',true,'pending','member_request',$5)`, [placeId, name, parentName, countryCode, request.id],
        );
        await client.query('UPDATE place_requests SET provisional_place_id=$2 WHERE id=$1', [request.id, placeId]);
        request = { ...request, provisional_place_id: placeId };
      }
      const place = await client.query<PlaceRow>('SELECT id,name,parent_name,region_name,country_code FROM places WHERE id=$1', [request.provisional_place_id]);
      return {
        request: { id: request.id, status: request.status, name, parentName, countryCode },
        place: { ...placeDto(place.rows[0]!), provisional: true },
        matches: [],
      };
    });
  }

  /**
   * The collection a post goes in when the member chose none (M-174), so a first post never
   * meets an empty required list. It is made with the post: a refused post leaves nothing behind.
   */
  private async ownWorkCollection(client: SqlClient, accountId: string) {
    const made = await client.query<{ id: string }>(
      'INSERT INTO collections(id,account_id,name) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id', [randomUUID(), accountId, OWN_WORK_COLLECTION],
    );
    const found = made.rows[0] ?? (await client.query<{ id: string }>(
      'SELECT id FROM collections WHERE account_id=$1 AND lower(name)=lower($2) AND deleted_at IS NULL', [accountId, OWN_WORK_COLLECTION],
    )).rows[0];
    if (!found) throw new ConflictException('Your collections changed while you were posting. Submit again.');
    return found.id;
  }

  async createPost(account: ActingAccount, value: unknown) {
    const managed = await this.isManaged(this.db, account.accountId);
    const input = parsePostInput(value, { managed });
    const requestFingerprint = fingerprint(input);
    return this.db.transaction(async (client) => {
      // Serialize this account's idempotency and quota reservations, not the entire app. Not a full lock:
      // two authors who recommend each other's service at once must not wait for one another.
      const locked = await client.query<{ plan: string }>('SELECT plan FROM accounts WHERE id=$1 FOR NO KEY UPDATE', [account.accountId]);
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
      await enforceWriteLimit(client, account, 'post');
      const collectionId = input.collectionId ?? await this.ownWorkCollection(client, account.accountId);
      const collection = await client.query<{ id: string }>(
        'SELECT id FROM collections WHERE id=$1 AND account_id=$2 AND deleted_at IS NULL FOR SHARE', [collectionId, account.accountId],
      );
      if (!collection.rows[0]) throw new ContentValidationError('Choose a collection owned by your current account.');
      await assertOpenDomain(client, input.domainId);
      // A form left open while its place was joined to another keeps working (M-223).
      const placeId = await this.placeNow(input.placeId, client);
      await this.requireUsablePostPlace(client, account.accountId, placeId);
      const assets = await this.ownedAssets(client, account.accountId, input.narrationId ? [...input.mediaIds, input.narrationId] : input.mediaIds);
      validatePostAssets(input, plan, assets);
      // A narration belongs to one post only. It is never reused, public or private,
      // so its recording and transcript cannot surface through a second post (M-015).
      // A submission whose processing failed never became visible and does not count.
      const priorUse = input.narrationId ? await client.query<{ id: string }>(
        "SELECT id FROM posts WHERE account_id=$1 AND narration_asset_id=$2 AND status<>'failed' LIMIT 1",
        [account.accountId, input.narrationId],
      ) : { rows: [] };
      if (priorUse.rows[0]) {
        throw new ContentValidationError(
          'This narration already belongs to another post. Record a new narration for this post.',
          'narration_already_used',
        );
      }
      const videoCount = assets.filter((asset) => input.mediaIds.includes(asset.id) && asset.kind === 'video').length;
      // Monthly video publications come from the admin's plan settings (M-052).
      const videoLimit = videoCount ? allowance((await loadSettings(client)).plans, plan, 'videoPublications') : 0;
      if (videoCount) {
        if (await videosUsed(client, account.accountId) + videoCount > videoLimit) {
          throw new ContentValidationError(`Your plan allows ${videoLimit} post video uses per month. Processing submissions reserve a use until they succeed or fail.`);
        }
      }
      // M-146: narration minutes a month. A recording still being checked has no length yet, so it counts from the next post on.
      const narration = managed ? undefined : assets.find((asset) => asset.id === input.narrationId);
      if (narration?.duration_seconds) {
        const minutes = allowance((await loadSettings(client)).plans, plan, 'narrationMinutes');
        const left = minutes * 60 - await narrationSeconds(client, account.accountId);
        if (Number(narration.duration_seconds) > left) {
          throw new ContentValidationError(`Your plan includes ${minutes} minutes of narration a month, and ${left >= 60 ? `about ${Math.floor(left / 60)} ${left < 120 ? 'minute is' : 'minutes are'}` : 'less than a minute is'} left. Use a shorter recording, or see Membership for more.`, 'narration_allowance');
        }
      }
      await refuseWhileDeactivated(client, account.accountId, 'Reactivate your account in Account and settings before posting.');
      const id = randomUUID();
      await client.query(
        `INSERT INTO posts(id,account_id,client_request_id,request_fingerprint,collection_id,domain_id,place_id,
          caption,private_context,narration_asset_id,narration_visibility,rights_confirmed_by,allow_public_narration_reuse,status,hashtags,requested_published_at,
          title,style_category,styling_credit,styling_credit_self,creator_transcript)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'processing',$14,$15,$16,$17,$18,$19,$20)`,
        [id, account.accountId, input.clientRequestId, requestFingerprint, collectionId, input.domainId,
          placeId, input.caption, input.privateContext, input.narrationId, input.narrationVisibility, account.identityId, false,
          input.hashtags, input.publishedAt, input.details.title, input.details.styleCategory,
          input.details.stylingCredit?.kind === 'other' ? input.details.stylingCredit.name : null, input.details.stylingCredit?.kind === 'self',
          input.narrationId ? input.details.transcript : null],
      );
      if (input.narrationId && input.details.transcript) await keepVersion(client, id, input.narrationId, 'creator', input.details.transcript, account.identityId);
      for (const [position, assetId] of input.mediaIds.entries()) {
        await client.query('INSERT INTO post_media(post_id,asset_id,position,description) VALUES($1,$2,$3,$4)', [id, assetId, position, input.mediaDescriptions[assetId] ?? '']);
      }
      if (input.details.attach) {
        if (managed) throw new ForbiddenException('Matlao-managed accounts cannot attach products or services.');
        await chooseForPost(client, account.accountId, id, input.details.attach);
      }
      await client.query("INSERT INTO jobs(id,kind,payload) VALUES($1,'publish-post',$2::jsonb)", [randomUUID(), JSON.stringify({ postId: id })]);
      return { post: await this.readPost(client, id, account.accountId) };
    });
  }

  async listPosts(query: Record<string, unknown>, ownerAccountId?: string, viewerAccountId?: string) {
    if (!ownerAccountId && query.mode !== undefined && query.mode !== '') {
      const mode = parseFeedMode(query.mode);
      if (!mode) throw new ContentValidationError('Choose For you, Following or Surprise me.');
      return this.listRankedPosts(query, mode, viewerAccountId);
    }
    const cursor = parseCursor(query.cursor);
    const limit = parseLimit(query.limit);
    const placeId = query.placeId ? uuidInput(query.placeId, 'Locality') : null;
    if (query.domainId !== undefined && query.domainId !== 'hair') throw new ContentValidationError('This content domain is not available yet.');
    const blockViewer = ownerAccountId ? null : (viewerAccountId ?? null);
    const rows = await this.db.query<PostRow>(
      `${POST_SELECT} WHERE ${ownerAccountId ? "p.account_id=$1 AND p.status<>'deleted'" : "p.status='published' AND p.visibility='public' AND $1::uuid IS NULL"}
       AND ($2::timestamptz IS NULL OR (p.created_at,p.id)<($2::timestamptz,$3::uuid))
       AND ($4::uuid IS NULL OR p.place_id=$4) AND p.domain_id='hair'
       AND ($6::uuid IS NULL OR NOT EXISTS (
         SELECT 1 FROM account_blocks b
         WHERE (b.blocker_account_id=p.account_id AND b.blocked_account_id=$6)
            OR (b.blocker_account_id=$6 AND b.blocked_account_id=p.account_id)))
       ORDER BY p.created_at DESC,p.id DESC LIMIT $5`,
      [ownerAccountId ?? null, cursor?.createdAt ?? null, cursor?.id ?? null, placeId, limit + 1, blockViewer],
    );
    const selected = rows.rows.slice(0, limit);
    const items = await this.projectPosts(this.db, selected, ownerAccountId, viewerAccountId ?? ownerAccountId, null, true);
    const last = selected.at(-1);
    return { items, nextCursor: rows.rows.length > limit && last ? encodeCursor(last.created_at, last.id) : null };
  }

  // The owner deletes a post. It leaves every page at once. Its transcript and private
  // notes are cleared; the row stays so quotas and moderation history remain accurate.
  // Its narration can then be deleted from the Library (M-015).
  async deletePost(account: ActingAccount, idValue: unknown) {
    const id = uuidInput(idValue, 'Post');
    return this.db.transaction(async (client) => {
      const found = await client.query<{ id: string }>(
        "SELECT id FROM posts WHERE id=$1 AND account_id=$2 AND status<>'deleted' FOR UPDATE", [id, account.accountId],
      );
      if (!found.rows[0]) throw new NotFoundException('Post not found.');
      await client.query(
        `UPDATE posts SET status='deleted',deleted_at=now(),version=version+1,narration_transcript=NULL,private_context='',
         processing_message=NULL,updated_at=now() WHERE id=$1`, [id],
      );
      await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
        [randomUUID(), account.identityId, account.accountId, 'post.deleted_by_owner', id, '{}']);
      return { deleted: true };
    });
  }

  // The owner deletes a collection (M-042). Only an empty one: live, draft or in-review
  // posts must be moved or deleted first. The row stays because deleted posts still
  // point at it; its name is free again and it leaves every page at once.
  async deleteCollection(account: ActingAccount, idValue: unknown) {
    const id = uuidInput(idValue, 'Collection');
    return this.db.transaction(async (client) => {
      const found = await client.query(
        'SELECT 1 FROM collections WHERE id=$1 AND account_id=$2 AND deleted_at IS NULL FOR UPDATE', [id, account.accountId],
      );
      if (!found.rows[0]) throw new NotFoundException('Collection not found.');
      const used = await client.query<{ n: number | string }>(
        "SELECT count(*) AS n FROM posts WHERE collection_id=$1 AND status NOT IN ('failed','removed','deleted')", [id],
      );
      const n = Number(used.rows[0].n);
      if (n > 0) throw new ConflictException(`This collection still has ${n} ${n === 1 ? 'post' : 'posts'}. Move or delete ${n === 1 ? 'it' : 'them'} first.`);
      await client.query('UPDATE post_drafts SET collection_id=NULL WHERE collection_id=$1', [id]);
      await client.query('UPDATE collections SET deleted_at=now(),link_token=NULL WHERE id=$1', [id]);
      await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
        // Without the name: audit records cannot be erased later (M-177).
        [randomUUID(), account.identityId, account.accountId, 'collection.deleted_by_owner', id, '{}']);
      return { deleted: true };
    });
  }

  // The creator reviews and edits the published article (M-018). Plain text, at least
  // 300 words, the same rule staff review follows. Only the owning account may edit.
  async editArticle(account: ActingAccount, idValue: unknown, value: unknown) {
    const id = uuidInput(idValue, 'Post');
    const body = objectInput(value);
    const article = cleanArticle(body.article);
    if (!article) throw new ContentValidationError('Write the article as plain text, without HTML, in up to 50,000 characters.');
    if (wordCount(article) < MINIMUM_ARTICLE_WORDS) throw new ContentValidationError('The article needs at least 300 words. Add detail from your narration rather than filler.');
    if (typeof body.version !== 'number' || !Number.isSafeInteger(body.version)) throw new ContentValidationError('Reload the post before editing its article.');
    return this.db.transaction(async (client) => {
      const found = await client.query<{ version: number; status: string }>(
        'SELECT version,status FROM posts WHERE id=$1 AND account_id=$2 FOR UPDATE', [id, account.accountId],
      );
      const row = found.rows[0];
      if (!row || row.status === 'deleted') throw new NotFoundException('Post not found.');
      if (row.status !== 'published') throw new ContentValidationError('You can edit the article once your post is live.');
      if (row.version !== body.version) throw new ConflictException('This post changed in another tab. Reload it before editing the article.');
      // A creator edit also locks the article and keywords against staff changes (M-020).
      await client.query('UPDATE posts SET article=$2,article_edited_at=now(),creator_locked_at=coalesce(creator_locked_at,now()),version=version+1,updated_at=now() WHERE id=$1', [id, article]);
      await client.query("INSERT INTO article_versions(post_id,article,keywords,source,actor_identity_id) SELECT id,article,article_keywords,'creator',$2 FROM posts WHERE id=$1", [id, account.identityId]);
      return { post: await this.readPost(client, id, account.accountId) };
    });
  }

  /** The creator accepts the article as it stands; staff can then only moderate (M-020). */
  async approveArticle(account: ActingAccount, idValue: unknown, value: unknown) {
    const id = uuidInput(idValue, 'Post');
    const body = objectInput(value);
    if (typeof body.version !== 'number' || !Number.isSafeInteger(body.version)) throw new ContentValidationError('Reload the post before approving its article.');
    return this.db.transaction(async (client) => {
      const found = await client.query<{ version: number; status: string; article: string | null; creator_locked_at: Date | null }>(
        'SELECT version,status,article,creator_locked_at FROM posts WHERE id=$1 AND account_id=$2 FOR UPDATE', [id, account.accountId]);
      const row = found.rows[0];
      if (!row || row.status === 'deleted') throw new NotFoundException('Post not found.');
      if (row.status !== 'published' || !row.article) throw new ContentValidationError('You can approve the article once your post is live.');
      if (row.version !== body.version) throw new ConflictException('This post changed in another tab. Reload it before approving the article.');
      if (!row.creator_locked_at) await client.query('UPDATE posts SET creator_locked_at=now(),version=version+1,updated_at=now() WHERE id=$1', [id]);
      return { post: await this.readPost(client, id, account.accountId) };
    });
  }

  /**
   * Account managers, switched into a managed account, can change everything the
   * creator wrote on its posts at any time (M-020). Their change locks the post
   * against other staff. Ordinary members cannot use this.
   */
  async editManagedPost(account: ActingAccount, idValue: unknown, value: unknown) {
    const id = uuidInput(idValue, 'Post');
    const body = objectInput(value);
    if (typeof body.version !== 'number' || !Number.isSafeInteger(body.version)) throw new ContentValidationError('Reload the post before editing it.');
    if (!(await this.isManaged(this.db, account.accountId))) throw new ForbiddenException('Only Matlao-managed accounts can edit a published post this way.');
    const caption = body.caption === undefined ? undefined : textInput(body.caption, 'Caption', 3000, false);
    const hashtags = body.hashtags === undefined ? undefined : hashtagsInput(body.hashtags);
    return this.db.transaction(async (client) => {
      const found = await client.query<{ version: number; status: string }>('SELECT version,status FROM posts WHERE id=$1 AND account_id=$2 FOR UPDATE', [id, account.accountId]);
      const row = found.rows[0];
      if (!row || row.status === 'deleted') throw new NotFoundException('Post not found.');
      if (row.version !== body.version) throw new ConflictException('This post changed in another tab. Reload it before editing.');
      const parsed = body.publishedAt === undefined ? undefined : parsePostInput({ clientRequestId: 'edit', collectionId: randomUUID(), placeId: randomUUID(), mediaIds: [randomUUID()], rightsConfirmed: true, publishedAt: body.publishedAt }, { managed: true }).publishedAt;
      if (body.mediaDescriptions !== undefined) {
        const media = await client.query<{ asset_id: string }>('SELECT asset_id FROM post_media WHERE post_id=$1', [id]);
        const ids = media.rows.map(item => item.asset_id);
        const descriptions = objectInput(body.mediaDescriptions);
        for (const [assetId, text] of Object.entries(descriptions)) {
          if (!ids.includes(assetId)) throw new ContentValidationError('Describe only the photos and videos in this post.');
          await client.query('UPDATE post_media SET description=$3 WHERE post_id=$1 AND asset_id=$2', [id, assetId, textInput(text, 'Media description', 1000, false)]);
        }
      }
      await client.query(`UPDATE posts SET caption=coalesce($2,caption),hashtags=coalesce($3,hashtags),
        requested_published_at=CASE WHEN $4::boolean THEN $5::timestamptz ELSE requested_published_at END,
        published_at=CASE WHEN $4::boolean AND status='published' THEN coalesce($5::timestamptz,published_at) ELSE published_at END,
        creator_locked_at=coalesce(creator_locked_at,now()),version=version+1,updated_at=now() WHERE id=$1`,
      [id, caption ?? null, hashtags ?? null, parsed !== undefined, parsed ?? null]);
      return { post: await this.readPost(client, id, account.accountId) };
    });
  }

  /** Staff-managed accounts (M-020): curated, no selling or enquiries, narration optional. */
  async isManaged(client: Pick<SqlClient, 'query'>, accountId: string): Promise<boolean> {
    const row = await client.query<{ managed: boolean }>('SELECT managed FROM accounts WHERE id=$1', [accountId]);
    return row.rows[0]?.managed === true;
  }

  async getPost(id: unknown, viewerAccountId?: string, key?: unknown) {
    return { post: await this.readPost(this.db, uuidInput(id, 'Post'), viewerAccountId, linkKey(key)) };
  }

  /**
   * Related posts for the post-detail page, after the v10 reference: more from this creator,
   * more like this (shared hashtags, collection name or place) and something different.
   * Only published, public posts the viewer may see; blocks either way are excluded.
   * The current post must itself be visible to the viewer, or this answers not found.
   */
  async relatedPosts(idValue: unknown, viewerAccountId?: string, key?: unknown) {
    const id = uuidInput(idValue, 'Post');
    const current = await this.requireAccessiblePost(id, viewerAccountId, true, key);
    if (viewerAccountId && viewerAccountId !== current.account_id && await this.isBlocked(this.db, viewerAccountId, current.account_id)) {
      throw new NotFoundException('Post not found.');
    }
    const facts = (await this.db.query<{ account_id: string; domain_id: string; place_id: string; hashtags: string[]; collection_name: string }>(
      `SELECT p.account_id, p.domain_id, p.place_id, p.hashtags, c.name AS collection_name
       FROM posts p JOIN collections c ON c.id=p.collection_id WHERE p.id=$1`, [current.id],
    )).rows[0];
    if (!facts) throw new NotFoundException('Post not found.');
    // The choice needs a few facts of each; only the posts shown are read in full (M-198).
    type Near = { id: string; account_id: string; place_id: string; hashtags: string[] | null; collection_name: string };
    const rows = await this.db.query<Near>(
      `SELECT p.id, p.account_id, p.place_id, p.hashtags, c.name AS collection_name
       FROM posts p JOIN collections c ON c.id=p.collection_id
       WHERE p.status='published' AND p.visibility='public' AND p.id<>$1 AND p.domain_id=$2
         AND ($3::uuid IS NULL OR NOT EXISTS (
           SELECT 1 FROM account_blocks b
           WHERE (b.blocker_account_id=p.account_id AND b.blocked_account_id=$3)
              OR (b.blocker_account_id=$3 AND b.blocked_account_id=p.account_id)))
       ORDER BY p.published_at DESC NULLS LAST, p.id DESC LIMIT 120`,
      [current.id, facts.domain_id, viewerAccountId ?? null],
    );
    const tags = new Set((facts.hashtags ?? []).map(tag => tag.toLowerCase()));
    const collection = facts.collection_name.trim().toLowerCase();
    const score = (row: Near) =>
      ((row.hashtags ?? []).filter(tag => tags.has(tag.toLowerCase())).length * 2)
      + (row.place_id === facts.place_id ? 2 : 0)
      + (collection && (row.collection_name ?? '').trim().toLowerCase() === collection ? 1 : 0);
    const sameCreator = rows.rows.filter(row => row.account_id === facts.account_id).slice(0, 6);
    const others = rows.rows.filter(row => row.account_id !== facts.account_id);
    const similar = others.filter(row => score(row) > 0).sort((a, b) => score(b) - score(a)).slice(0, 6);
    const different = others.filter(row => score(row) === 0).slice(0, 6);
    const chosen = [...sameCreator, ...similar, ...different].map((row) => row.id);
    const full = chosen.length ? await this.db.query<PostRow>(
      `${POST_SELECT} WHERE p.id = ANY($1::uuid[]) AND p.status='published' AND p.visibility='public'`, [chosen]) : { rows: [] as PostRow[] };
    const shown = new Map((await this.projectPosts(this.db, full.rows, undefined, viewerAccountId, null, true)).map((post) => [post.id, post]));
    const items = (list: Near[]) => list.flatMap((row) => shown.get(row.id) ?? []);
    const groups = [
      { kind: 'creator', title: 'More from this creator', items: items(sameCreator) },
      { kind: 'similar', title: 'More like this', items: items(similar) },
      { kind: 'different', title: 'Explore something different', items: items(different) },
    ].filter(group => group.items.length);
    return { groups };
  }

  /** Public projection for posts selected elsewhere (featured members). Same rules as the feed. */
  async projectPublicPosts(rows: PostRow[], viewerAccountId?: string) {
    return rows.length ? this.projectPosts(this.db, rows, undefined, viewerAccountId, null, true) : [];
  }

  async requireAccessiblePost(id: string, viewerAccountId?: string, publishedOnly = false, key?: unknown) {
    const post = await this.db.query<{ id: string; account_id: string; status: string; seen: boolean }>(
      `SELECT p.id,p.account_id,p.status,${postSeenSql('$2::uuid', '$3::text')} AS seen FROM posts p WHERE p.id=$1`, [id, viewerAccountId ?? null, linkKey(key)],
    );
    const row = post.rows[0];
    if (!row || row.status === 'deleted' || (row.status !== 'published' && (publishedOnly || row.account_id !== viewerAccountId)) || !row.seen) {
      throw new NotFoundException('Post not found.');
    }
    return row;
  }

  /**
   * Who can see a post (M-037, M-047): everyone, only the owner, chosen people, or anyone
   * with the link. Same plan rules as collections. Setting it here stops the post
   * following its collection. applyTo 'everything' makes the files in the post follow
   * this setting; 'each' lets every file keep its own; leaving it out changes no file.
   */
  async setPostVisibility(account: ActingAccount, idValue: unknown, value: unknown) {
    const id = uuidInput(idValue, 'Post');
    const body = objectInput(value);
    const visibility = parseVisibility(body.visibility);
    const applyTo = applyChoice(body.applyTo);
    const ids = parseSharedIds(body);
    return this.db.transaction(async (client) => {
      await requirePlanFor(client, account.accountId, visibility);
      if (visibility !== 'private') await refuseWhileDeactivated(client, account.accountId, 'Your account is deactivated, so your posts stay private. Reactivate it in Account and settings first.');
      const current = (await client.query<{ link_token: string | null }>("SELECT link_token FROM posts WHERE id=$1 AND account_id=$2 AND status<>'deleted' FOR UPDATE", [id, account.accountId])).rows[0];
      if (!current) throw new NotFoundException('Post not found.');
      const people = visibility === 'person' ? ids ?? await this.currentShares(client, 'post_shares', 'post_id', id) : [];
      if (visibility === 'person') await checkSharedPeople(client, account.accountId, people);
      const token = visibility === 'link' ? (current.link_token && body.newLink !== true ? current.link_token : newLinkToken()) : null;
      // Chosen now, so the end of a deactivation must not open it.
      await client.query("UPDATE posts SET visibility=$3,shared_with_account_id=NULL,link_token=$4,privacy_from='own',hidden_by_deactivation=false,updated_at=now() WHERE id=$1 AND account_id=$2", [id, account.accountId, visibility, token]);
      await replaceShares(client, 'post', id, people, account.accountId);
      if (visibility === 'public') await tellRecommended(client, { postId: id });
      if (applyTo === 'everything') await this.followPost(client, account.accountId, [id]);
      else if (applyTo === 'each') {
        await client.query(
          `UPDATE media_assets SET privacy_from='own',updated_at=now() WHERE account_id=$1 AND id IN (
             SELECT asset_id FROM post_media WHERE post_id=$2 UNION SELECT narration_asset_id FROM posts WHERE id=$2 AND narration_asset_id IS NOT NULL)`, [account.accountId, id]);
      }
      const named = await sharedPeople(client, 'post', [id]);
      return { post: { id, ...privacyView({ visibility, link_token: token }, named.get(id)) } };
    });
  }

  /** PATCH /posts/:id/style {styleCategory}: the creator sets or clears the style people filter by (M-146). */
  async setPostStyle(account: ActingAccount, idValue: unknown, value: unknown) {
    const id = uuidInput(idValue, 'Post');
    const { styleCategory } = objectInput(value);
    if (styleCategory !== null && !(STYLE_CATEGORIES as readonly unknown[]).includes(styleCategory)) throw new ContentValidationError('Choose a style category from the list.');
    const saved = await this.db.query<{ id: string }>(
      "UPDATE posts SET style_category=$3,updated_at=now() WHERE id=$1 AND account_id=$2 AND status<>'deleted' RETURNING id", [id, account.accountId, styleCategory]);
    if (!saved.rows[0]) throw new NotFoundException('Post not found.');
    return { post: { id, styleCategory } };
  }

  /** What a change to this post's setting would touch, so the owner is told first. */
  async postPrivacyImpact(account: ActingAccount, idValue: unknown) {
    const id = uuidInput(idValue, 'Post');
    const owned = await this.db.query<{ visibility: string; privacy_from: string; collection_name: string; collection_visibility: string }>(
      `SELECT p.visibility,p.privacy_from,c.name AS collection_name,c.visibility AS collection_visibility
       FROM posts p JOIN collections c ON c.id=p.collection_id WHERE p.id=$1 AND p.account_id=$2 AND p.status<>'deleted'`, [id, account.accountId]);
    const post = owned.rows[0];
    if (!post) throw new NotFoundException('Post not found.');
    const files = await this.db.query<{ total: number; following: number; differ: number }>(
      `WITH f AS (SELECT asset_id AS id FROM post_media WHERE post_id=$1 UNION SELECT narration_asset_id FROM posts WHERE id=$1 AND narration_asset_id IS NOT NULL)
       SELECT count(*)::int AS total, count(*) FILTER (WHERE m.privacy_from='post')::int AS following,
         count(*) FILTER (WHERE m.privacy_from='own' AND m.visibility<>$3)::int AS differ
       FROM f JOIN media_assets m ON m.id=f.id AND m.account_id=$2`, [id, account.accountId, post.visibility]);
    const row = files.rows[0];
    return {
      followsCollection: post.privacy_from === 'collection',
      collection: { name: post.collection_name, visibility: post.collection_visibility },
      files: row.total, filesFollowing: row.following, filesWithOtherSettings: row.differ,
    };
  }

  private async readPost(client: SqlClient, id: string, viewerAccountId?: string, key: string | null = null) {
    const rows = await client.query<PostRow & { seen: boolean }>(`${postSelect(`, ${postSeenSql('$2::uuid', '$3::text')} AS seen`)} WHERE p.id=$1`, [id, viewerAccountId ?? null, key]);
    const post = rows.rows[0];
    if (!post || post.status === 'deleted' || (post.status !== 'published' && post.account_id !== viewerAccountId)) throw new NotFoundException('Post not found.');
    if (!post.seen) throw new NotFoundException('Post not found.');
    if (viewerAccountId && viewerAccountId !== post.account_id && await this.isBlocked(client, viewerAccountId, post.account_id)) {
      throw new NotFoundException('Post not found.');
    }
    return (await this.projectPosts(client, [post], viewerAccountId, viewerAccountId, key))[0];
  }

  private async projectPosts(client: SqlClient, posts: PostRow[], viewerAccountId?: string, engagementAccountId = viewerAccountId, key: string | null = null, list = false) {
    if (!posts.length) return [];
    const rows = await client.query<AssetRow & { post_id: string; position: number; description?: string | null }>(
      `SELECT m.id,m.kind,m.status,m.content_type,m.byte_length,m.duration_seconds,m.width,m.height,m.source,m.small_key,m.small_width,m.small_height,pm.post_id,pm.position,pm.description
       FROM post_media pm JOIN media_assets m ON m.id=pm.asset_id
       WHERE pm.post_id=ANY($1::uuid[]) AND ${assetSeenSql('$2::uuid')} ORDER BY pm.post_id,pm.position`, [posts.map((post) => post.id), viewerAccountId ?? null],
    );
    // Never retrieve private narration assets for another account's public projection.
    const narrationIds = posts.filter((post) => post.narration_visibility === 'public' || post.account_id === viewerAccountId).map((post) => post.narration_asset_id);
    const narrations = narrationIds.length ? await client.query<AssetRow & { waveform?: number[] | null }>(
      `SELECT m.id,m.kind,m.status,m.content_type,m.byte_length,m.duration_seconds,m.width,m.height,m.waveform FROM media_assets m WHERE m.id=ANY($1::uuid[]) AND ${assetSeenSql('$2::uuid')}`, [narrationIds, viewerAccountId ?? null],
    ) : { rows: [] as (AssetRow & { waveform?: number[] | null })[] };
    const byNarration = new Map(narrations.rows.map((asset) => [asset.id, asset]));
    const attached = await this.attachedTo(client, posts.map((post) => post.id), viewerAccountId);
    const others = await this.othersWhoOffer(client, posts.map((post) => post.id), viewerAccountId);
    const postIds = posts.map((post) => post.id);
    const authorIds = [...new Set(posts.map((post) => post.account_id))];
    const likeCounts = await client.query<{ post_id: string; count: string }>(
      'SELECT post_id, count(*)::text AS count FROM post_likes WHERE post_id = ANY($1::uuid[]) GROUP BY post_id', [postIds],
    );
    const commentCounts = await client.query<{ post_id: string; count: string }>(
      "SELECT post_id, count(*)::text AS count FROM post_comments WHERE post_id = ANY($1::uuid[]) AND status='visible' GROUP BY post_id", [postIds],
    );
    const latestComments = await client.query<{ post_id: string; id: string; body: string; account_id: string; display_name: string }>(
      `SELECT DISTINCT ON (c.post_id) c.post_id, c.id, c.body, c.account_id, a.display_name
       FROM post_comments c JOIN accounts a ON a.id=c.account_id
       WHERE c.post_id = ANY($1::uuid[]) AND c.status='visible' AND c.parent_id IS NULL
         AND ($2::uuid IS NULL OR c.account_id=$2 OR NOT EXISTS (
           SELECT 1 FROM account_blocks b
           WHERE (b.blocker_account_id=c.account_id AND b.blocked_account_id=$2)
              OR (b.blocker_account_id=$2 AND b.blocked_account_id=c.account_id)))
       ORDER BY c.post_id, c.created_at DESC, c.id DESC`, [postIds, engagementAccountId ?? null],
    );
    // Owner only (M-025): who wrote the article, so AI work reads as the AI writer's.
    const ownPostIds = viewerAccountId ? posts.filter((post) => post.account_id === viewerAccountId).map((post) => post.id) : [];
    const sourceRows = ownPostIds.length ? await client.query<{ post_id: string; source: string }>(
      `SELECT post_id,source FROM article_versions WHERE post_id = ANY($1::uuid[]) GROUP BY post_id,source ORDER BY post_id,min(created_at)`, [ownPostIds],
    ) : { rows: [] as { post_id: string; source: string }[] };
    const articleSources = new Map<string, string[]>();
    // The creator's history never mentions staff (M-027): all article work reads as the AI writer's.
    for (const row of sourceRows.rows) {
      const source = row.source === 'staff' || row.source === 'review' ? 'ai' : row.source;
      const list = articleSources.get(row.post_id) ?? [];
      if (list[list.length - 1] !== source) articleSources.set(row.post_id, [...list, source]);
    }
    const likedRows = engagementAccountId ? await client.query<{ post_id: string }>(
      'SELECT post_id FROM post_likes WHERE account_id=$1 AND post_id = ANY($2::uuid[])', [engagementAccountId, postIds],
    ) : { rows: [] as { post_id: string }[] };
    const savedRows = engagementAccountId ? await client.query<{ post_id: string }>(
      'SELECT post_id FROM post_saves WHERE account_id=$1 AND post_id = ANY($2::uuid[])', [engagementAccountId, postIds],
    ) : { rows: [] as { post_id: string }[] };
    const followedRows = engagementAccountId ? await client.query<{ followee_account_id: string }>(
      'SELECT followee_account_id FROM account_follows WHERE follower_account_id=$1 AND followee_account_id = ANY($2::uuid[])',
      [engagementAccountId, authorIds],
    ) : { rows: [] as { followee_account_id: string }[] };
    const likeCount = new Map(likeCounts.rows.map((row) => [row.post_id, Number(row.count)]));
    const commentCount = new Map(commentCounts.rows.map((row) => [row.post_id, Number(row.count)]));
    const goneCommenters = await deactivatedAmong(client, latestComments.rows.map((row) => row.account_id));
    const latestComment = new Map(latestComments.rows.filter((row) => !goneCommenters.has(row.account_id)).map((row) => [row.post_id, row]));
    const liked = new Set(likedRows.rows.map((row) => row.post_id));
    const saved = new Set(savedRows.rows.map((row) => row.post_id));
    const followed = new Set(followedRows.rows.map((row) => row.followee_account_id));
    // M-233: on the post's own page its author reads whose words are shown and whether the article is older than them.
    const ownWords = !list && posts.length === 1 && ownPostIds.length ? await transcriptState(client, posts[0]!.id) : null;
    const ownLimited = posts.filter((post) => post.account_id === viewerAccountId && post.visibility !== 'public').map((post) => post.id);
    const postPeople = await sharedPeople(client, 'post', ownLimited.filter((postId) => posts.find((post) => post.id === postId)?.visibility === 'person'));
    return posts.map((post) => {
      const owner = post.account_id === viewerAccountId;
      // One recording can be private on one post and public on another. Decide per post,
      // because the asset map is shared by every post on this page.
      const narration = post.narration_visibility === 'public' || owner ? byNarration.get(post.narration_asset_id) : undefined;
      const preview = latestComment.get(post.id);
      // A link post's media carry the link the viewer came with; only the owner gets the post's own.
      const mediaKey = post.visibility === 'link' ? (owner ? post.link_token : key) : null;
      return {
        id: post.id, accountId: post.account_id, domainId: post.domain_id, status: post.status,
        caption: post.caption, createdAt: dateString(post.created_at),
        // v10 Studio details (M-105). The credit is public; "self" names the posting account.
        ...(post.title ? { title: post.title } : {}),
        ...(post.style_category ? { styleCategory: post.style_category } : {}),
        ...(post.styling_credit_self ? { stylingCredit: post.display_name } : post.styling_credit ? { stylingCredit: post.styling_credit } : {}),
        updatedAt: dateString(post.updated_at), publishedAt: post.published_at ? dateString(post.published_at) : null,
        // Seeded staff-run accounts are always labelled for everyone (M-020).
        author: { id: post.account_id, displayName: post.display_name, ...(post.author_managed ? { curated: true } : {}), ...takesAsks(post.author_managed, post.author_asks_open) },
        collection: { id: post.collection_id, name: post.collection_name },
        place: placeDto({ ...post, id: post.place_id, name: post.place_name }),
        media: rows.rows.filter((asset) => asset.post_id === post.id).map((asset) => ({ ...this.assetDto(asset, post.id, undefined, mediaKey), ...(asset.description?.trim() ? { description: asset.description.trim() } : {}) })),
        narrationVisibility: post.narration_visibility,
        // M-037: everyone sees that a post is limited; only the owner sees with whom and the link.
        ...(post.visibility !== 'public' ? { visibility: post.visibility } : {}),
        ...(owner && (post.visibility !== 'public' || post.privacy_from === 'collection') ? { privacy: privacyView(post, postPeople.get(post.id)) } : {}),
        likeCount: likeCount.get(post.id) ?? 0,
        commentCount: commentCount.get(post.id) ?? 0,
        liked: liked.has(post.id),
        saved: saved.has(post.id),
        authorFollowed: followed.has(post.account_id),
        ...(preview ? { latestComment: { id: preview.id, accountId: preview.account_id, displayName: preview.display_name, body: preview.body } } : {}),
        ...(narration ? { narration: { ...this.assetDto(narration, post.id, undefined, mediaKey), transcript: post.narration_transcript ?? undefined,
          // The voice note plays before its words are ready; the page says that they are coming (M-221).
          ...(!post.narration_transcript && post.article_status === 'writing' ? { transcriptPending: true } : {}),
          // Bar heights measured by the worker (0 to 100); absent until measured.
          ...(Array.isArray(narration.waveform) && narration.waveform.length ? { waveform: narration.waveform.map(Number) } : {}) } } : {}),
        // A list never shows the article: it would send every visitor pages of text they did not open (M-198).
        ...(post.article && !list ? { article: post.article } : {}),
        ...(post.article_origin ? { articleOrigin: post.article_origin } : {}),
        // M-023: a live post whose article is still being written.
        ...(!post.article && (post.article_status === 'writing' || post.article_status === 'needs_staff') ? { articlePending: true } : {}),
        ...(post.article_edited_at ? { articleEditedAt: dateString(post.article_edited_at) } : {}),
        ...(owner && post.creator_locked_at ? { articleApprovedAt: dateString(post.creator_locked_at) } : {}),
        ...(owner && ownWords ? { words: ownWords.view } : {}),
        ...(owner && articleSources.has(post.id) ? { articleSources: articleSources.get(post.id) } : {}),
        ...(attached.has(post.id) ? { attached: attached.get(post.id), ...(attached.get(post.id)!.recommended ? {} : { ownOfferingKind: attached.get(post.id)!.kind }) } : {}),
        ...(others.has(post.id) ? { otherServices: others.get(post.id) } : {}),
        ...(owner ? { privateContext: post.private_context, processingMessage: post.processing_message ?? undefined, version: post.version } : {}),
      };
    });
  }

  /**
   * What the line under a post says about the product or service its author chose, their own or one
   * they recommend: enough to draw it without another read (M-111). The rest is read when somebody opens it (M-220).
   */
  private async attachedTo(client: SqlClient, postIds: string[], viewerAccountId?: string) {
    const { rows } = await client.query<{
      post_id: string; id: string; account_id: string; kind: 'product' | 'service'; name: string; price_minor: number | string | null; price_currency: string | null;
      duration_minutes: number | null; home_visits: boolean; display_name: string; account_kind: string; takes_bookings: boolean;
      reviews: string; average: string | null; media: AssetRow | null; attachment_kind: string; paid_partnership: boolean;
    }>(
      `SELECT pa.post_id,pa.kind AS attachment_kind,pa.paid_partnership,o.id,o.account_id,o.kind,o.name,o.price_minor,o.price_currency,o.duration_minutes,o.home_visits,a.display_name,a.kind AS account_kind,
         (o.kind='service' AND o.price_minor>0 AND EXISTS(SELECT 1 FROM offering_booking_fees f JOIN booking_payouts bp ON bp.account_id=o.account_id WHERE f.offering_id=o.id AND f.enabled)) AS takes_bookings,
         said.reviews,said.average,photo.media
       FROM post_attachments pa JOIN posts p ON p.id=pa.post_id
       JOIN content_offerings o ON o.id=pa.offering_id JOIN accounts a ON a.id=o.account_id
       CROSS JOIN LATERAL (SELECT count(*)::text AS reviews,round(avg(r.rating)::numeric,1)::text AS average FROM offering_reviews r JOIN accounts ra ON ra.id=r.reviewer_account_id
         WHERE r.offering_id=o.id AND r.status='visible' AND ra.deactivated_at IS NULL) said
       LEFT JOIN LATERAL (SELECT to_jsonb(shown) AS media FROM (SELECT m.id,m.kind,m.status,m.content_type,m.byte_length,m.duration_seconds,m.width,m.height,m.source,m.small_key,m.small_width,m.small_height
         FROM offering_media om JOIN media_assets m ON m.id=om.asset_id
         WHERE om.offering_id=o.id AND m.kind='image' AND m.status='ready' AND ${assetSeenSql('$2::uuid')} ORDER BY om.position LIMIT 1) shown) photo ON true
       WHERE pa.post_id=ANY($1::uuid[]) AND pa.status='active' AND o.status='active' AND ${authorChoiceSql('p.account_id', 'a')}
       AND (o.kind='product' OR matlao_service_shown(a.plan,o.id,o.account_id))
       AND ($2::uuid IS NULL OR NOT EXISTS (SELECT 1 FROM account_blocks vb WHERE (vb.blocker_account_id=$2 AND vb.blocked_account_id=o.account_id)
         OR (vb.blocker_account_id=o.account_id AND vb.blocked_account_id=$2)))`, [postIds, viewerAccountId ?? null],
    );
    const bookings = rows.some((row) => row.takes_bookings) && (await loadBookingSettings(client)).settings.enabled;
    return new Map(rows.map((row) => [row.post_id, {
      id: row.id, accountId: row.account_id, kind: row.kind, name: row.name, owner: offerOwner(row),
      price: row.price_minor === null ? null : { minor: Number(row.price_minor), currency: row.price_currency ?? 'GHS' },
      durationMinutes: row.duration_minutes === null ? null : Number(row.duration_minutes),
      ...(row.home_visits ? { homeVisits: true } : {}),
      ...(bookings && row.takes_bookings ? { bookable: true } : {}),
      ...(Number(row.reviews) ? { reviews: { count: Number(row.reviews), average: Number(row.average) } } : {}),
      ...(row.media ? { photo: this.assetDto(row.media, undefined, row.id) } : {}),
      ...(row.attachment_kind === 'recommended' ? { recommended: true, ...(row.paid_partnership ? { paid: true } : {}) } : {}),
    }]));
  }

  /** How many providers added a service of their own to these posts, and who was first. Shown apart from what the author chose. */
  private async othersWhoOffer(client: SqlClient, postIds: string[], viewerAccountId?: string) {
    const { rows } = await client.query<{ post_id: string; offering_id: string; place_id: string; name: string; plan: string }>(
      `SELECT * FROM (SELECT pa.post_id,pa.offering_id,p.place_id,a.display_name AS name,a.plan,row_number() OVER (PARTITION BY pa.post_id ORDER BY pa.created_at,pa.id) AS place
       FROM post_attachments pa JOIN posts p ON p.id=pa.post_id JOIN accounts creator ON creator.id=p.account_id
       JOIN content_offerings o ON o.id=pa.offering_id JOIN accounts a ON a.id=pa.provider_account_id
       WHERE pa.post_id=ANY($1::uuid[]) AND pa.status='active' AND o.status='active' AND a.deactivated_at IS NULL AND ${providerAddedSql('a')} AND matlao_service_shown(a.plan,o.id,o.account_id)
       AND ($2::uuid IS NULL OR NOT EXISTS (SELECT 1 FROM account_blocks vb WHERE (vb.blocker_account_id=$2 AND vb.blocked_account_id=a.id) OR (vb.blocker_account_id=a.id AND vb.blocked_account_id=$2)))
       -- As many for one post as its own list shows.
       ) found WHERE place<=100 ORDER BY post_id,place`, [postIds, viewerAccountId ?? null]);
    const same = await sameServiceAreas(client, rows.filter((row) => OTHER_AREAS_ONLY.has(row.plan)).map((row) => ({ offeringId: row.offering_id, placeId: row.place_id })));
    const found = new Map<string, { count: number; name: string }>();
    for (const row of rows) {
      if (OTHER_AREAS_ONLY.has(row.plan) && same.has(row.offering_id + ':' + row.place_id)) continue;
      const so = found.get(row.post_id);
      if (so) so.count += 1; else found.set(row.post_id, { count: 1, name: row.name });
    }
    return found;
  }

  private assetDto(asset: AssetRow & { width?: number | string | null; height?: number | string | null; source?: string | null; small_key?: string | null; small_width?: number | null; small_height?: number | null }, postId?: string, offeringId?: string, key: string | null = null) {
    const scope = postId ? `?postId=${encodeURIComponent(postId)}${key ? '&key=' + encodeURIComponent(key) : ''}` : offeringId ? `?offeringId=${encodeURIComponent(offeringId)}` : '';
    const width = Number(asset.width);
    const height = Number(asset.height);
    return {
      id: asset.id, kind: asset.kind, status: asset.status, contentType: asset.content_type,
      byteLength: Number(asset.byte_length),
      ...(asset.duration_seconds === null ? {} : { durationSeconds: Number(asset.duration_seconds) }),
      ...(Number.isInteger(width) && width > 0 && Number.isInteger(height) && height > 0 ? { width, height } : {}),
      ...(asset.status === 'ready' ? { url: `/api/media/${asset.id}/content${scope}` } : {}),
      // Data Saver and feed tiles: the 720-pixel rendition, with its real size.
      // A clip's first-frame still for Explore tiles and the player's poster.
      ...(asset.status === 'ready' && asset.small_key && asset.kind === 'video' ? { posterUrl: `/api/media/${asset.id}/content${scope ? scope + '&' : '?'}size=poster`, ...(asset.small_width && asset.small_height ? { posterWidth: Number(asset.small_width), posterHeight: Number(asset.small_height) } : {}) } : {}),
      ...(asset.status === 'ready' && asset.small_key && asset.kind !== 'video' ? { smallUrl: `/api/media/${asset.id}/content${scope ? scope + '&' : '?'}size=small`, ...(asset.small_width && asset.small_height ? { smallWidth: Number(asset.small_width), smallHeight: Number(asset.small_height) } : {}) } : {}),
      // A small "Made with AI" note on AI-made photos (M-030). The prompt is never projected.
      ...(asset.source === 'ai_generated' || asset.source === 'ai_external' ? { madeWithAi: true } : {}),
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

  /**
   * A post or draft may use an approved fine place, or a provisional place from this account's
   * own pending request (M-088), so a missing place never blocks posting. Products, services,
   * attachments and promotions still need approved places.
   */
  private async requireUsablePostPlace(client: SqlClient, accountId: string, id: string) {
    const found = await client.query<{ id: string }>(
      `SELECT l.id FROM places l WHERE l.id=$1 AND l.is_fine AND (l.status='approved' OR (l.status='pending' AND l.source='member_request'
         AND EXISTS (SELECT 1 FROM place_requests r WHERE r.provisional_place_id=l.id AND r.account_id=$2 AND r.status='pending'))) FOR SHARE OF l`,
      [id, accountId],
    );
    if (!found.rows.length) {
      throw new ContentValidationError('Choose a town, village, suburb or local area from the list, or add yours under “Can’t find your place?”. A country, region or large city on its own is not specific enough.');
    }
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
    if (await this.isManaged(this.db, account.accountId)) throw new ForbiddenException('Matlao-managed accounts cannot list products or services.');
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
      await enforceWriteLimit(client, account, 'offering');
      await this.requireApprovedPlaces(client, [input.placeId, ...input.serviceAreaIds]);
      const mediaIds = [...input.imageIds, ...(input.videoId ? [input.videoId] : [])];
      const assets = await this.ownedAssets(client, account.accountId, mediaIds);
      validateOfferingAssets(input, locked.rows[0].plan, assets);
      await requireOfferingRoom(client, account.accountId, locked.rows[0].plan, input.kind);
      const id = randomUUID();
      await client.query(
        `INSERT INTO content_offerings(id,account_id,client_request_id,request_fingerprint,kind,name,description,place_id,price_minor,price_currency,duration_minutes,home_visits)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [id, account.accountId, input.clientRequestId, requestFingerprint, input.kind, input.name, input.description, input.placeId, input.priceMinor, input.priceCurrency, input.durationMinutes, input.homeVisits ?? false],
      );
      for (const placeId of input.serviceAreaIds) await client.query('INSERT INTO offering_areas(offering_id,place_id) VALUES($1,$2)', [id, placeId]);
      for (const [position, assetId] of mediaIds.entries()) {
        await client.query('INSERT INTO offering_media(offering_id,asset_id,kind,position) VALUES($1,$2,$3,$4)', [id, assetId, assetId === input.videoId ? 'video' : 'image', position]);
      }
      return { offering: await this.readOffering(client, id, account.accountId) };
    });
  }

  /**
   * The owner edits an offering's name, description and photos or video (v10 "Edit").
   * Kind, locality and service areas stay as created, because placements and enquiries
   * were checked against them. Earlier enquiries keep their own snapshot of the terms.
   */
  async updateOffering(account: ActingAccount, idValue: unknown, value: unknown) {
    const id = uuidInput(idValue, 'Offering');
    const body = objectInput(value);
    const version = Number(body.version);
    if (!Number.isInteger(version) || version < 1) throw new ContentValidationError('Reload the offering and try again.');
    return this.db.transaction(async (client) => {
      const plan = (await client.query<{ plan: string }>('SELECT plan FROM accounts WHERE id=$1 FOR UPDATE', [account.accountId])).rows[0]?.plan;
      const found = await client.query<{ kind: 'product' | 'service'; place_id: string; status: string; version: number }>(
        'SELECT kind,place_id,status,version FROM content_offerings WHERE id=$1 AND account_id=$2 FOR UPDATE', [id, account.accountId]);
      const row = found.rows[0];
      if (!plan || !row || row.status === 'removed') throw new NotFoundException('Offering not found.');
      if (row.version !== version) throw new ConflictException('This offering changed somewhere else. Reload it and try again.');
      const input = parseOfferingInput({
        ...body, kind: row.kind, placeId: row.place_id, serviceAreaIds: [row.place_id], clientRequestId: 'edit',
      });
      const mediaIds = [...input.imageIds, ...(input.videoId ? [input.videoId] : [])];
      validateOfferingAssets({ ...input, kind: 'product' }, plan, await this.ownedAssets(client, account.accountId, mediaIds));
      await client.query('UPDATE content_offerings SET name=$2,description=$3,price_minor=$4,price_currency=$5,duration_minutes=$6,home_visits=coalesce($7,home_visits),version=version+1,updated_at=now() WHERE id=$1',
        // A page opened before home visits existed does not send them: what the seller chose stays.
        [id, input.name, input.description, input.priceMinor, input.priceCurrency, input.durationMinutes, body.homeVisits === undefined ? null : input.homeVisits ?? false]);
      await client.query('DELETE FROM offering_media WHERE offering_id=$1', [id]);
      for (const [position, assetId] of mediaIds.entries()) {
        await client.query('INSERT INTO offering_media(offering_id,asset_id,kind,position) VALUES($1,$2,$3,$4)', [id, assetId, assetId === input.videoId ? 'video' : 'image', position]);
      }
      return { offering: await this.readOffering(client, id, account.accountId) };
    });
  }

  async listOfferings(accountId: string, viewerAccountId?: string) {
    uuidInput(accountId, 'Account');
    const owner = accountId === viewerAccountId;
    if (!owner && (await deactivatedAmong(this.db, [accountId])).size) return { items: [] };
    const rows = await this.db.query<OfferingRow>(
      `${OFFER_SELECT} WHERE o.account_id=$1 ${owner ? '' : "AND o.status='active' AND (o.kind='product' OR matlao_service_shown(a.plan,o.id,o.account_id))"}
       ORDER BY o.created_at DESC,o.id DESC LIMIT 100`, [accountId],
    );
    return { items: await this.projectOfferings(this.db, rows.rows, viewerAccountId) };
  }

  async getOffering(id: unknown, viewerAccountId?: string) {
    return { offering: await this.readOffering(this.db, uuidInput(id, 'Offering'), viewerAccountId) };
  }

  private async readOffering(client: SqlClient, id: string, viewerAccountId?: string) {
    // The same rule as the seller's profile: Free shows its first services (M-131), so their pages open too.
    const rows = await client.query<OfferingRow & { shown: boolean }>(
      `${OFFER_SELECT.replace('SELECT o.*', "SELECT o.*, (o.kind='product' OR matlao_service_shown(a.plan,o.id,o.account_id)) AS shown")} WHERE o.id=$1`, [id],
    );
    const row = rows.rows[0];
    if (!row || (row.account_id !== viewerAccountId && (row.status !== 'active' || !row.shown
      || (await deactivatedAmong(client, [row.account_id])).size > 0))) {
      throw new NotFoundException('Offering not found.');
    }
    return (await this.projectOfferings(client, [row], viewerAccountId))[0];
  }

  private async projectOfferings(client: SqlClient, rows: OfferingRow[], viewerAccountId?: string) {
    if (!rows.length) return [];
    const ids = rows.map((row) => row.id);
    // M-037: each photo or video keeps its own privacy setting.
    const media = await client.query<AssetRow & { offering_id: string; position: number }>(
      `SELECT m.id,m.kind,m.status,m.content_type,m.byte_length,m.duration_seconds,m.width,m.height,m.source,m.small_key,m.small_width,m.small_height,om.offering_id,om.position
       FROM offering_media om JOIN media_assets m ON m.id=om.asset_id
       WHERE om.offering_id=ANY($1::uuid[]) AND ${assetSeenSql('$2::uuid')} ORDER BY om.offering_id,om.position`, [ids, viewerAccountId ?? null],
    );
    const areas = await client.query<PlaceRow & { offering_id: string }>(
      `SELECT p.id,p.name,p.parent_name,p.region_name,p.country_code,oa.offering_id
       FROM offering_areas oa JOIN places p ON p.id=oa.place_id WHERE oa.offering_id=ANY($1::uuid[]) ORDER BY p.name`, [ids],
    );
    const said = await client.query<{ offering_id: string; reviews: string; average: string }>(
      `SELECT r.offering_id,count(*)::text AS reviews,round(avg(r.rating)::numeric,1)::text AS average FROM offering_reviews r JOIN accounts ra ON ra.id=r.reviewer_account_id
       WHERE r.offering_id=ANY($1::uuid[]) AND r.status='visible' AND ra.deactivated_at IS NULL GROUP BY r.offering_id`, [ids],
    );
    const reviews = new Map(said.rows.map((row) => [row.offering_id, { count: Number(row.reviews), average: Number(row.average) }]));
    return rows.map((row) => ({
      id: row.id, accountId: row.account_id, kind: row.kind, name: row.name, description: row.description,
      status: row.status, version: row.version, createdAt: dateString(row.created_at),
      // M-081: optional; null means the provider has not given one.
      price: row.price_minor === null || row.price_minor === undefined ? null : { minor: Number(row.price_minor), currency: row.price_currency ?? 'GHS' },
      durationMinutes: row.duration_minutes === null || row.duration_minutes === undefined ? null : Number(row.duration_minutes),
      ...(row.home_visits ? { homeVisits: true } : {}),
      ...(row.kind === 'service' && row.recommendations_open ? { recommendable: true } : {}),
      owner: offerOwner(row),
      ...(reviews.has(row.id) ? { reviews: reviews.get(row.id) } : {}),
      place: placeDto({ ...row, id: row.place_id, name: row.place_name }),
      serviceAreas: areas.rows.filter((area) => area.offering_id === row.id).map(placeDto),
      media: media.rows.filter((asset) => asset.offering_id === row.id &&
        (asset.kind !== 'video' || ['Pro', 'Max', 'Ultra'].includes(row.owner_plan))).map((asset) => this.assetDto(asset, undefined, row.id)),
      action: 'enquiry' as const,
    }));
  }

  async createEnquiry(account: ActingAccount, value: unknown) {
    if (await this.isManaged(this.db, account.accountId)) throw new ForbiddenException('Matlao-managed accounts cannot send enquiries.');
    const body = objectInput(value);
    // Without a listing the message is about a look (its post) or a person (M-173).
    const input = {
      clientRequestId: textInput(body.clientRequestId, 'Enquiry reference', 128),
      offeringId: body.offeringId ? uuidInput(body.offeringId, 'Offering') : null,
      postId: body.postId ? uuidInput(body.postId, 'Post') : null,
      message: textInput(body.message, 'Message', 5000),
      ...(!body.offeringId && !body.postId ? { accountId: uuidInput(body.accountId, 'Account') } : {}),
    };
    const requestFingerprint = fingerprint(input);
    let created: CreatedEnquiry | null = null;
    const result = await this.db.transaction(async (client) => {
      await client.query('SELECT id FROM accounts WHERE id=$1 FOR UPDATE', [account.accountId]);
      const existing = await client.query<{ id: string; request_fingerprint: string }>(
        'SELECT id,request_fingerprint FROM enquiries WHERE sender_account_id=$1 AND client_request_id=$2', [account.accountId, input.clientRequestId],
      );
      if (existing.rows[0]) {
        if (existing.rows[0].request_fingerprint !== requestFingerprint) throw new ConflictException('This enquiry reference was already used for a different request.');
        return { enquiry: await this.readEnquiry(client, existing.rows[0].id, account.accountId) };
      }
      await refuseWhileHeld(client, account.accountId);
      await enforceWriteLimit(client, account, 'enquiry');
      const about = input.offeringId ? null : await this.askTarget(client, account.accountId, input.postId, input.accountId);
      const offeringId = input.offeringId ?? about?.serviceId ?? null;
      const id = randomUUID();
      if (!offeringId) {
        const { recipient, snapshot } = about!;
        await client.query(
          `INSERT INTO enquiries(id,sender_account_id,recipient_account_id,client_request_id,request_fingerprint,offering_id,post_id,offering_snapshot)
           VALUES($1,$2,$3,$4,$5,NULL,$6,$7::jsonb)`, [id, account.accountId, recipient.id, input.clientRequestId, requestFingerprint, input.postId, JSON.stringify(snapshot)]);
        await client.query('INSERT INTO enquiry_messages(id,enquiry_id,account_id,client_request_id,body) VALUES($1,$2,$3,$4,$5)', [randomUUID(), id, account.accountId, input.clientRequestId, input.message]);
        await this.notifyEnquiry(client, recipient.id, `enquiry:${id}`, 'enquiry', account.accountId, input.postId ? 'asked about your look' : 'sent you a message', input.message, input.postId);
        return { enquiry: await this.readEnquiry(client, id, account.accountId) };
      }
      const offering = await this.readOffering(client, offeringId);
      if (offering.accountId === account.accountId) throw new ContentValidationError('Choose another account’s offering to send an enquiry.');
      await this.assertUnblocked(client, account.accountId, offering.accountId);
      if (input.postId) {
        await this.requireEnquiryAttachment(client, input.postId, offeringId, account.accountId);
      }
      const snapshot = {
        id: offering.id, accountId: offering.accountId, owner: offering.owner,
        kind: offering.kind, name: offering.name, description: offering.description,
        version: offering.version, place: offering.place, serviceAreas: offering.serviceAreas,
      };
      await client.query(
        `INSERT INTO enquiries(id,sender_account_id,recipient_account_id,client_request_id,request_fingerprint,offering_id,post_id,offering_snapshot)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb)`,
        [id, account.accountId, offering.accountId, input.clientRequestId, requestFingerprint, offeringId, input.postId, JSON.stringify(snapshot)],
      );
      await client.query(
        'INSERT INTO enquiry_messages(id,enquiry_id,account_id,client_request_id,body) VALUES($1,$2,$3,$4,$5)',
        [randomUUID(), id, account.accountId, input.clientRequestId, input.message],
      );
      await this.notifyEnquiry(client, offering.accountId, `enquiry:${id}`, 'enquiry', account.accountId, 'sent you an enquiry', input.message, input.postId ?? null);
      created = { enquiryId: id, senderAccountId: account.accountId, recipientAccountId: offering.accountId, offeringId, postId: input.postId };
      return { enquiry: await this.readEnquiry(client, id, account.accountId) };
    });
    // After commit: attribution is idempotent and must never fail an enquiry.
    const done = created as CreatedEnquiry | null;
    if (done) for (const listener of this.enquiryListeners) await listener(done).catch(() => undefined);
    return result;
  }

  /**
   * Who an ask goes to (M-173), and what it is about: the post's own service when it has one, so the maker
   * sees the listing; otherwise the look itself, or the person. Refused for curated, closed, hidden and blocked accounts.
   */
  private async askTarget(client: SqlClient, senderId: string, postId: string | null, accountId: string | undefined) {
    const post = postId ? (await client.query<{ account_id: string; title: string | null; caption: string; service_id: string | null }>(
      `SELECT p.account_id,p.title,p.caption,(SELECT o.id FROM post_attachments pa JOIN content_offerings o ON o.id=pa.offering_id JOIN accounts a ON a.id=o.account_id
          WHERE pa.post_id=p.id AND pa.kind='own' AND pa.status='active' AND o.kind='service' AND o.status='active' AND matlao_service_shown(a.plan,o.id,o.account_id) LIMIT 1) AS service_id
       FROM posts p WHERE p.id=$1 AND p.status='published' AND p.flagged_at IS NULL AND ${postSeenSql('$2::uuid', 'NULL::text')}`, [postId, senderId])).rows[0] : null;
    if (postId && !post) throw new NotFoundException('Post not found.');
    const recipientId = post?.account_id ?? accountId!;
    if (recipientId === senderId) throw new ContentValidationError('This is your own account.');
    const recipient = (await client.query<{ id: string; display_name: string; managed: boolean; asks_open: boolean }>(
      "SELECT id,display_name,managed,asks_open FROM accounts WHERE id=$1 AND deactivated_at IS NULL AND coalesce(profile_status,'visible')<>'hidden'", [recipientId])).rows[0];
    if (!recipient) throw new NotFoundException('Account not found.');
    await this.assertUnblocked(client, senderId, recipientId);
    // A post's own service can always be asked about, as from its listing.
    if (recipient.managed && !post?.service_id) throw new ForbiddenException('Matlao-managed accounts do not take messages.');
    if (!recipient.asks_open && !post?.service_id) throw new ForbiddenException(`${recipient.display_name} is not taking messages about looks right now.`);
    return {
      recipient, serviceId: post?.service_id ?? null,
      snapshot: { accountId: recipient.id, owner: { id: recipient.id, displayName: recipient.display_name }, ...(post ? { kind: 'look', name: lookName(post.title, post.caption) } : { kind: 'person', name: 'General question' }) },
    };
  }

  whatsapp(account: ActingAccount) { return readWhatsapp(this.db, account); }
  setWhatsapp(account: { identityId: string; accountId: string }, value: unknown) { return saveWhatsapp(this.db, account, value); }
  contacts(account: ActingAccount, query: Record<string, unknown>) { return listContacts(this.db, account, query); }
  saveContact(account: ActingAccount, value: unknown) { return saveContact(this.db, account, value); }
  removeContact(account: ActingAccount, id: string) { return removeContact(this.db, account, id); }

  /** GET and PUT /api/me/asks: whether people can ask this account about its looks (M-173). */
  async askSettings(accountId: string) {
    const row = (await this.db.query<{ asks_open: boolean }>('SELECT asks_open FROM accounts WHERE id=$1', [accountId])).rows[0];
    if (!row) throw new NotFoundException('Account not found.');
    return { open: row.asks_open };
  }

  async setAskSettings(account: ActingAccount, value: unknown) {
    if (await this.isManaged(this.db, account.accountId)) throw new ForbiddenException('Matlao-managed accounts do not take messages.');
    const settings = parseAskSettings(objectInput(value));
    await this.db.query('UPDATE accounts SET asks_open=$2 WHERE id=$1', [account.accountId, settings.open]);
    return settings;
  }

  /** GET and PUT /api/me/recommendations: whether others may show this account's services in their posts (M-220). */
  async recommendationSettings(accountId: string) {
    const row = (await this.db.query<{ open: boolean }>('SELECT recommendations_open AS open FROM accounts WHERE id=$1', [accountId])).rows[0];
    if (!row) throw new NotFoundException('Account not found.');
    return { open: row.open };
  }

  async setRecommendationSettings(account: ActingAccount, value: unknown) {
    if (await this.isManaged(this.db, account.accountId)) throw new ForbiddenException('Matlao-managed accounts do not offer services.');
    const { open } = objectInput(value);
    if (typeof open !== 'boolean') throw new ContentValidationError('Choose whether others can recommend your services.');
    await this.db.transaction(async (client) => {
      await client.query('UPDATE accounts SET recommendations_open=$2 WHERE id=$1', [account.accountId, open]);
      // Recommendations that went public while it was off: now they show, so now their provider hears of them.
      if (open) await tellRecommended(client, { providerId: account.accountId });
      // The record shows who chose it, should what new accounts start with ever change (as M-148 needed).
      await client.query(`INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,'recommendations.permission',$4,$5::jsonb)`,
        [randomUUID(), account.identityId, account.accountId, account.accountId, JSON.stringify({ open })]);
    });
    return { open };
  }

  /** Tells the other side of an enquiry (M-062). Members can switch enquiry notices off. */
  private async notifyEnquiry(client: SqlClient, to: string, eventKey: string, kind: 'enquiry' | 'enquiry_reply', from: string, action: string, message: string, postId: string | null) {
    if (to === from) return;
    const name = (await client.query<{ display_name: string }>('SELECT display_name FROM accounts WHERE id=$1', [from])).rows[0]?.display_name ?? 'Someone';
    const excerpt = message.length > 120 ? message.slice(0, 117).trimEnd() + '…' : message;
    await client.query(`INSERT INTO notifications(id,account_id,event_key,kind,title,body,post_id) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(event_key) DO NOTHING`,
      [randomUUID(), to, eventKey, kind, `${name} ${action}`, excerpt, postId]);
  }

  /** `box` keeps only what came in or what this account sent: with more than 100, the page could not sort them out itself. */
  async listEnquiries(account: ActingAccount, box?: unknown) {
    if (box !== undefined && box !== 'received' && box !== 'sent') throw new ContentValidationError('Choose received or sent.');
    const mine = box === 'received' ? 'e.recipient_account_id=$1' : box === 'sent' ? 'e.sender_account_id=$1' : '(e.sender_account_id=$1 OR e.recipient_account_id=$1)';
    const rows = await this.db.query<EnquiryRow>(
      `${ENQUIRY_SELECT} WHERE ${mine} ORDER BY e.updated_at DESC,e.id DESC LIMIT 100`, [account.accountId],
    );
    return { items: rows.rows.map((row) => this.enquiryDto(row)) };
  }

  async getEnquiry(account: ActingAccount, id: unknown) {
    return { enquiry: await this.readEnquiry(this.db, uuidInput(id, 'Enquiry'), account.accountId) };
  }

  /**
   * The person has the conversation open, down to the message they name: their notices about it are read.
   * One that arrives while the page still shows the older ones stays unread.
   */
  async readEnquiryMessages(account: ActingAccount, idValue: unknown, value: unknown) {
    const id = uuidInput(idValue, 'Enquiry');
    const messageId = uuidInput(objectInput(value).messageId, 'Message');
    const last = await this.db.query(
      `SELECT 1 FROM enquiries e JOIN enquiry_messages m ON m.enquiry_id=e.id
       WHERE e.id=$1 AND m.id=$2 AND (e.sender_account_id=$3 OR e.recipient_account_id=$3)`, [id, messageId, account.accountId]);
    if (!last.rows.length) throw new NotFoundException('Enquiry not found.');
    await this.db.query(
      `UPDATE notifications n SET read_at=now() FROM enquiries e JOIN enquiry_messages m ON m.enquiry_id=e.id
       WHERE e.id=$1 AND n.account_id=$3 AND n.read_at IS NULL AND ${MESSAGE_NOTICE}
         AND (m.created_at,m.id)<=(SELECT seen.created_at,seen.id FROM enquiry_messages seen WHERE seen.id=$2)`, [id, messageId, account.accountId]);
    return { read: true };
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
      await refuseWhileHeld(client, account.accountId);
      await enforceWriteLimit(client, account, 'reply');
      const messageId = randomUUID();
      await client.query(
        'INSERT INTO enquiry_messages(id,enquiry_id,account_id,client_request_id,body) VALUES($1,$2,$3,$4,$5)',
        [messageId, id, account.accountId, clientRequestId, message],
      );
      // Whoever answers has read what came before, so its notices are not new either.
      await client.query(
        `UPDATE notifications n SET read_at=now() FROM enquiries e JOIN enquiry_messages m ON m.enquiry_id=e.id
         WHERE e.id=$1 AND n.account_id=$2 AND n.read_at IS NULL AND ${MESSAGE_NOTICE}`, [id, account.accountId]);
      const other = enquiry.sender_account_id === account.accountId ? enquiry.recipient_account_id : enquiry.sender_account_id;
      await this.notifyEnquiry(client, other, `enquiry-message:${messageId}:${id}`, 'enquiry_reply', account.accountId, 'replied to your enquiry', message, null);
      await client.query(
        `UPDATE enquiries SET status=CASE WHEN recipient_account_id=$2 THEN 'responded' ELSE status END,updated_at=now() WHERE id=$1`, [id, account.accountId],
      );
      return { enquiry: await this.readEnquiry(client, id, account.accountId) };
    });
  }

  /** Either person closes an enquiry. A closed enquiry stays readable and takes no more replies. */
  async closeEnquiry(account: ActingAccount, idValue: unknown) {
    const id = uuidInput(idValue, 'Enquiry');
    return this.db.transaction(async (client) => {
      const found = await client.query<{ status: string }>(
        'SELECT status FROM enquiries WHERE id=$1 AND (sender_account_id=$2 OR recipient_account_id=$2) FOR UPDATE', [id, account.accountId]);
      if (!found.rows[0]) throw new NotFoundException('Enquiry not found.');
      if (found.rows[0].status !== 'closed' && found.rows[0].status !== 'reported') {
        await client.query("UPDATE enquiries SET status='closed',updated_at=now() WHERE id=$1", [id]);
      }
      return { enquiry: await this.readEnquiry(client, id, account.accountId) };
    });
  }

  /** A participant reports a message the other person sent. Staff can then read it. */
  async reportEnquiryMessage(account: ActingAccount, enquiryValue: unknown, messageValue: unknown, value: unknown) {
    const enquiryId = uuidInput(enquiryValue, 'Enquiry');
    const messageId = uuidInput(messageValue, 'Message');
    const body = objectInput(value);
    if (!MODERATION_REASONS.some(reason => reason.code === body.reason)) throw new ContentValidationError('Choose a reason from the list.');
    const details = textInput(body.details ?? '', 'Details', 2000, false);
    if (body.reason === 'other' && details.length < 3) throw new ContentValidationError('Explain the reason when you choose Other.');
    return this.db.transaction(async (client) => {
      const found = await client.query<{ account_id: string }>(
        `SELECT m.account_id FROM enquiry_messages m JOIN enquiries e ON e.id=m.enquiry_id
         WHERE m.id=$1 AND m.enquiry_id=$2 AND (e.sender_account_id=$3 OR e.recipient_account_id=$3)`, [messageId, enquiryId, account.accountId]);
      const message = found.rows[0];
      if (!message) throw new NotFoundException('Message not found.');
      if (message.account_id === account.accountId) throw new ContentValidationError('You can only report a message someone else sent.');
      await enforceWriteLimit(client, account, 'report');
      await client.query(`INSERT INTO message_reports(id,message_id,account_id,reason,details) VALUES($1,$2,$3,$4,$5)
        ON CONFLICT(message_id,account_id) DO UPDATE SET reason=EXCLUDED.reason,details=EXCLUDED.details,status='pending'`, [randomUUID(), messageId, account.accountId, body.reason, details]);
      return { reported: true };
    });
  }

  private async readEnquiry(client: SqlClient, id: string, accountId: string) {
    const rows = await client.query<EnquiryRow>(
      `${ENQUIRY_SELECT} WHERE e.id=$2 AND (e.sender_account_id=$1 OR e.recipient_account_id=$1)`, [accountId, id],
    );
    if (!rows.rows[0]) throw new NotFoundException('Enquiry not found.');
    const messages = await client.query<{ id: string; account_id: string; body: string; status: string; created_at: Date | string; reported: boolean }>(
      `SELECT m.id,m.account_id,m.body,m.status,m.created_at,EXISTS(SELECT 1 FROM message_reports r WHERE r.message_id=m.id AND r.account_id=$2) AS reported
       FROM enquiry_messages m WHERE m.enquiry_id=$1 ORDER BY m.created_at,m.id LIMIT 500`, [id, accountId],
    );
    return {
      ...this.enquiryDto(rows.rows[0]),
      // A message Matlao hid or removed after a report shows as a placeholder to both people.
      messages: messages.rows.map((message) => ({ id: message.id, accountId: message.account_id, message: message.status === 'visible' ? message.body : null,
        ...(message.status !== 'visible' ? { moderated: true } : {}), ...(message.reported ? { reported: true } : {}), createdAt: dateString(message.created_at) })),
    };
  }

  /** The styles a member likes; null until they chose or skipped (M-146). Only they see them. */
  async interests(accountId: string): Promise<{ interests: string[] | null }> {
    const row = (await this.db.query<{ interests: string[] | null }>('SELECT interests FROM accounts WHERE id=$1', [accountId])).rows[0];
    return { interests: row?.interests ?? null };
  }

  async setInterests(account: ActingAccount, value: unknown) {
    const interests = parseInterests(value);
    await this.db.query('UPDATE accounts SET interests=$2::text[] WHERE id=$1', [account.accountId, interests]);
    return { interests };
  }

  async listRankedPosts(query: Record<string, unknown>, mode: FeedModeName, viewerAccountId?: string) {
    if (query.placeId) query = { ...query, placeId: await this.placeNow(uuidInput(query.placeId, 'Locality')) };
    const requested = {
      mode,
      seed: parseFeedSeed(query.seed),
      authorId: query.authorId ? uuidInput(query.authorId, 'Person') : null,
      placeId: query.placeId ? uuidInput(query.placeId, 'Locality') : null,
      tag: parseOptionalTag(query.tag),
      domainId: parseFeedDomain(query.domainId),
      style: parseFeedStyle(query.style),
    };
    const cursor = parseRankCursor(query.cursor);
    const viewer = viewerAccountId?.toLowerCase() ?? null;
    if (cursor && (cursor.v !== 2 || cursor.viewer !== viewer || cursor.mode !== requested.mode || cursor.seed !== requested.seed
      || cursor.authorId !== requested.authorId || cursor.placeId !== requested.placeId || cursor.tag !== requested.tag
      || cursor.domainId !== requested.domainId || cursor.style !== requested.style)) {
      throw new ContentValidationError('The feed cursor is invalid.');
    }
    const limit = query.limit === undefined || query.limit === '' ? 12 : parseLimit(query.limit);
    const [following, { interests }] = await Promise.all([
      this.followingAccounts(viewerAccountId),
      viewerAccountId && mode === 'discover' ? this.interests(viewerAccountId) : { interests: null },
    ]);
    const liked = new Set(interests ?? []);
    // interestsAsked is false only for a signed-in viewer Matlao has not asked yet.
    const facets = cursor ? {} : { ...await this.feedFacets(viewerAccountId), ...(viewerAccountId && mode === 'discover' ? { interestsAsked: interests !== null } : {}) };
    // A style outside the list can match nothing, so no post is read for it.
    if (requested.style && !(STYLE_CATEGORIES as readonly string[]).includes(requested.style)) {
      return { items: [], nextCursor: null, mode, seed: requested.seed, followingCount: following.length, following, ...facets };
    }
    // Following reads each followed person's newest posts through their own index instead of
    // walking every public post looking for them: 2.5 s at a million posts before (M-116).
    // Same filters, same newest 1500 overall.
    const followingIds = mode === 'following' ? following.map((account) => account.id) : null;
    const candidates = await this.db.query<{
      id: string; account_id: string; created_at: Date | string; published_at: Date | string | null; caption: string; style_category: string | null;
    }>(
      `SELECT p.id, p.account_id, p.created_at, p.published_at, p.caption, p.style_category
       FROM ${followingIds ? `unnest($8::uuid[]) AS followed(id) CROSS JOIN LATERAL (
         SELECT * FROM posts fp WHERE fp.account_id=followed.id AND fp.status='published' AND fp.visibility='public'
         ORDER BY fp.published_at DESC NULLS LAST, fp.id DESC LIMIT ${FEED_CANDIDATE_LIMIT}) p` : 'posts p'}
       WHERE p.status='published' AND p.visibility='public'
         AND ($1::text='all' OR p.domain_id=$1)
         AND ($2::uuid IS NULL OR p.place_id=$2)
         AND ($3::uuid IS NULL OR p.account_id=$3)
         AND ($4::text IS NULL OR position(('#' || $4) in lower(p.caption)) > 0)
         AND ($5::uuid IS NULL OR NOT EXISTS (
           SELECT 1 FROM account_blocks b
           WHERE (b.blocker_account_id=p.account_id AND b.blocked_account_id=$5)
              OR (b.blocker_account_id=$5 AND b.blocked_account_id=p.account_id)))
         AND ($6::text <> 'following' OR EXISTS (
           SELECT 1 FROM account_follows f
           WHERE f.follower_account_id=$5 AND f.followee_account_id=p.account_id))
         AND ($7::text IS NULL OR p.style_category=$7)
       ORDER BY p.published_at DESC NULLS LAST, p.id DESC
       LIMIT ${FEED_CANDIDATE_LIMIT}`,
      [requested.domainId, requested.placeId, requested.authorId, requested.tag || null, viewerAccountId ?? null, mode, requested.style || null, ...(followingIds ? [followingIds] : [])],
    );
    const follows = new Set(following.map((account) => account.id));
    const eligible = candidates.rows.filter((row) => !requested.tag || captionTags(row.caption).includes(requested.tag));
    const ranked = rankFeedRows(eligible.map((row) => ({
      id: row.id,
      accountId: row.account_id,
      publishedAt: new Date(row.published_at ?? row.created_at).getTime(),
      liked: row.style_category !== null && liked.has(row.style_category),
    })), mode, follows, requested.seed);
    const after = cursor ? ranked.filter((row) => isAfterFeedAnchor(row, cursor.anchor, mode, follows, requested.seed)) : ranked;
    const selected: PostRow[] = [];
    let index = 0;
    let lastSeen: typeof ranked[number] | null = null;
    while (selected.length < limit && index < after.length) {
      const take = after.slice(index, index + (limit - selected.length));
      index += take.length;
      lastSeen = take[take.length - 1] ?? lastSeen;
      const hydrated = await this.db.query<PostRow>(
        `${POST_SELECT}
         WHERE p.id = ANY($1::uuid[]) AND p.status='published' AND p.visibility='public'
           AND ($2::text='all' OR p.domain_id=$2)
           AND ($3::uuid IS NULL OR p.place_id=$3)
           AND ($4::uuid IS NULL OR p.account_id=$4)
           AND ($5::uuid IS NULL OR NOT EXISTS (
             SELECT 1 FROM account_blocks b
             WHERE (b.blocker_account_id=p.account_id AND b.blocked_account_id=$5)
                OR (b.blocker_account_id=$5 AND b.blocked_account_id=p.account_id)))
           AND ($6::text <> 'following' OR EXISTS (
             SELECT 1 FROM account_follows f
             WHERE f.follower_account_id=$5 AND f.followee_account_id=p.account_id))
           AND ($7::text IS NULL OR p.style_category=$7)`,
        [take.map((row) => row.id), requested.domainId, requested.placeId, requested.authorId, viewerAccountId ?? null, mode, requested.style || null],
      );
      const byId = new Map(hydrated.rows.map((row) => [row.id, row]));
      for (const candidate of take) {
        const row = byId.get(candidate.id);
        if (row && (!requested.tag || captionTags(row.caption).includes(requested.tag))) selected.push(row);
      }
    }
    const items = await this.projectPosts(this.db, selected, undefined, viewerAccountId, null, true);
    const nextCursor = index < after.length && lastSeen
      ? encodeRankCursor({ v: 2, viewer, ...requested, anchor: feedAnchor(lastSeen, mode, follows, requested.seed) })
      : null;
    return { items, nextCursor, mode, seed: requested.seed, followingCount: following.length, following, ...facets };
  }

  async listSaved(account: ActingAccount, query: Record<string, unknown>) {
    const cursor = parseCursor(query.cursor);
    const limit = parseLimit(query.limit);
    const terms = savedSearchTerms(query.q);
    // Search covers only text every viewer of the post can already see: caption, publisher,
    // collection, place and hashtags. Private narration, transcripts and context are never searched.
    const searchable = `lower(concat_ws(' ', p.caption, p.title, p.style_category, a.display_name, c.name, l.name, l.parent_name, array_to_string(p.hashtags, ' ')))`;
    const where = `s.account_id=$1 AND p.status='published' AND ${postSeenSql('$1')}
         AND NOT EXISTS (
           SELECT 1 FROM account_blocks b
           WHERE (b.blocker_account_id=p.account_id AND b.blocked_account_id=$1)
              OR (b.blocker_account_id=$1 AND b.blocked_account_id=p.account_id))
         AND ${searchable} LIKE ALL($2::text[])`;
    const patterns = terms.map(term => '%' + term.replace(/[\\%_]/g, character => '\\' + character) + '%');
    const rows = await this.db.query<PostRow & { saved_at: Date | string }>(
      `${postSelect(', s.created_at AS saved_at')}
       JOIN post_saves s ON s.post_id=p.id
       WHERE ${where}
         AND ($3::timestamptz IS NULL OR (s.created_at,p.id)<($3::timestamptz,$4::uuid))
       ORDER BY s.created_at DESC, p.id DESC LIMIT $5`,
      [account.accountId, patterns, cursor?.createdAt ?? null, cursor?.id ?? null, limit + 1],
    );
    const selected = rows.rows.slice(0, limit);
    const items = await this.projectPosts(this.db, selected, undefined, account.accountId, null, true);
    const last = selected.at(-1);
    // The total counts every matching save across all pages, so the page can say how many exist
    // without treating the loaded pages as the whole list.
    const total = cursor ? undefined : Number((await this.db.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM post_saves s JOIN posts p ON p.id=s.post_id
       JOIN accounts a ON a.id=p.account_id JOIN collections c ON c.id=p.collection_id JOIN places l ON l.id=p.place_id
       WHERE ${where}`,
      [account.accountId, patterns],
    )).rows[0]?.count ?? 0);
    return { items, nextCursor: rows.rows.length > limit && last ? encodeCursor(last.saved_at, last.id) : null, ...(total === undefined ? {} : { total }), query: terms.join(' ') };
  }

  async publicProfile(idValue: unknown, viewerAccountId?: string, query: Record<string, unknown> = {}) {
    const id = uuidInput(idValue, 'Account');
    const accounts = await this.db.query<{
      id: string; display_name: string; kind: string; handle: string | null; bio: string; portrait_asset_id: string | null; plan: string; managed?: boolean; profile_status?: string; asks_open: boolean; organization_type?: string | null; organization_business_category?: string | null;
      display_name_source?: string; display_name_changed_at?: Date | string | null; portrait_open: boolean;
    }>(
      `SELECT id, display_name, kind, handle, bio, ${portraitSql('$2::uuid')} AS portrait_asset_id, ${portraitSql('NULL::uuid')} IS NOT NULL AS portrait_open, plan, managed, profile_status, asks_open, organization_type, organization_business_category, display_name_source, display_name_changed_at FROM accounts a WHERE id=$1`, [id, viewerAccountId ?? null],
    );
    const account = accounts.rows[0];
    if (!account) throw new NotFoundException('Account not found.');
    if (viewerAccountId && viewerAccountId !== id && await this.isBlocked(this.db, viewerAccountId, id)) {
      throw new NotFoundException('Account not found.');
    }
    // M-100: a deactivated account shows only that it is deactivated, and by whom. Its owner sees it all.
    if (viewerAccountId !== id) {
      const notice = await deactivationNotice(this.db, id);
      if (notice) return { account: { id, displayName: notice.by === 'unavailable' ? 'Account unavailable' : 'Deactivated account', kind: account.kind }, deactivated: notice, posts: [], collections: [], items: [] };
    }
    const published = await this.db.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM posts WHERE account_id=$1 AND status='published' AND visibility='public'", [id],
    );
    const publishedCount = Number(published.rows[0]?.count ?? 0);
    if (publishedCount === 0 && viewerAccountId !== id) throw new NotFoundException('Account not found.');
    const collectionTotal = await this.db.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM (
         SELECT c.id FROM collections c
         JOIN posts p ON p.collection_id=c.id AND p.status='published' AND p.visibility='public'
         WHERE c.account_id=$1 AND c.deleted_at IS NULL
         GROUP BY c.id
       ) published_collections`, [id],
    );
    const counts = await this.relationshipCounts(id);
    const followed = viewerAccountId ? await this.db.query(
      'SELECT 1 FROM account_follows WHERE follower_account_id=$1 AND followee_account_id=$2', [viewerAccountId, id],
    ) : { rows: [] };
    const cursor = collectionCursor(query.cursor);
    const collections = await this.db.query<{ id: string; name: string; published_count: string }>(
      `SELECT c.id, c.name, count(p.id)::text AS published_count
       FROM collections c
       JOIN posts p ON p.collection_id=c.id AND p.status='published' AND p.visibility='public'
       WHERE c.account_id=$1 AND c.deleted_at IS NULL
         AND ($4::boolean = false OR (lower(c.name), c.id) > ($2, $3::uuid))
       GROUP BY c.id, c.name
       ORDER BY lower(c.name), c.id
       LIMIT 25`,
      [id, cursor?.name ?? '', cursor?.id ?? '00000000-0000-0000-0000-000000000000', cursor !== null],
    );
    const page = collections.rows.slice(0, 24);
    const next = collections.rows.length > 24 ? page[page.length - 1] : undefined;
    const covers = await this.db.query<{ collection_id: string; post_id: string; asset_id: string; width: number | null; height: number | null; ordinal: string; has_small: boolean; small_width: number | null; small_height: number | null }>(
      `SELECT collection_id, post_id, asset_id, width, height, ordinal, has_small, small_width, small_height FROM (
         SELECT c.id AS collection_id, p.id AS post_id, m.id AS asset_id, m.width, m.height, m.small_key IS NOT NULL AS has_small, m.small_width, m.small_height,
                row_number() OVER (PARTITION BY c.id ORDER BY p.published_at DESC NULLS LAST, p.id DESC, pm.position, m.id) AS ordinal
         FROM collections c
         JOIN posts p ON p.collection_id=c.id AND p.status='published' AND p.visibility='public'
         JOIN post_media pm ON pm.post_id=p.id
         JOIN media_assets m ON m.id=pm.asset_id AND m.kind='image' AND m.status='ready'
           AND ${assetSeenSql('NULL::uuid')}
         WHERE c.account_id=$1
       ) ranked
       WHERE ordinal <= 3
       ORDER BY collection_id, ordinal`, [id],
    );
    const coversByCollection = new Map<string, { url: string; width?: number; height?: number }[]>();
    for (const cover of covers.rows) {
      const width = Number(cover.width);
      const height = Number(cover.height);
      const item = {
        // Album covers are small tiles, so they use the small rendition when it exists.
        url: `/api/media/${cover.asset_id}/content?postId=${encodeURIComponent(cover.post_id)}${cover.has_small ? '&size=small' : ''}`,
        ...(cover.has_small && cover.small_width && cover.small_height ? { width: Number(cover.small_width), height: Number(cover.small_height) }
          : Number.isInteger(width) && width > 0 && Number.isInteger(height) && height > 0 ? { width, height } : {}),
      };
      const list = coversByCollection.get(cover.collection_id) ?? [];
      list.push(item);
      coversByCollection.set(cover.collection_id, list);
    }
    const places = await this.db.query<{ name: string; country_code: string }>(
      `SELECT DISTINCT l.name, l.country_code
       FROM posts p
       JOIN places l ON l.id=p.place_id
       WHERE p.account_id=$1 AND p.status='published' AND p.visibility='public'
       ORDER BY l.name
       LIMIT 6`, [id],
    );
    const posts = await this.db.query<PostRow>(
      `${POST_SELECT} WHERE p.account_id=$1 AND p.status='published' AND p.visibility='public'
       ORDER BY p.published_at DESC NULLS LAST, p.created_at DESC, p.id DESC LIMIT 12`, [id],
    );
    const own = viewerAccountId === id;
    const storedBio = account.bio ?? '';
    const bioLimit = allowance((await loadSettings(this.db)).plans, account.plan, 'bioCharacters');
    // A profile photo and bio Matlao hid stay visible only to their owner (M-023 card answer).
    const profileHidden = account.profile_status === 'hidden';
    const showProfile = own || !profileHidden;
    const areas = places.rows.map((place) => placeLabel(place.name, place.country_code));
    return {
      account: {
        id: account.id,
        displayName: account.display_name,
        kind: account.kind,
        handle: account.handle,
        location: areas.length ? 'Posts from ' + areas.join(' · ') : 'No public posts',
        ...(account.managed ? { curated: true } : {}),
        ...takesAsks(account.managed, account.asks_open && !profileHidden),
        // Described by the organisation's owner, shown as self-described, never verified (M-028).
        ...(account.kind === 'organization' && (account.organization_type || account.organization_business_category) ? { organizationType: organizationTypeView(account.organization_type ?? null, account.organization_business_category ?? null) } : {}),
        ...(account.portrait_asset_id && showProfile ? { portraitUrl: `/api/media/${account.portrait_asset_id}/content?size=small` } : {}),
      },
      bio: showProfile ? biographyParts(storedBio, account.plan, bioLimit) : [],
      followerCount: counts.followers,
      followingCount: counts.following,
      followedByViewer: followed.rows.length > 0,
      collectionCount: Number(collectionTotal.rows[0]?.count ?? 0),
      postCount: publishedCount,
      collections: page.map((collection) => {
        const collectionCovers = coversByCollection.get(collection.id) ?? [];
        return {
          id: collection.id,
          name: collection.name,
          publishedCount: Number(collection.published_count),
          covers: collectionCovers,
          ...(collectionCovers[0] ? { coverUrl: collectionCovers[0].url } : {}),
        };
      }),
      ...(next ? { nextCursor: encodeCollectionCursor(next.name, next.id) } : {}),
      posts: await this.projectPosts(this.db, posts.rows, undefined, viewerAccountId, null, true),
      ...(own ? {
        editable: {
          bio: storedBio,
          handle: account.handle,
          // M-109: a personal member names themselves here, once every 14 days.
          displayName: account.display_name,
          nameEditable: account.kind === 'personal' && !account.managed,
          ...(account.display_name_source === 'member' && account.display_name_changed_at
            && new Date(account.display_name_changed_at).getTime() + DISPLAY_NAME_DAYS * 86_400_000 > Date.now()
            ? { nameChangeAvailableAt: new Date(new Date(account.display_name_changed_at).getTime() + DISPLAY_NAME_DAYS * 86_400_000).toISOString() } : {}),
          portraitAssetId: account.portrait_asset_id,
          // The photo's own privacy keeps it from other people: they see initials (staff testing, 31 Dec 2026).
          ...(account.portrait_asset_id && !account.portrait_open ? { portraitHidden: true } : {}),
          bioLimit,
          linksAllowed: linksAllowed(account.plan),
          bioHidden: storedBio.length > 0 && publicBiography(storedBio, account.plan, bioLimit).length === 0,
          ...(profileHidden ? { hiddenByMatlao: true } : {}),
        },
      } : {}),
    };
  }

  async updateProfile(account: ActingAccount, body: unknown) {
    await this.db.transaction(async (client) => {
      const current = await client.query<{ handle: string | null; bio: string; portrait_asset_id: string | null; plan: string; kind: string; managed: boolean; display_name: string; display_name_source: string; display_name_changed_at: Date | string | null }>(
        'SELECT handle, bio, portrait_asset_id, plan, kind, managed, display_name, display_name_source, display_name_changed_at FROM accounts WHERE id=$1 FOR UPDATE', [account.accountId],
      );
      const row = current.rows[0];
      if (!row) throw new NotFoundException('Account not found.');
      const patch = parseProfilePatch(body, { curated: row.managed });
      // A personal member's own handle hold names them, so they can take it back from a fresh
      // account after deletion. Organisation and curated holds name only the account.
      const holder = { accountId: account.accountId, identityId: row.kind === 'personal' && !row.managed ? account.identityId : null };
      let handle = row.handle;
      let bio = row.bio ?? '';
      let portrait = row.portrait_asset_id;
      let displayName = row.display_name;
      let renamed = false;
      if ('displayName' in patch && patch.displayName !== row.display_name) {
        // M-109: members name themselves in Matlao. Organisation names come from AccessLobby,
        // and a curated account is renamed from Admin (approved when an account manager asks).
        if (row.managed) throw new ContentValidationError('Rename a curated account from Admin > Curated accounts.');
        if (row.kind !== 'personal') throw new ContentValidationError('An organisation’s name is set in AccessLobby.');
        if (row.display_name_source === 'member' && row.display_name_changed_at) {
          const next = new Date(row.display_name_changed_at).getTime() + DISPLAY_NAME_DAYS * 86_400_000;
          if (Date.now() < next) {
            throw new ContentValidationError(`You can change your name again on ${new Date(next).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}.`);
          }
        }
        displayName = patch.displayName!;
        renamed = true;
      }
      if ('handle' in patch) handle = patch.handle ?? null;
      if ('bio' in patch) {
        const limit = allowance((await loadSettings(client)).plans, row.plan, 'bioCharacters');
        const text = (patch.bio ?? '').trim();
        if (text && !limit) throw new ContentValidationError('A profile bio is available with Plus and above.');
        if (Array.from(text).length > limit) throw new ContentValidationError(`Keep your bio within ${limit.toLocaleString('en-US')} characters.`);
        bio = text;
      }
      if ('portraitAssetId' in patch) {
        if (!patch.portraitAssetId) portrait = null;
        // The picture they already have can always be saved again: a new name must not wait for it.
        else if (patch.portraitAssetId !== portrait || patch.makePortraitPublic) {
          const asset = await client.query<{ open: boolean }>(
            `SELECT ${assetSeenSql('NULL::uuid')} IS TRUE AS open FROM media_assets m WHERE id=$1 AND account_id=$2 AND kind='image' AND status='ready'`,
            [patch.portraitAssetId, account.accountId],
          );
          if (!asset.rows.length) throw new ContentValidationError('Choose a ready photo from your own library.');
          if (!asset.rows[0].open) {
            if (!patch.makePortraitPublic) throw new ContentValidationError('Your profile picture is seen by everyone, and this photo is not public. Make it public, or choose another.', 'portrait_not_public');
            await setMediaVisibility(client, account.accountId, patch.portraitAssetId, 'public');
          }
          portrait = patch.portraitAssetId;
        }
      }
      const handleChanged = (handle ?? null) !== (row.handle ?? null);
      if (handleChanged && handle) await claimHandle(client, handle, holder);
      try {
        await client.query('UPDATE accounts SET handle=$2, bio=$3, portrait_asset_id=$4 WHERE id=$1', [account.accountId, handle, bio, portrait]);
      } catch (error) {
        if (uniqueViolation(error)) throw new ContentValidationError('That handle is already in use.');
        throw error;
      }
      if (handleChanged && row.handle) await holdHandle(client, row.handle, holder, 'changed');
      if (renamed) {
        await client.query("UPDATE accounts SET display_name=$2, display_name_source='member', display_name_changed_at=now() WHERE id=$1", [account.accountId, displayName]);
        await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
          [randomUUID(), account.identityId, account.accountId, 'profile.display_name_changed', account.accountId, JSON.stringify({ from: row.display_name, to: displayName })]);
      }
      if (handleChanged) {
        await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
          [randomUUID(), account.identityId, account.accountId, 'profile.handle_changed', account.accountId, JSON.stringify({ from: row.handle, to: handle })]);
      }
    });
    return this.publicProfile(account.accountId, account.accountId);
  }

  async listPublicCollections(viewerAccountId?: string, query: Record<string, unknown> = {}) {
    const offset = parseOffsetCursor(query.cursor);
    const recent = await this.recentOwners('collection_id', offset + 41);
    const run = (ids: string[] | null) => this.db.query<{ id: string; name: string; account_id: string; display_name: string; published_count: string }>(
      `SELECT c.id, c.name, c.account_id, a.display_name, count(p.id)::text AS published_count
       FROM collections c
       JOIN accounts a ON a.id=c.account_id
       JOIN posts p ON p.collection_id=c.id AND p.status='published' AND p.visibility='public'
       WHERE c.visibility='public' AND ($3::uuid[] IS NULL OR c.id = ANY($3::uuid[])) AND ($1::uuid IS NULL OR NOT EXISTS (
         SELECT 1 FROM account_blocks b
         WHERE (b.blocker_account_id=a.id AND b.blocked_account_id=$1)
            OR (b.blocker_account_id=$1 AND b.blocked_account_id=a.id)))
       GROUP BY c.id, c.name, c.account_id, a.display_name
       ORDER BY max(p.published_at) DESC NULLS LAST, c.id
       LIMIT 41 OFFSET $2`,
      [viewerAccountId ?? null, offset, ids],
    );
    const rows = await this.withRecentOwners(recent, offset, run);
    const more = rows.rows.length > 40 && offset + 40 <= MAX_LIST_OFFSET;
    rows.rows = rows.rows.slice(0, 40);
    const covers = await this.latestCovers('collection_id', rows.rows.map((row) => row.id), 4);
    return {
      items: rows.rows.map((row) => ({
        id: row.id, name: row.name, publishedCount: Number(row.published_count),
        owner: { id: row.account_id, displayName: row.display_name },
        covers: covers.get(row.id) ?? [],
      })),
      nextCursor: more ? encodeOffsetCursor(offset + 40) : null,
    };
  }

  async publicCollection(idValue: unknown, query: Record<string, unknown>, viewerAccountId?: string) {
    const id = uuidInput(idValue, 'Collection');
    const cursor = parseCursor(query.cursor);
    const limit = query.limit === undefined || query.limit === '' ? 12 : parseLimit(query.limit);
    const key = typeof query.key === 'string' && query.key.length <= 128 ? query.key : null;
    const rows = await this.db.query<{ id: string; name: string; account_id: string; display_name: string; visibility: string }>(
      `SELECT c.id, c.name, c.account_id, a.display_name, c.visibility
       FROM collections c JOIN accounts a ON a.id=c.account_id
       WHERE c.id=$1 AND c.deleted_at IS NULL AND ($2::uuid=c.account_id OR EXISTS (
         SELECT 1 FROM posts p WHERE p.collection_id=c.id AND p.status='published'))
       AND ${collectionSeenSql('$2::uuid', '$3::text')}`,
      [id, viewerAccountId ?? null, key],
    );
    const collection = rows.rows[0];
    if (!collection) throw new NotFoundException('Collection not found.');
    if (viewerAccountId && viewerAccountId !== collection.account_id && await this.isBlocked(this.db, viewerAccountId, collection.account_id)) {
      throw new NotFoundException('Collection not found.');
    }
    const posts = await this.db.query<PostRow>(
      `${POST_SELECT} WHERE p.collection_id=$1 AND p.status='published' AND ${postSeenSql('$4::uuid', '$6::text')}
       AND ($2::timestamptz IS NULL OR (p.created_at,p.id)<($2::timestamptz,$3::uuid))
       AND ($4::uuid IS NULL OR NOT EXISTS (
         SELECT 1 FROM account_blocks b
         WHERE (b.blocker_account_id=p.account_id AND b.blocked_account_id=$4)
            OR (b.blocker_account_id=$4 AND b.blocked_account_id=p.account_id)))
       ORDER BY p.created_at DESC, p.id DESC LIMIT $5`,
      [id, cursor?.createdAt ?? null, cursor?.id ?? null, viewerAccountId ?? null, limit + 1, linkKey(key)],
    );
    const selected = posts.rows.slice(0, limit);
    const last = selected.at(-1);
    return {
      collection: { id: collection.id, name: collection.name, visibility: collection.visibility, owner: { id: collection.account_id, displayName: collection.display_name } },
      items: await this.projectPosts(this.db, selected, undefined, viewerAccountId, linkKey(key), true),
      nextCursor: posts.rows.length > limit && last ? encodeCursor(last.created_at, last.id) : null,
    };
  }

  /**
   * GET /api/search. A search that finds nothing is tried again spelled right, then without the words that
   * match nothing, then without a price or home visit read from its words; `note` says what changed (M-173).
   */
  async searchPublic(query: Record<string, unknown>, viewerAccountId?: string, context?: SearchContext) {
    const { answer, help, areaPlaces } = await this.runSearch(query, viewerAccountId, context);
    // A paid match is a match too: only a search that finds nothing at all is tried another way.
    if (answer.posts.length || answer.sponsored.length || answer.services.length) return { ...answer, note: undefined as SearchNote | undefined };
    const nothing = async (others: string[] = []) => ({ ...answer, wider: await this.widerSearch(query, help, areaPlaces, others, viewerAccountId, context), note: undefined as SearchNote | undefined });
    if (!help) return nothing();
    const { maxPrice, home, ...rest } = query;
    // M-171: a place typed in full is never left out, so a try that finds nothing leaves `nothingNear` as
    // the answer; one that finds something says in `note` what it changed. A page never says both.
    const { meant, home: country } = help;
    const kept = meant?.sure ? meant.words.map((index) => help.typed[index]!) : [];
    const again: SecondTry = { home: country, meant: (typed) => (kept.length && kept.every((word) => typed.includes(word)) ? { ...meant!, words: kept.map((word) => typed.indexOf(word)) } : null) };
    const attempts = await this.otherSearches(help.q, help.typed, help.named, help.said, new Set(kept));
    for (const attempt of attempts) {
      const price = attempt.drop.includes('price') ? help.chosen.maxPriceMinor : help.terms.maxPriceMinor;
      const visits = attempt.drop.includes('home') ? help.chosen.homeVisits : help.terms.homeVisits;
      const found = (await this.runSearch({ ...rest, q: attempt.q, ...(price === null ? {} : { maxPrice: String(price / 100) }), ...(visits ? { home: '1' } : {}) }, viewerAccountId, context, again)).answer;
      if (found.posts.length || found.services.length) return { ...found, note: attempt.note as SearchNote | undefined };
    }
    return nothing(attempts.filter((attempt) => !attempt.drop.length).map((attempt) => attempt.q));
  }

  /**
   * EA-239: the same look in the whole country, for a town or region that has nothing in or near it.
   * Offered only when that search's first page holds something from that country, so the button keeps its promise.
   * others: the search spelled right or with fewer words, best first; the first that finds something is offered.
   * `look` is what is left of the words without the place; `q` is the search to open, with no place filter.
   */
  private async widerSearch(query: Record<string, unknown>, help: { q: string; meant: SearchArea | null; typed: string[]; terms: OfferTerms; home: string | null } | null,
    areaPlaces: string[], others: string[], viewerAccountId?: string, context?: SearchContext) {
    // Without words read for a place, a typed handle is a person: nobody else is an answer to that.
    if (query.cursor || (!help && textInput(query.q, 'Search', 120, false).trim())) return undefined;
    const meant = help?.meant?.sure ? help.meant : null;
    if (!meant?.country && !areaPlaces.length) return undefined;
    const home = help?.home ?? await this.homeCountry(viewerAccountId, context);
    const country = meant?.country ?? await this.countryOf(areaPlaces, home);
    if (!country) return undefined;
    const terms = help?.terms ?? parseOfferTerms(query);
    const place = countryLabel(country);
    const placeWords = new Set(meant?.words.map((index) => help!.typed[index]));
    const lookOf = (q: string) => searchWords(q).map((word) => word.typed).filter((word) => !placeWords.has(word));
    const looks = [...new Map([help?.q ?? '', ...others.slice(0, WIDER_TRIES)].map((q) => [lookOf(q).join(' '), lookOf(q)])).entries()];
    const { area: _area, maxPrice: _price, home: _visits, ...rest } = query;
    const countryWords = new Set(searchWords(place).map((word) => word.typed));
    for (const [look, words] of looks) {
      // The place alone is worth it only for a chosen style, price or visit, never as what is left of a look.
      if (!look && (looks[0][0] || (!parseFeedStyle(query.style) && !hasTerms(terms)))) continue;
      const q = look ? `${look} in ${place}` : place;
      // The page must read these words as they were checked: the country not cut off, nothing taken for a price or a visit.
      if (q.length > 120 || words.length + countryWords.size > MAX_SEARCH_WORDS || readSearch(q).q !== q) continue;
      // "ghana" left of "ghana weaving", or "cheap", which a search with other words leaves out, is no look.
      if (look && !searchWords(q).some((word) => words.includes(word.typed) && !countryWords.has(word.typed))) continue;
      const { ids, serviceIds } = await this.runSearch({ ...rest, q, ...(terms.maxPriceMinor === null ? {} : { maxPrice: String(terms.maxPriceMinor / 100) }), ...(terms.homeVisits ? { home: '1' } : {}) },
        viewerAccountId, context, { home, meant: () => null, check: true });
      if (await this.someIn(country, ids, serviceIds)) return { place, look, q };
    }
    return undefined;
  }

  /** Whether one of these posts or services is in a country: a text may only name it ("trained in Ghana"). */
  private async someIn(country: string, postIds: string[], serviceIds: string[]) {
    if (!postIds.length && !serviceIds.length) return false;
    return (await this.db.query<{ some: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM places l WHERE l.country_code=$1 AND l.id IN (
         SELECT place_id FROM posts WHERE id = ANY($2::uuid[]) UNION SELECT place_id FROM content_offerings WHERE id = ANY($3::uuid[])
         UNION SELECT place_id FROM offering_areas WHERE offering_id = ANY($3::uuid[]))) AS some`, [country, postIds, serviceIds])).rows[0].some;
  }

  /** The place that a joined place became, or the same id (M-223). */
  private async placeNow(id: string, client: Pick<SqlClient, 'query'> = this.db) {
    return (await client.query<{ id: string }>("SELECT replaced_by_id AS id FROM places WHERE id=$1 AND status='merged' AND replaced_by_id IS NOT NULL", [id])).rows[0]?.id ?? id;
  }

  /**
   * The places a location filter means: those called so and those that lie in it. A name that no approved
   * place carries first may be another spelling of one, or of a place that was joined to it: then it means
   * that place, under its own name, and what lies in it (M-223).
   */
  private async areaNamed(area: string): Promise<{ name: string; ids: string[] }> {
    if (!area) return { name: '', ids: [] };
    const found = (await this.db.query<{ id: string; replaced_by_id: string | null; own: boolean }>(
      `SELECT id,replaced_by_id,(status='approved' AND lower(name)=lower($1)) AS own FROM places
       WHERE lower(name)=lower($1) OR (lower(coalesce(parent_name,''))=lower($1) AND status<>'merged')`, [area])).rows;
    const ids = found.map((row) => row.replaced_by_id ?? row.id);
    if (found.some((row) => row.own)) return { name: area, ids };
    const now = (await this.db.query<{ id: string; name: string; country_code: string }>(
      `SELECT id,name,country_code FROM places WHERE status='approved'
         AND (id=ANY($1::uuid[]) OR string_to_array(btrim(name_keys,'|'),'|') && ARRAY[$2::text]) ORDER BY id LIMIT 50`,
      [found.flatMap((row) => row.replaced_by_id ?? []), placeKey(area)])).rows;
    if (!now.length) return { name: area, ids };
    const inside = (await this.db.query<{ id: string }>(
      `SELECT p.id FROM places p WHERE p.status<>'merged' AND p.parent_name IS NOT NULL AND (lower(p.parent_name),p.country_code::text) IN (
         SELECT lower(n.name),n.country FROM unnest($1::text[],$2::text[]) AS n(name,country))`, [now.map((row) => row.name), now.map((row) => row.country_code)])).rows;
    return { name: now.every((row) => row.name === now[0].name) ? now[0].name : area, ids: [...new Set([...ids, ...now.map((row) => row.id), ...inside.map((row) => row.id)])] };
  }

  /** The country of these places. Of namesakes in several countries, the visitor's own, then Ghana, or none. */
  private async countryOf(placeIds: string[], home: string | null) {
    const codes = (await this.db.query<{ country_code: string }>('SELECT DISTINCT country_code FROM places WHERE id = ANY($1::uuid[])', [placeIds])).rows.map((row) => row.country_code.trim());
    return codes.length === 1 ? codes[0] : [home, 'GH'].find((code) => code && codes.includes(code)) ?? null;
  }

  /** One search. A second try of the same search is not counted again and carries no paid posts. */
  private async runSearch(query: Record<string, unknown>, viewerAccountId?: string, context?: SearchContext, again?: SecondTry) {
    const secondTry = Boolean(again);
    // M-173: a price or a home visit written in the words ("home service under 200 cedis") is a filter.
    // A second try gets them as filters: read again, what is left of "over 500 cedis" would become the most.
    const typedQ = textInput(query.q, 'Search', 120, false).trim();
    const read: ReadSearch = secondTry ? { q: typedQ, maxPriceMinor: null, homeVisits: false, said: {} } : readSearch(typedQ);
    const q = read.q;
    const chosen = parseOfferTerms(query);
    const terms: OfferTerms = { maxPriceMinor: chosen.maxPriceMinor ?? read.maxPriceMinor, homeVisits: chosen.homeVisits || read.homeVisits };
    const { name: area, ids: areaIds } = await this.areaNamed(textInput(query.area, 'Location', 160, false).trim());
    const domain = query.domain === undefined || query.domain === '' ? 'hair' : parseFeedDomain(query.domain);
    const style = parseFeedStyle(query.style);
    const cursor = parseCursor(query.cursor);
    const limit = parseLimit(query.limit);
    const escaped = q.replace(/[\\%_]/g, '\\$&');
    const pattern = q ? `%${escaped}%` : null;
    // M-116: words go through the posts_public_words index (migration 0149); names of
    // collections, places and people are matched first and passed in as ids, so no search
    // reads every post. Words match whole words or their start ("knot" finds "knotless").
    // "@ama" looks for people by handle only: those starting with it, and their posts.
    const handle = /^@[a-z0-9_]+$/i.test(q) ? q.slice(1).toLowerCase() : null;
    // M-168: every word must match, but each may match a different thing: "braider osu" finds a
    // braiding post whose place is Osu. "braider" also finds braids and braiding (search-words.ts).
    const words = handle ? [] : searchWords(q);
    const queries = words.map(wordQuery);
    const tsQuery = queries.length ? queries.join(' & ') : null;
    // A plain word that is exactly someone's handle finds them too.
    const exactHandle = handle ?? (/^[a-z0-9_]+$/i.test(q) ? q.toLowerCase() : null);
    const names = { area_places: areaIds, ...(tsQuery || handle ? (await this.db.query<{ collections: string[]; places: string[]; accounts: string[] }>(
      `SELECT ARRAY(SELECT id FROM collections WHERE $1::text IS NOT NULL AND to_tsvector('simple'::regconfig, name) @@ to_tsquery('simple', $1) LIMIT ${SEARCH_NAME_MATCHES}) AS collections,
              ARRAY(SELECT id FROM places WHERE $1::text IS NOT NULL AND to_tsvector('simple'::regconfig, name || ' ' || coalesce(parent_name, '')) @@ to_tsquery('simple', $1) LIMIT ${SEARCH_NAME_MATCHES}) AS places,
              ARRAY((SELECT id FROM accounts WHERE $1::text IS NOT NULL AND to_tsvector('simple'::regconfig, display_name) @@ to_tsquery('simple', $1) LIMIT ${SEARCH_NAME_MATCHES})
                    UNION SELECT id FROM accounts WHERE $2::text IS NOT NULL AND lower(handle) = $2 AND coalesce(profile_status,'visible')<>'hidden'
                    UNION (SELECT id FROM accounts WHERE $3::text IS NOT NULL AND lower(handle) LIKE $3 AND coalesce(profile_status,'visible')<>'hidden' ORDER BY lower(handle) LIMIT ${SEARCH_NAME_MATCHES})) AS accounts`,
      [tsQuery, exactHandle, handle ? handle.replace(/[\\%_]/g, '\\$&') + '%' : null],
    )).rows[0] : { collections: [], places: [], accounts: [] }) };
    // A word that, as typed, is a whole word of a place's name means that place ("osu" is not Osun
    // State); only otherwise its start.
    const named = queries.length ? (await this.db.query<{ query: string; collections: string[]; places: string[]; exact_places: string[]; accounts: string[] }>(
      `SELECT w.q AS query,
              ARRAY(SELECT id FROM collections WHERE to_tsvector('simple'::regconfig, name) @@ to_tsquery('simple', w.q) LIMIT ${SEARCH_NAME_MATCHES}) AS collections,
              ARRAY(SELECT id FROM places WHERE to_tsvector('simple'::regconfig, name || ' ' || coalesce(parent_name, '')) @@ to_tsquery('simple', w.q) LIMIT ${SEARCH_NAME_MATCHES}) AS places,
              ARRAY(SELECT id FROM places WHERE to_tsvector('simple'::regconfig, name || ' ' || coalesce(parent_name, '')) @@ to_tsquery('simple', w.exact) LIMIT ${SEARCH_NAME_MATCHES}) AS exact_places,
              ARRAY(SELECT id FROM accounts WHERE to_tsvector('simple'::regconfig, display_name) @@ to_tsquery('simple', w.q) LIMIT ${SEARCH_NAME_MATCHES}) AS accounts
       FROM unnest($1::text[], $2::text[]) WITH ORDINALITY AS w(q, exact, n) ORDER BY w.n`, [queries, words.map(exactQuery)],
    )).rows.map(({ exact_places: exact, ...row }, index): WordMatch => ({ ...row, places: exact.length ? exact : row.places, placeAsTyped: exact.length > 0, styles: wordStyles(words[index]) })) : [];
    // M-171: a city, region or country typed by its name also means the places in it.
    // A second try keeps the place the first one read, also when small words of its name were left out.
    const home = !named.length ? null : again ? again.home : await this.homeCountry(viewerAccountId, context);
    const meant = !named.length ? null : again?.meant(words.map((word) => word.typed)) ?? await this.searchPlacesNamed.named(q, words, home);
    const across = (ids: string[], area: SearchArea, only = false) => named.map((word, index) => (area.words.includes(index) ? { ...word, places: only ? ids : [...new Set([...word.places, ...ids])] } : word));
    if (meant?.inside.length) named.splice(0, named.length, ...across(meant.inside, meant));
    if (named.length === 1) names.places = named[0].places;
    // "Hairdresser" and "salon" name everyone who offers a service, whatever they call themselves (M-173).
    if (words.some((word) => isTradeWord(word.typed))) {
      const makers = (await this.db.query<{ account_id: string }>(
        `SELECT DISTINCT o.account_id FROM content_offerings o WHERE o.kind='service' AND o.status='active' AND o.flagged_at IS NULL LIMIT ${SEARCH_NAME_MATCHES}`)).rows.map((row) => row.account_id);
      for (const [index, word] of words.entries()) if (isTradeWord(word.typed)) named[index].accounts = [...new Set([...named[index].accounts, ...makers])];
      if (named.length === 1) names.accounts = named[0].accounts;
    }
    const nameIds = [tsQuery, names.collections, names.places, names.accounts, names.area_places];
    /** Text conditions; n is the number of the first of the five nameIds parameters. */
    const textMatch = (n: number) => `($1::text IS NULL OR ($${n}::text IS NOT NULL AND p.search_words @@ to_tsquery('simple', $${n}))
           OR p.collection_id = ANY($${n + 1}::uuid[]) OR p.place_id = ANY($${n + 2}::uuid[]) OR p.account_id = ANY($${n + 3}::uuid[])
           OR (jsonb_array_length($${n + 5}::jsonb) > 0 AND NOT EXISTS (
             SELECT 1 FROM jsonb_to_recordset($${n + 5}::jsonb) AS w(query text, collections uuid[], places uuid[], accounts uuid[], styles text[])
             WHERE NOT (p.search_words @@ to_tsquery('simple', w.query) OR p.collection_id = ANY(w.collections)
               OR p.place_id = ANY(w.places) OR p.account_id = ANY(w.accounts) OR coalesce(p.style_category = ANY(w.styles), false)))))`;
    const areaMatch = (n: number) => `($2::text IS NULL OR p.place_id = ANY($${n + 4}::uuid[]))`;
    const blockMatch = `($3::uuid IS NULL OR NOT EXISTS (
           SELECT 1 FROM account_blocks b
           WHERE (b.blocker_account_id=p.account_id AND b.blocked_account_id=$3)
              OR (b.blocker_account_id=$3 AND b.blocked_account_id=p.account_id)))`;
    const match: SearchMatch = {
      text: pattern === null ? undefined : tsQuery, collections: names.collections, places: names.places, accounts: names.accounts,
      areaPlaces: area ? names.area_places : null, viewerAccountId: viewerAccountId ?? null, domain, style: style || null, words: named, terms,
    };
    // The newest matches also name the places below (M-116), so without a place filter one read serves both.
    const both = !cursor && !area;
    const newestMatches = await this.searchPostIds(match, cursor, both ? Math.max(limit + 1, SEARCH_PLACE_POSTS) : limit + 1, limit + 1);
    let ids = newestMatches.slice(0, limit + 1);
    // Services sit under hair and under every domain; a style filter is about posts only.
    // A place, a price or a home visit alone also asks for services (M-173).
    const wantsServices = !handle && (named.length > 0 || (!q && (area !== '' || hasTerms(terms)))) && !cursor && !style && (domain === 'hair' || domain === 'all');
    let serviceIds = wantsServices ? await this.searchServiceIds(named, match.areaPlaces, viewerAccountId, terms) : [];
    // Nothing in the place that was named: look around it, a step further each time, and say so (M-168, M-171).
    let nearby: { place: string; withinKm?: number } | undefined;
    let nothingNear: { place: string; withinKm?: number } | undefined;
    if (!ids.length && !serviceIds.length && named.length > 1) {
      const around = await this.areaMeant(named, meant, home);
      // A search for the place alone has nothing to look for around it.
      if (around && around.words.length < named.length) {
        const look = async (places: string[]) => {
          // Only the word-by-word match: the whole search has just found nothing.
          const wider: SearchMatch = { ...match, text: null, collections: [], places: [], accounts: [], words: across(places, around, true) };
          const [posts, services] = await Promise.all([
            this.searchPostIds(wider, cursor, limit + 1), wantsServices ? this.searchServiceIds(wider.words, match.areaPlaces, viewerAccountId, terms) : [],
          ]);
          return posts.length || services.length ? { posts, services } : null;
        };
        // The widest step first: when it finds nothing, the others cannot.
        const widest = around.around.at(-1);
        const everything = widest ? await look(widest.ids) : null;
        for (const step of everything ? around.around : []) {
          const found = step === widest ? everything : await look(step.ids);
          if (!found) continue;
          ids = found.posts; serviceIds = found.services;
          nearby = { place: around.label, ...(step.withinKm ? { withinKm: step.withinKm } : {}) };
          break;
        }
        // Said only of a name typed in full: half a word may not have meant a place at all.
        if (!nearby && !cursor && around.sure) nothingNear = { place: around.label, ...(around.lookedKm ? { withinKm: around.lookedKm } : {}) };
      }
    }
    const found = { ids: ids.slice(0, limit), serviceIds };
    const check = Boolean(again?.check);
    if (check) { ids = []; serviceIds = []; }
    const posts = ids.length ? await this.db.query<PostRow>(
      `${POST_SELECT} WHERE p.id = ANY($1::uuid[]) ORDER BY p.published_at DESC NULLS LAST, p.id DESC`, [ids],
    ) : { rows: [] as PostRow[] };
    const selected = posts.rows.slice(0, limit);
    const last = selected.at(-1);
    // Every search is counted here for the measured audience, also one that finds nothing. Paid posts are
    // not matched against a price or a home visit, so a search that asks for one shows none.
    const sponsored = cursor || secondTry ? [] : await this.sponsoredSlots({
      q, area, domain, filtered: Boolean(q || area || style || domain !== 'hair'), viewerAccountId, context,
      match: async (ids) => {
        if (!ids.length || hasTerms(terms)) return [];
        const found = await this.db.query<{ id: string }>(
          `SELECT p.id FROM posts p JOIN accounts a ON a.id=p.account_id
           JOIN collections c ON c.id=p.collection_id JOIN places l ON l.id=p.place_id
           WHERE p.id = ANY($4::uuid[]) AND p.status='published' AND p.visibility='public' AND p.flagged_at IS NULL AND a.profile_status='visible'
             AND ${textMatch(6)}
             AND ${areaMatch(6)}
             AND ${blockMatch}
             AND ($5::text = 'all' OR p.domain_id = $5)
             AND ($12::text IS NULL OR p.style_category = $12)`,
          [pattern, area || null, viewerAccountId ?? null, ids, domain, ...nameIds, JSON.stringify(named.map(({ query, collections, places, accounts, styles }) => ({ query, collections, places, accounts, styles }))), style || null],
        );
        return found.rows.map((row) => row.id);
      },
    });
    // A sponsored post is not repeated among the organic results of the same page.
    const sponsoredIds = new Set(sponsored.map((slot) => slot.post.id));
    const projected = (await this.projectPosts(this.db, selected, undefined, viewerAccountId, null, true)).filter((post) => !sponsoredIds.has(post.id));
    const services = await this.searchServices(serviceIds, viewerAccountId);
    // A search for a kind of work in a place names nobody: show who does it there.
    const makers = handle || q.includes('_') || !named.length ? [] : [...new Set([...services.map((service) => service.owner.id), ...selected.map((row) => row.account_id)])];
    const people = !check && pattern && !cursor && names.accounts.length + makers.length ? await this.db.query<{ id: string; display_name: string; handle: string | null }>(
      `SELECT a.id, a.display_name, CASE WHEN coalesce(a.profile_status,'visible')<>'hidden' THEN a.handle END AS handle
       FROM accounts a
       WHERE a.id = ANY($1::uuid[])
         AND EXISTS (SELECT 1 FROM posts p WHERE p.account_id=a.id AND p.status='published' AND p.visibility='public' AND ($3::text = 'all' OR p.domain_id = $3))
         AND ($2::uuid IS NULL OR NOT EXISTS (
           SELECT 1 FROM account_blocks b
           WHERE (b.blocker_account_id=a.id AND b.blocked_account_id=$2)
              OR (b.blocker_account_id=$2 AND b.blocked_account_id=a.id)))
       ORDER BY coalesce(lower(a.handle) = $4 AND coalesce(a.profile_status,'visible')<>'hidden', false) DESC, (a.id = ANY($5::uuid[])) DESC, lower(a.display_name), a.id LIMIT 20`,
      [[...new Set([...names.accounts, ...makers])], viewerAccountId ?? null, domain, exactHandle, names.accounts],
    ) : { rows: [] as { id: string; display_name: string; handle: string | null }[] };
    // M-223: the words are somebody's name: "Benjamin", "Nasira Hair", a handle. Words for a look, a trade or a
    // place that is surely meant name nobody by themselves ("Ashale", "braids in osu"), also not as a handle without its @.
    const placeWords = new Set(meant?.sure ? meant.words : []);
    const nameWord = words.some((word, index) => !isLookWord(word) && !isTradeWord(word.typed) && !isWorkWord(word.typed) && !placeWords.has(index));
    const byName = new Set(names.accounts);
    const wholeName = (person: { display_name: string }) => words.length > 1 && placeKey(person.display_name) === placeKey(q);
    const called = people.rows.filter((person) => byName.has(person.id) && (handle !== null || nameWord || wholeName(person)));
    const peopleFirst = called.length > 0;
    // Who made what was found belongs below the work, not among the people of that name.
    if (peopleFirst) people.rows = called;
    // Places named among the newest matching posts (M-116: not every match, which read every post).
    const placePosts = check || cursor || (secondTry && !ids.length) ? [] : both ? newestMatches : await this.searchPostIds({ ...match, areaPlaces: null }, null, SEARCH_PLACE_POSTS, limit + 1);
    const places = !placePosts.length ? { rows: [] as { id: string; name: string; parent_name: string | null; country_code: string }[] } : await this.db.query<{ id: string; name: string; parent_name: string | null; country_code: string }>(
      `SELECT DISTINCT l.id, l.name, l.parent_name, l.country_code
       FROM posts p JOIN places l ON l.id=p.place_id
       WHERE p.id = ANY($1::uuid[])
       ORDER BY l.name, l.id LIMIT 80`,
      [placePosts],
    );
    const answer = {
      posts: projected,
      items: projected,
      // M-168: services whose words, seller or places match, and whether results are from around the place named.
      services,
      ...(nearby ? { nearby } : {}),
      ...(nothingNear ? { nothingNear } : {}),
      // M-173: the filters in force, also when they were read from the words.
      filters: { maxPrice: terms.maxPriceMinor === null ? null : terms.maxPriceMinor / 100, homeVisits: terms.homeVisits },
      sponsored,
      // M-132: paid results sit among the organic ones, never first; the page places them.
      sponsoredEvery: sponsored.length ? (await loadAdsSettings(this.db)).settings.listEvery : undefined,
      people: people.rows.map((person) => ({ id: person.id, displayName: person.display_name, ...(person.handle ? { handle: person.handle } : {}) })),
      peopleFirst,
      places: places.rows.map((place) => ({ id: place.id, name: place.name, parentName: place.parent_name, countryCode: place.country_code.trim() })),
      // Every style in the list filters; any other word finds nothing and says so.
      styleAvailable: !style || (STYLE_CATEGORIES as readonly string[]).includes(style),
      nextCursor: posts.rows.length > limit && last?.published_at ? encodeCursor(last.published_at, last.id) : null,
    };
    return { answer, ...found, areaPlaces: names.area_places, help: handle || !(named.length || read.said.price || read.said.home) ? null : { q, typed: words.map((word) => word.typed), named, said: read.said, terms, chosen, meant, home } };
  }

  /**
   * Ids of the newest public posts that match a search, newest first (M-116, M-198). Most searches
   * find a page among the newest posts, so those are looked through first; anything newer than the
   * last of them has been seen, so a full page from there is exact. A search that needs more is
   * rare enough to read every match through the indexes. Only a filter that
   * leaves fewer posts than that window (a subject with few posts) reads them all.
   * enough: how many are needed; with a larger take, more come along when they are at hand.
   */
  private async searchPostIds(match: SearchMatch, cursor: { createdAt: string; id: string } | null, take: number, enough = take): Promise<string[]> {
    if (match.style && !(STYLE_CATEGORIES as readonly string[]).includes(match.style)) return [];
    const values: unknown[] = [match.areaPlaces, match.domain, cursor?.createdAt ?? null, cursor?.id ?? null, match.viewerAccountId, match.style];
    const seen = `p.status='published' AND p.visibility='public'
         AND ($1::uuid[] IS NULL OR p.place_id = ANY($1::uuid[]))
         AND ($2::text = 'all' OR p.domain_id = $2)
         AND ($3::timestamptz IS NULL OR (p.published_at, p.id) < ($3::timestamptz, $4::uuid))
         AND ($5::uuid IS NULL OR NOT EXISTS (
           SELECT 1 FROM account_blocks b
           WHERE (b.blocker_account_id=p.account_id AND b.blocked_account_id=$5)
              OR (b.blocker_account_id=$5 AND b.blocked_account_id=p.account_id)))
         AND ($6::text IS NULL OR p.style_category = $6)`;
    const newest = 'ORDER BY p.published_at DESC NULLS LAST, p.id DESC';
    const offers = 'FROM post_attachments pa JOIN content_offerings o ON o.id=pa.offering_id JOIN accounts oa ON oa.id=o.account_id';
    const priced = `pa.kind='own' AND pa.status='active' AND o.kind='service' AND o.status='active' AND o.flagged_at IS NULL${withinTerms(match.terms)}`;
    const shown = 'matlao_service_shown(oa.plan,o.id,o.account_id)';
    const terms = hasTerms(match.terms);
    const words = match.text === undefined ? 'true' : this.wordConditions(match, values);
    if (!words) return [];
    if (words === 'true' && !terms) {
      return (await this.db.query<{ id: string }>(`SELECT p.id FROM posts p WHERE ${seen} ${newest} LIMIT ${take}`, values)).rows.map((row) => row.id);
    }
    const near = await this.db.query<{ id: string | null; looked: number }>(
      `WITH newest AS MATERIALIZED (
         SELECT p.id, p.published_at, p.search_words, p.collection_id, p.place_id, p.account_id, p.style_category
         FROM posts p WHERE ${seen} ${newest} LIMIT ${SEARCH_WINDOW}),
       found AS (
         SELECT p.id, p.published_at FROM newest p
         WHERE ${words}${terms ? ` AND EXISTS (SELECT 1 ${offers} WHERE pa.post_id=p.id AND ${priced} AND ${shown} OFFSET 0)` : ''} ${newest} LIMIT ${take})
       SELECT p.id, looked.n AS looked FROM (SELECT count(*)::int AS n FROM newest) looked LEFT JOIN found p ON true ${newest}`, values);
    const ids = near.rows.flatMap((row) => (row.id ? [row.id] : []));
    if (ids.length >= enough || near.rows[0].looked < SEARCH_WINDOW) return ids;
    // With a price or a visit the services that meet it lead to their posts. Whether a service is
    // shown is costly to tell, so it is asked last, newest post first, and only until the page is full.
    if (terms) {
      return (await this.db.query<{ id: string }>(
        `WITH priced AS MATERIALIZED (SELECT pa.post_id, oa.plan, o.id, o.account_id ${offers} WHERE ${priced}),
         matched AS MATERIALIZED (
           SELECT p.id AS post_id, o.plan, o.id, o.account_id, row_number() OVER (${newest}) AS place
           FROM priced o JOIN posts p ON p.id=o.post_id WHERE ${seen} AND ${words})
         SELECT o.post_id AS id FROM (SELECT * FROM matched ORDER BY place OFFSET 0) o
         WHERE matlao_service_shown(o.plan,o.id,o.account_id) ORDER BY o.place LIMIT ${take}`, values)).rows.map((row) => row.id);
    }
    // Walking on for a rare match could read the whole table, so the indexes are required here. The
    // memory keeps their answer exact, so no post is opened only to be checked again.
    return this.db.transaction(async (client) => {
      await client.query("SELECT set_config('enable_seqscan','off',true), set_config('enable_indexscan','off',true), set_config('work_mem','32MB',true), set_config('jit','off',true)");
      return (await client.query<{ id: string }>(
        `SELECT p.id FROM posts p WHERE ${seen} AND ${words} ${newest} LIMIT ${take}`, values)).rows.map((row) => row.id);
    });
  }

  /**
   * What makes a post match (M-116, M-168): the whole search in its text or in the name of its
   * collection, place or author; or every word, each in its own way. Adds the values it uses to
   * the query's; null when nothing can match.
   */
  private wordConditions(match: SearchMatch, values: unknown[]): string | null {
    const bind = (value: unknown) => { values.push(value); return `$${values.length}`; };
    const ways = (by: { query?: string | null; collections: string[]; places: string[]; accounts: string[]; styles?: string[] }) => [
      ...(by.query ? [`p.search_words @@ to_tsquery('simple', ${bind(by.query)})`] : []),
      ...(by.collections.length ? [`p.collection_id = ANY(${bind(by.collections)}::uuid[])`] : []),
      ...(by.places.length ? [`p.place_id = ANY(${bind(by.places)}::uuid[])`] : []),
      ...(by.accounts.length ? [`p.account_id = ANY(${bind(by.accounts)}::uuid[])`] : []),
      ...(by.styles?.length ? [`p.style_category = ANY(${bind(by.styles)}::text[])`] : []),
    ].join(' OR ');
    const whole = ways({ query: match.text, collections: match.collections, places: match.places, accounts: match.accounts });
    // One word alone is the whole search already, except for the styles it names.
    const each = match.words.length > 1 ? match.words.map((word) => `(${ways(word)})`).join(' AND ')
      : match.words[0]?.styles.length ? ways({ collections: [], places: [], accounts: [], styles: match.words[0].styles }) : '';
    const any = [whole, each && `(${each})`].filter(Boolean).join(' OR ');
    return any ? `(${any})` : null;
  }

  /**
   * Active services where every word matches the service's words, its seller or a place it is
   * offered in (M-168). Only services anyone may see, from sellers with a public profile.
   */
  private async searchServiceIds(words: WordMatch[], areaPlaces: string[] | null, viewerAccountId: string | undefined, terms: OfferTerms): Promise<string[]> {
    const values: unknown[] = [viewerAccountId ?? null, areaPlaces];
    const bind = (value: unknown) => { values.push(value); return `$${values.length}`; };
    const matched = words.map((word) => {
      const places = bind(word.places);
      return `(SELECT o.id FROM content_offerings o WHERE o.kind='service' AND o.status='active' AND ${SERVICE_SEARCH_DOCUMENT} @@ to_tsquery('simple', ${bind(word.query)})
         UNION SELECT o.id FROM content_offerings o WHERE o.kind='service' AND o.status='active' AND o.account_id = ANY(${bind(word.accounts)}::uuid[])
         UNION SELECT o.id FROM content_offerings o WHERE o.kind='service' AND o.status='active' AND o.place_id = ANY(${places}::uuid[])
         UNION SELECT oa.offering_id FROM offering_areas oa WHERE oa.place_id = ANY(${places}::uuid[]))`;
    }).join(' INTERSECT ');
    const rows = await this.db.query<{ id: string }>(
      // Newest first inside, so the checks below run only until the list is full (M-198).
      `SELECT o.id FROM (SELECT o.id, o.account_id, o.place_id, o.created_at FROM content_offerings o
         WHERE ${matched ? `o.id IN (${matched}) AND ` : ''}o.kind='service' AND o.status='active' AND o.flagged_at IS NULL${withinTerms(terms)}
         ORDER BY o.created_at DESC, o.id DESC OFFSET 0) o JOIN LATERAL (SELECT * FROM accounts WHERE id=o.account_id OFFSET 0) a ON true
       WHERE a.deactivated_at IS NULL AND coalesce(a.profile_status,'visible')<>'hidden'
         AND matlao_service_shown(a.plan,o.id,o.account_id)
         AND EXISTS (SELECT 1 FROM posts p WHERE p.account_id=o.account_id AND p.status='published' AND p.visibility='public')
         AND ($2::uuid[] IS NULL OR o.place_id = ANY($2::uuid[]) OR EXISTS (SELECT 1 FROM offering_areas oa WHERE oa.offering_id=o.id AND oa.place_id = ANY($2::uuid[])))
         AND ($1::uuid IS NULL OR NOT EXISTS (
           SELECT 1 FROM account_blocks b
           WHERE (b.blocker_account_id=o.account_id AND b.blocked_account_id=$1)
              OR (b.blocker_account_id=$1 AND b.blocked_account_id=o.account_id)))
       ORDER BY o.created_at DESC, o.id DESC LIMIT ${SEARCH_SERVICES}`, values);
    return rows.rows.map((row) => row.id);
  }

  private spelling: { at: number; lists: Promise<string[][]> } | null = null;

  /** Words worth suggesting: hair words, places in use, then the names of services, collections and people with public posts. */
  private spellingLists(): Promise<string[][]> {
    if (this.spelling && Date.now() - this.spelling.at < SPELLING_MS) return this.spelling.lists;
    // Searches that arrive together share one read.
    const lists = this.readSpellingLists();
    this.spelling = { at: Date.now(), lists };
    lists.catch(() => { if (this.spelling?.lists === lists) this.spelling = null; });
    return lists;
  }

  private async readSpellingLists(): Promise<string[][]> {
    const wordsOf = async (names: string) => (await this.db.query<{ word: string }>(
      `SELECT DISTINCT w.word FROM (${names}) AS n(name), regexp_split_to_table(lower(n.name), '[^[:alnum:]]+') AS w(word) WHERE length(w.word) > 2 LIMIT ${SPELLING_WORDS}`)).rows.map((row) => row.word);
    const seen = "p.status='published' AND p.visibility='public'";
    return [[...HAIR_WORDS], ...await Promise.all([
      `SELECT l.name || ' ' || coalesce(l.parent_name, '') FROM places l WHERE l.status='approved' AND (l.source='matlao-catalogue'
         OR EXISTS (SELECT 1 FROM posts p WHERE p.place_id=l.id AND ${seen})
         OR EXISTS (SELECT 1 FROM content_offerings o WHERE o.place_id=l.id AND o.kind='service' AND o.status='active'))`,
      "SELECT o.name FROM content_offerings o WHERE o.kind='service' AND o.status='active' AND o.flagged_at IS NULL",
      `SELECT c.name FROM collections c WHERE EXISTS (SELECT 1 FROM posts p WHERE p.collection_id=c.id AND ${seen})`,
      `SELECT a.display_name FROM accounts a WHERE coalesce(a.profile_status,'visible')<>'hidden' AND EXISTS (SELECT 1 FROM posts p WHERE p.account_id=a.id AND ${seen})`,
    ].map(wordsOf))];
  }

  /** What else to try for a search that found nothing (M-173). A word that names a place by itself is left as typed. */
  private async otherSearches(q: string, typed: string[], named: WordMatch[], said: ReadSearch['said'], kept: Set<string>) {
    const services = named.length ? new Set((await this.db.query<{ query: string }>(
      `SELECT w.q AS query FROM unnest($1::text[]) AS w(q) WHERE EXISTS (SELECT 1 FROM content_offerings o
         WHERE o.kind='service' AND o.status='active' AND ${SERVICE_SEARCH_DOCUMENT} @@ to_tsquery('simple', w.q))`, [named.map((word) => word.query)])).rows.map((row) => row.query)) : new Set<string>();
    const unmatched = new Set<string>();
    const places = new Set(kept);
    for (const [index, word] of named.entries()) {
      if (kept.has(typed[index]) || word.styles.length || services.has(word.query)) continue;
      // The list holds a hamlet for almost any word: one is read as a misspelt hair word when it is close to one ("barbar"), and "school" stays a word.
      if (word.placeAsTyped) {
        if (HAIR_WORDS.has(typed[index])) continue;
        if (!closestWord(typed[index], [HAIR_WORDS]) || !closestWord(typed[index], await this.spellingLists())) { places.add(typed[index]); continue; }
      }
      // Someone's or a collection's name is known, unless it only looks like a misspelt hair word ("barbar", Barbara).
      if ((word.accounts.length || word.collections.length) && !closestWord(typed[index], [HAIR_WORDS])) continue;
      if (!await this.wordInPosts(word.query)) unmatched.add(typed[index]);
    }
    return otherSearches(q, unmatched, unmatched.size ? await this.spellingLists() : [], said, places);
  }

  /**
   * Services to recommend in a post, for the box where a member looks for one (M-220): every word is in
   * the service's name or its owner's name or handle. The same people and services as in search.
   */
  async servicesToRecommend(account: ActingAccount, value: unknown) {
    const typed = textInput(value ?? '', 'Search', 80, false).toLowerCase();
    const words = typed.replace(/^@/u, '').split(/\s+/u).filter(Boolean).slice(0, 6);
    if (typed.length < 2) return { items: [] };
    const rows = await this.db.query<{ id: string }>(
      `SELECT o.id FROM content_offerings o JOIN accounts a ON a.id=o.account_id
       WHERE o.kind='service' AND o.status='active' AND o.flagged_at IS NULL AND o.account_id<>$1 AND a.recommendations_open
         AND NOT EXISTS (SELECT 1 FROM unnest($2::text[]) AS w(word) WHERE strpos(lower(o.name || ' ' || a.display_name || ' ' || coalesce(a.handle,'')), w.word)=0)
         AND a.deactivated_at IS NULL AND coalesce(a.profile_status,'visible')<>'hidden' AND matlao_service_shown(a.plan,o.id,o.account_id)
         AND NOT EXISTS (SELECT 1 FROM account_blocks b WHERE (b.blocker_account_id=$1 AND b.blocked_account_id=o.account_id) OR (b.blocker_account_id=o.account_id AND b.blocked_account_id=$1))
       ORDER BY (strpos(lower(a.display_name),$3)=1 OR strpos(lower(o.name),$3)=1) DESC,o.created_at DESC,o.id DESC LIMIT 10`, [account.accountId, words, typed]);
    const found = await this.searchServices(rows.rows.map((row) => row.id), account.accountId);
    return { items: rows.rows.flatMap((row) => found.find((service) => service.id === row.id) ?? []) };
  }

  private async searchServices(ids: string[], viewerAccountId?: string) {
    if (!ids.length) return [];
    const rows = await this.db.query<OfferingRow>(`${OFFER_SELECT} WHERE o.id = ANY($1::uuid[]) ORDER BY o.created_at DESC, o.id DESC`, [ids]);
    return this.projectOfferings(this.db, rows.rows, viewerAccountId);
  }

  /** Where the visitor is, to tell places with one name apart: their account's country, or the network's. */
  private async homeCountry(viewerAccountId?: string, context?: SearchContext): Promise<string | null> {
    const own = viewerAccountId ? (await this.db.query<{ country: string | null }>('SELECT country FROM accounts WHERE id=$1', [viewerAccountId])).rows[0]?.country : null;
    return own ?? context?.edgeCountry ?? null;
  }

  /** The place to look around: the one named in full, or, when more words fit it, one typed only in part. */
  private async areaMeant(words: WordMatch[], full: SearchArea | null, home: string | null): Promise<SearchArea | null> {
    // The place meant is the one most words name ("east legon h"), then the shortest name ("osu").
    const named = new Map<string, number>();
    // A style is not half a place name: "knotless braids" does not mean Braidu.
    const partly = words.filter((word) => word.placeAsTyped || !word.styles.length);
    for (const word of partly) for (const id of word.places) named.set(id, (named.get(id) ?? 0) + 1);
    const most = named.size ? Math.max(...named.values()) : 0;
    if (full && full.words.length >= most) return full;
    if (!named.size) return null;
    const tied = [...named].filter(([, count]) => count === most).map(([id]) => id);
    // Of places named by equally many words, one named by a whole word comes before one that only
    // starts like a word: in "braids spintex" the place is Spintex, not Braidu.
    const typed = new Set(words.filter((word) => word.placeAsTyped).flatMap((word) => word.places));
    const whole = tied.filter((id) => typed.has(id));
    const rows = await this.db.query<{ id: string }>(
      `SELECT l.id FROM places l
       WHERE l.id = ANY($1::uuid[]) AND l.status='approved' AND to_tsvector('simple'::regconfig, l.name) @@ to_tsquery('simple', $2)
       ORDER BY length(l.name), (l.country_code = $3) DESC, l.population DESC NULLS LAST, l.id LIMIT 1`,
      [whole.length ? whole : tied, partly.filter((word) => word.places.length).map((word) => word.query).join(' | '), home ?? 'GH']);
    const place = rows.rows[0];
    return place ? this.searchPlacesNamed.of(place.id, words.flatMap((word, index) => (word.places.includes(place.id) ? [index] : [])), home) : null;
  }

  /**
   * Whether any public post uses these words. The planner cannot tell how rare the start of a word
   * is, and walking the posts for a rare one reads the whole table, so the word index is required here.
   */
  private async wordInPosts(tsQuery: string): Promise<boolean> {
    return this.db.transaction(async (client) => {
      await client.query("SELECT set_config('enable_seqscan','off',true), set_config('enable_indexscan','off',true)");
      return (await client.query(`SELECT 1 FROM posts p WHERE p.status='published' AND p.visibility='public' AND p.search_words @@ to_tsquery('simple', $1) LIMIT 1`, [tsQuery])).rows.length > 0;
    });
  }

  /**
   * Sponsored cards for the Feed's right-hand column on wide screens (owner, 14 Dec, M-107):
   * running campaigns that target the viewer's country or area, under the same labels,
   * signed viewability tokens and charges as Explore slots. Never fails the feed.
   */
  async feedSponsored(viewerAccountId?: string, context?: SearchContext, query: Record<string, unknown> = {}) {
    const area = typeof query.area === 'string' ? query.area.trim().slice(0, 120) : '';
    // M-132: native ads between Feed posts too. One read fills the column (wide screens) and
    // the cards between posts; the page splits them. Old callers without ?inline get the column only.
    const { settings: ads } = await loadAdsSettings(this.db);
    const inline = query.inline === '1' && ads.feedInlineEvery > 0 ? ads.feedInlineSlots : 0;
    const railSlots = await this.db.query<{ n: number | null }>("SELECT (value->>'feedRailSlots')::int AS n FROM commercial_settings WHERE key='promotion'").then((r) => r.rows[0]?.n ?? 2).catch(() => 2);
    const sponsored = await this.sponsoredSlots({ q: '', area, domain: 'all', filtered: false, placement: 'feed', slots: railSlots + inline, viewerAccountId, context, match: async (ids) => ids });
    return { sponsored, railSlots, inlineEvery: inline ? ads.feedInlineEvery : 0 };
  }

  /** Up to three labelled sponsored posts that match the search, from paid promotion (M-058). */
  private async sponsoredSlots(request: SponsoredRequest) {
    if (!this.sponsor) return [];
    try {
      const refs = await this.sponsor(request);
      if (!refs.length) return [];
      const rows = await this.db.query<PostRow>(`${POST_SELECT} WHERE p.id = ANY($1::uuid[]) AND p.status='published' AND p.visibility='public'`, [refs.map((ref) => ref.postId)]);
      const projected = await this.projectPosts(this.db, rows.rows, undefined, request.viewerAccountId, null, true);
      return refs.flatMap((ref) => {
        const post = projected.find((item) => item.id === ref.postId);
        return post ? [{ campaignId: ref.campaignId, token: ref.token, promotedBy: ref.promotedBy, viewability: ref.viewability, post }] : [];
      });
    } catch {
      return [];
    }
  }

  async listPeople(query: Record<string, unknown>, viewerAccountId?: string, options: { covers?: boolean; sponsored?: boolean; context?: SearchContext } = {}) {
    const q = textInput(query.q, 'Search', 120, false).trim();
    const escaped = q.replace(/[\\%_]/g, '\\$&');
    const offset = parseOffsetCursor(query.cursor);
    // One People page (owner, 21 Dec 2026, EA-017): filters by kind of account, style and area.
    const kind = query.kind === 'business' ? 'organization' : query.kind === 'personal' ? 'personal' : null;
    if (query.kind !== undefined && query.kind !== '' && !kind) throw new ContentValidationError('Choose business or personal.');
    const style = typeof query.style === 'string' && query.style ? query.style : null;
    if (style && !(STYLE_CATEGORIES as readonly string[]).includes(style)) throw new ContentValidationError('Choose a style category from the list.');
    const area = textInput(query.area, 'Location', 160, false).trim();
    const areaPlaces = area ? (await this.areaNamed(area)).ids : null;
    const filtered = Boolean(q || kind || style || area);
    const pick = { name: q ? `%${escaped}%` : null, kind, style, areaPlaces };
    const found = await this.peopleByNewestPost(pick, viewerAccountId, offset);
    const run = (ids: string[]) => this.peopleDetails(ids, viewerAccountId);
    const rows = await run(found);
    const more = rows.rows.length > 40 && offset + 40 <= MAX_LIST_OFFSET;
    const page = rows.rows.slice(0, 40);
    // M-132: native ads in people lists, on the first page of an unfiltered list only: a
    // creator promoting their own post is shown as their ordinary card, labelled Sponsored.
    const refs = options.sponsored && !filtered && offset === 0 && this.sponsor ? await this.sponsor({ q: '', area: '', domain: 'all', filtered: false, placement: 'people',
      viewerAccountId, context: options.context, match: async (ids) => ids }).catch(() => [] as SponsoredRef[]) : [];
    const creatorIds = Array.from(new Set(refs.map((ref) => ref.creatorId).filter((id): id is string => Boolean(id))));
    const paidRows = creatorIds.length ? (await run(await this.peopleByNewestPost({ only: creatorIds }, viewerAccountId, 0))).rows : [];
    const covers = options.covers ? await this.latestCovers('account_id', [...page, ...paidRows].map((row) => row.id), 3) : new Map<string, CoverImage[]>();
    const person = (row: typeof page[number]) => ({ id: row.id, displayName: row.display_name, publishedCount: Number(row.published_count), kind: row.kind, curated: row.managed, followedByViewer: row.followed, collections: row.collections ?? [],
        followerCount: Number(row.follower_count),
        ...(row.portrait_asset_id && row.profile_status !== 'hidden' ? { portraitUrl: `/api/media/${row.portrait_asset_id}/content?size=small` } : {}),
        ...(options.covers ? { covers: covers.get(row.id) ?? [] } : {}) });
    const sponsored = refs.flatMap((ref) => {
      const row = paidRows.find((item) => item.id === ref.creatorId);
      return row ? [{ campaignId: ref.campaignId, token: ref.token, viewability: ref.viewability, postId: ref.postId, person: person(row) }] : [];
    });
    if (options.sponsored) return { items: page.map(person), nextCursor: more ? encodeOffsetCursor(offset + 40) : null, sponsored,
      sponsoredEvery: sponsored.length ? (await loadAdsSettings(this.db)).settings.listEvery : undefined };
    return { items: page.map((row) => ({ id: row.id, displayName: row.display_name, publishedCount: Number(row.published_count), kind: row.kind, curated: row.managed, followedByViewer: row.followed, collections: row.collections ?? [],
        followerCount: Number(row.follower_count),
        ...(row.portrait_asset_id && row.profile_status !== 'hidden' ? { portraitUrl: `/api/media/${row.portrait_asset_id}/content?size=small` } : {}),
        ...(options.covers ? { covers: covers.get(row.id) ?? [] } : {}) })),
      nextCursor: more ? encodeOffsetCursor(offset + 40) : null };
  }

  /**
   * One page of people with public posts, newest post first, and one more to tell whether there is
   * another page. The newest posts give the order (recentOwners); each person is then checked
   * against the filters until the page is full. Only when too few pass is everybody grouped.
   */
  private async peopleByNewestPost(pick: { name?: string | null; kind?: string | null; style?: string | null; areaPlaces?: string[] | null; only?: string[] }, viewerAccountId: string | undefined, offset: number): Promise<string[]> {
    const passes = `($1::text IS NULL OR a.display_name ILIKE $1)
         AND ($4::text IS NULL OR a.kind = $4)
         AND (($5::text IS NULL AND $6::uuid[] IS NULL) OR EXISTS (
           SELECT 1 FROM posts fp WHERE fp.account_id=a.id AND fp.status='published' AND fp.visibility='public'
             AND ($5::text IS NULL OR fp.style_category = $5)
             AND ($6::uuid[] IS NULL OR fp.place_id = ANY($6::uuid[]))))
         AND ($2::uuid IS NULL OR NOT EXISTS (
           SELECT 1 FROM account_blocks b
           WHERE (b.blocker_account_id=a.id AND b.blocked_account_id=$2)
              OR (b.blocker_account_id=$2 AND b.blocked_account_id=a.id)))`;
    const values = [pick.name ?? null, viewerAccountId ?? null, offset, pick.kind ?? null, pick.style ?? null, pick.areaPlaces ?? null];
    const filtered = Boolean(pick.kind || pick.style || pick.areaPlaces);
    // A name is rare among the newest posts, and named people are few: they are grouped at once.
    const recent = pick.name || pick.only ? null : await this.recentOwners('account_id', offset + 41, filtered ? FILTERED_OWNER_WINDOW : undefined);
    if (recent) {
      const rows = await this.db.query<{ id: string }>(
        `SELECT o.id FROM (SELECT id, n FROM unnest($7::uuid[]) WITH ORDINALITY AS u(id, n) ORDER BY n OFFSET 0) o
         JOIN LATERAL (SELECT * FROM accounts WHERE id=o.id OFFSET 0) a ON true
         WHERE ${passes} ORDER BY o.n LIMIT 41 OFFSET $3`, [...values, recent.ids]);
      if (rows.rows.length >= 41 || recent.complete) return rows.rows.map((row) => row.id);
    }
    return (await this.db.query<{ id: string }>(
      `SELECT a.id FROM accounts a
       JOIN LATERAL (SELECT p.published_at FROM posts p WHERE p.account_id=a.id AND p.status='published' AND p.visibility='public'
         ORDER BY p.published_at DESC NULLS LAST LIMIT 1) newest ON true
       WHERE ($7::uuid[] IS NULL OR a.id = ANY($7::uuid[])) AND ${passes}
       ORDER BY newest.published_at DESC NULLS LAST, a.id LIMIT 41 OFFSET $3`, [...values, pick.only ?? null])).rows.map((row) => row.id);
  }

  /** What a list shows about these people, in the order given. */
  private peopleDetails(ids: string[], viewerAccountId?: string) {
    return this.db.query<{ id: string; display_name: string; published_count: string; kind: string; managed: boolean; followed: boolean; collections: string[] | null; portrait_asset_id: string | null; profile_status: string | null; follower_count: string }>(
      `SELECT a.id, a.display_name, a.kind, coalesce(a.managed, false) AS managed, ${portraitSql('$2::uuid')} AS portrait_asset_id, a.profile_status,
         (SELECT count(*) FROM posts p WHERE p.account_id=a.id AND p.status='published' AND p.visibility='public')::text AS published_count,
         (SELECT count(*) FROM account_follows ff WHERE ff.followee_account_id=a.id)::text AS follower_count,
         ($2::uuid IS NOT NULL AND EXISTS (SELECT 1 FROM account_follows f WHERE f.follower_account_id=$2 AND f.followee_account_id=a.id)) AS followed,
         (SELECT array_agg(n ORDER BY n) FROM (SELECT DISTINCT c.name AS n FROM collections c
            WHERE c.account_id=a.id AND c.visibility='public' AND c.deleted_at IS NULL
              AND EXISTS (SELECT 1 FROM posts cp WHERE cp.collection_id=c.id AND cp.account_id=a.id AND cp.status='published' AND cp.visibility='public')
            LIMIT 3) names) AS collections
       FROM unnest($1::uuid[]) WITH ORDINALITY AS o(id, n) JOIN accounts a ON a.id=o.id ORDER BY o.n`, [ids, viewerAccountId ?? null]);
  }

  /**
   * People and public collections are listed by their newest public post. Grouping every
   * public post to find that order took 0.4–2 s at a million posts (M-116). Walking the
   * newest public posts finds the same order: the first time an owner appears is its newest
   * post. Only owners whose newest post is strictly newer than the window's oldest are
   * certain; with too few of those this answers null and the caller groups everything.
   */
  private async recentOwners(column: 'account_id' | 'collection_id', needed: number, least = RECENT_OWNER_WINDOW_MIN): Promise<{ ids: string[]; complete: boolean } | null> {
    const window = Math.min(RECENT_OWNER_WINDOW_MAX, Math.max(least, needed * 40));
    const rows = await this.db.query<{ owner_id: string; newest: Date | string | null; edge: Date | string | null; seen: number }>(
      `WITH w AS (
         SELECT p.${column} AS owner_id, p.published_at FROM posts p
         WHERE p.status='published' AND p.visibility='public'
         ORDER BY p.published_at DESC NULLS LAST, p.id DESC LIMIT $1)
       SELECT owner_id, max(published_at) AS newest,
              (SELECT min(published_at) FROM w) AS edge, (SELECT count(*)::int FROM w) AS seen
       FROM w GROUP BY owner_id ORDER BY max(published_at) DESC NULLS LAST, owner_id`, [window]);
    const first = rows.rows[0];
    if (!first) return { ids: [], complete: true };
    // The window held every public post: the order is complete.
    if (Number(first.seen) < window) return { ids: rows.rows.map((row) => row.owner_id), complete: true };
    if (first.edge === null) return null;
    const edge = new Date(first.edge).getTime();
    const certain = rows.rows.filter((row) => row.newest !== null && new Date(row.newest).getTime() > edge).map((row) => row.owner_id);
    return certain.length >= needed ? { ids: certain, complete: false } : null;
  }

  /**
   * Runs a people or collections page on the owners recentOwners found. Blocks and hidden
   * collections can remove some of them; when that leaves the page short and more owners
   * exist, the page is grouped over everything instead, so a page is never cut short.
   */
  private async withRecentOwners<T>(recent: { ids: string[]; complete: boolean } | null, offset: number, run: (ids: string[] | null) => Promise<Rows<T>>): Promise<Rows<T>> {
    if (recent === null) return run(null);
    // The owners passed are the start of the full order, so a full page from them is exact.
    const ids = recent.ids.slice(0, offset + 41 + RECENT_OWNER_SPARE);
    const rows = await run(ids);
    if (rows.rows.length >= 41 || (recent.complete && ids.length === recent.ids.length)) return rows;
    return run(null);
  }

  /**
   * The first photo of each of the latest public posts, grouped by account or collection.
   * Only published public posts and media any visitor may see; small renditions when they exist.
   */
  private async latestCovers(column: 'account_id' | 'collection_id', ids: string[], per: number) {
    const byOwner = new Map<string, CoverImage[]>();
    if (!ids.length) return byOwner;
    const rows = await this.db.query<{ owner_id: string; post_id: string; asset_id: string; width: number | null; height: number | null; has_small: boolean; small_width: number | null; small_height: number | null }>(
      `SELECT o.id AS owner_id, c.* FROM unnest($1::uuid[]) AS o(id) CROSS JOIN LATERAL (
         SELECT p.id AS post_id, m.id AS asset_id, m.width, m.height, m.small_key IS NOT NULL AS has_small, m.small_width, m.small_height,
                row_number() OVER (ORDER BY p.published_at DESC NULLS LAST, p.id DESC) AS ordinal
         FROM posts p
         JOIN LATERAL (
           SELECT m.* FROM post_media pm JOIN media_assets m ON m.id=pm.asset_id AND m.kind='image' AND m.status='ready'
             AND ${assetSeenSql('NULL::uuid')}
           WHERE pm.post_id=p.id ORDER BY pm.position, m.id LIMIT 1
         ) m ON true
         WHERE p.${column}=o.id AND p.status='published' AND p.visibility='public'
         ORDER BY p.published_at DESC NULLS LAST, p.id DESC LIMIT $2
       ) c ORDER BY o.id, c.ordinal`, [ids, per],
    );
    for (const row of rows.rows) {
      const width = Number(row.width);
      const height = Number(row.height);
      const list = byOwner.get(row.owner_id) ?? [];
      list.push({
        url: `/api/media/${row.asset_id}/content?postId=${encodeURIComponent(row.post_id)}${row.has_small ? '&size=small' : ''}`,
        postId: row.post_id,
        ...(row.has_small && row.small_width && row.small_height ? { width: Number(row.small_width), height: Number(row.small_height) }
          : Number.isInteger(width) && width > 0 && Number.isInteger(height) && height > 0 ? { width, height } : {}),
      });
      byOwner.set(row.owner_id, list);
    }
    return byOwner;
  }

  private async followingAccounts(viewerAccountId?: string) {
    if (!viewerAccountId) return [] as { id: string; displayName: string }[];
    const rows = await this.db.query<{ id: string; display_name: string }>(
      `SELECT a.id, a.display_name
       FROM account_follows f JOIN accounts a ON a.id=f.followee_account_id
       WHERE f.follower_account_id=$1
         AND NOT EXISTS (
           SELECT 1 FROM account_blocks b
           WHERE (b.blocker_account_id=f.follower_account_id AND b.blocked_account_id=f.followee_account_id)
              OR (b.blocker_account_id=f.followee_account_id AND b.blocked_account_id=f.follower_account_id))
       ORDER BY lower(a.display_name), a.id`, [viewerAccountId],
    );
    return rows.rows.map((row) => ({ id: row.id, displayName: row.display_name }));
  }

  private async feedFacets(viewerAccountId?: string) {
    const ids = (await this.peopleByNewestPost({}, viewerAccountId, 0)).slice(0, 40);
    const [people, facets] = await Promise.all([
      this.db.query<{ id: string; display_name: string }>('SELECT a.id, a.display_name FROM unnest($1::uuid[]) WITH ORDINALITY AS o(id, n) JOIN accounts a ON a.id=o.id ORDER BY o.n', [ids]),
      this.publicFacets(),
    ]);
    return {
      people: people.rows.map((person) => ({ id: person.id, displayName: person.display_name })),
      ...facets,
    };
  }

  /** Places and tags are the same for everyone: computed at most once a minute (M-071). */
  private facetCache: { at: number; value: Promise<{ places: ReturnType<typeof placeDto>[]; tags: string[] }> } | null = null;
  private publicFacets() {
    if (this.facetCache && Date.now() - this.facetCache.at < 60_000) return this.facetCache.value;
    const value = (async () => {
      const places = await this.db.query<PlaceRow>(
        `SELECT l.id, l.name, l.parent_name, l.region_name, l.country_code
         FROM places l
         WHERE EXISTS (SELECT 1 FROM posts p WHERE p.place_id=l.id AND p.status='published' AND p.visibility='public')
         ORDER BY lower(l.name), l.id LIMIT 100`,
      );
      const captions = await this.db.query<{ caption: string }>(
        `SELECT caption FROM posts WHERE status='published' AND visibility='public' AND position('#' in caption) > 0
         ORDER BY published_at DESC NULLS LAST, id DESC LIMIT 400`,
      );
      return {
        places: places.rows.map(placeDto),
        tags: Array.from(new Set(captions.rows.flatMap((row) => captionTags(row.caption)))).sort().slice(0, 80),
      };
    })();
    this.facetCache = { at: Date.now(), value };
    value.catch(() => { if (this.facetCache?.value === value) this.facetCache = null; });
    return value;
  }

  private async relationshipCounts(accountId: string) {
    const counts = await this.db.query<{ followers: string; following: string }>(
      `SELECT
         (SELECT count(*)::text FROM account_follows f WHERE f.followee_account_id=$1 AND NOT EXISTS (
           SELECT 1 FROM account_blocks b WHERE (b.blocker_account_id=f.follower_account_id AND b.blocked_account_id=f.followee_account_id)
             OR (b.blocker_account_id=f.followee_account_id AND b.blocked_account_id=f.follower_account_id))) AS followers,
         (SELECT count(*)::text FROM account_follows f WHERE f.follower_account_id=$1 AND NOT EXISTS (
           SELECT 1 FROM account_blocks b WHERE (b.blocker_account_id=f.follower_account_id AND b.blocked_account_id=f.followee_account_id)
             OR (b.blocker_account_id=f.followee_account_id AND b.blocked_account_id=f.follower_account_id))) AS following`,
      [accountId],
    );
    return { followers: Number(counts.rows[0]?.followers ?? 0), following: Number(counts.rows[0]?.following ?? 0) };
  }

  async isBlocked(client: SqlClient, first: string, second: string) {
    const blocked = await client.query(
      `SELECT 1 FROM account_blocks WHERE (blocker_account_id=$1 AND blocked_account_id=$2)
       OR (blocker_account_id=$2 AND blocked_account_id=$1) LIMIT 1`, [first, second],
    );
    return blocked.rows.length > 0;
  }

  private enquiryDto(row: EnquiryRow) {
    return {
      id: row.id, offeringId: row.offering_id, postId: row.post_id, status: row.status,
      sender: { id: row.sender_account_id, displayName: row.sender_name },
      recipient: { id: row.recipient_account_id, displayName: row.recipient_name },
      offering: row.offering_snapshot, createdAt: dateString(row.created_at), updatedAt: dateString(row.updated_at),
      ...(row.unread ? { unread: true } : {}),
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
       AND (o.kind='product' OR matlao_service_shown(provider.plan,o.id,o.account_id))
       AND ((pa.kind='own' AND pa.provider_account_id=p.account_id)
         OR (pa.kind='recommended' AND ${authorChoiceSql('p.account_id', 'provider')})
         OR ${providerAddedSql('provider')})
       FOR SHARE OF p,pa,o`, [postId, offeringId],
    );
    const placement = found.rows[0];
    if (!placement) throw new ContentValidationError('This offering is not an active eligible attachment on the referenced post.');
    await this.assertUnblocked(client, senderId, placement.account_id);
    if (placement.kind === 'third_party_service' && OTHER_AREAS_ONLY.has(placement.provider_plan)) {
      await requireDifferentServiceAreas(client, offeringId, placement.place_id);
    }
  }

  async readDraft(account: ActingAccount) {
    const [row, start] = await Promise.all([
      this.db.query<DraftRow>(draftSelectSql, [account.accountId]),
      this.draftStart(account.accountId),
    ]);
    return { draft: row.rows[0] ? await this.presentDraft(this.db, account.accountId, row.rows[0]) : null, start };
  }

  /**
   * What a new draft starts with (M-174): the collection and place of this account's newest
   * post, when each can still be used. A collection that is not public is never filled in: a new
   * post is public whatever its collection's setting. Nothing is stored; only the owner reads it.
   */
  private async draftStart(accountId: string) {
    const found = await this.db.query<{ collection_id: string | null; place_id: string | null; name: string | null; parent_name: string | null; country_code: string | null; status: string | null }>(
      `SELECT c.id AS collection_id,l.id AS place_id,l.name,l.parent_name,l.country_code,l.status
       FROM (SELECT p.collection_id,p.place_id FROM posts p WHERE p.account_id=$1 AND p.status NOT IN ('failed','removed','deleted')
             ORDER BY p.created_at DESC,p.id DESC LIMIT 1) last
       LEFT JOIN collections c ON c.id=last.collection_id AND c.account_id=$1 AND c.deleted_at IS NULL AND c.visibility='public'
       LEFT JOIN places l ON l.id=last.place_id AND l.is_fine AND (l.status='approved' OR (l.status='pending'
         AND EXISTS (SELECT 1 FROM place_requests r WHERE r.provisional_place_id=l.id AND r.account_id=$1 AND r.status='pending')))`, [accountId],
    );
    const row = found.rows[0];
    return {
      collectionId: row?.collection_id ?? null,
      place: row?.place_id ? { id: row.place_id, name: row.name!, parentName: row.parent_name, countryCode: row.country_code!.trim(), ...(row.status === 'pending' ? { provisional: true } : {}) } : null,
    };
  }

  async saveDraft(account: ActingAccount, value: unknown) {
    const input = parseDraftInput(value, { managed: await this.isManaged(this.db, account.accountId) });
    return this.db.transaction(async (client) => {
      const locked = await client.query('SELECT id FROM accounts WHERE id=$1 FOR UPDATE', [account.accountId]);
      if (!locked.rows[0]) throw new NotFoundException('Account not found.');
      await enforceWriteLimit(client, account, 'draft');
      const ids = input.narrationId ? [...input.mediaIds, input.narrationId] : input.mediaIds;
      if (ids.length) await this.ownedAssets(client, account.accountId, ids);
      if (input.collectionId) {
        const collection = await client.query('SELECT id FROM collections WHERE id=$1 AND account_id=$2 AND deleted_at IS NULL', [input.collectionId, account.accountId]);
        if (!collection.rows[0]) throw new ContentValidationError('Choose a collection owned by your current account.');
      }
      const placeId = input.placeId && await this.placeNow(input.placeId, client);
      if (placeId) await this.requireUsablePostPlace(client, account.accountId, placeId);
      const current = await client.query<DraftRow>(draftSelectSql + ' FOR UPDATE', [account.accountId]);
      if (!current.rows[0]) {
        if (input.expectedGeneration !== null || input.expectedVersion !== 0) throw new DraftConflictError(null);
        const inserted = await client.query<DraftRow>(
          `INSERT INTO post_drafts(account_id,generation,version,caption,private_context,media_ids,narration_asset_id,narration_visibility,collection_id,place_id,details)
           VALUES($1,$2,1,$3,$4,$5::uuid[],$6,$7,$8,$9,$10::jsonb)
           RETURNING generation,version,caption,private_context,media_ids,narration_asset_id,narration_visibility,collection_id,place_id,details,updated_at`,
          [account.accountId, randomUUID(), input.caption, input.privateContext, input.mediaIds, input.narrationId, input.narrationVisibility, input.collectionId, placeId, JSON.stringify(input.details)],
        );
        return { draft: await this.presentDraft(client, account.accountId, inserted.rows[0]!) };
      }
      const row = current.rows[0];
      if (row.generation !== input.expectedGeneration || row.version !== input.expectedVersion) {
        throw new DraftConflictError(await this.presentDraft(client, account.accountId, row));
      }
      const updated = await client.query<DraftRow>(
        `UPDATE post_drafts SET version=version+1,caption=$2,private_context=$3,media_ids=$4::uuid[],narration_asset_id=$5,narration_visibility=$6,collection_id=$7,place_id=$8,details=$11::jsonb,updated_at=now()
         WHERE account_id=$1 AND generation=$9 AND version=$10
         RETURNING generation,version,caption,private_context,media_ids,narration_asset_id,narration_visibility,collection_id,place_id,details,updated_at`,
        [account.accountId, input.caption, input.privateContext, input.mediaIds, input.narrationId, input.narrationVisibility, input.collectionId, placeId, input.expectedGeneration, input.expectedVersion, JSON.stringify(input.details)],
      );
      if (!updated.rows[0]) throw new DraftConflictError(null);
      return { draft: await this.presentDraft(client, account.accountId, updated.rows[0]!) };
    });
  }

  async discardDraft(account: ActingAccount, value: unknown) {
    const revision = parseDraftRevision(value);
    return this.db.transaction(async (client) => {
      const locked = await client.query('SELECT id FROM accounts WHERE id=$1 FOR UPDATE', [account.accountId]);
      if (!locked.rows[0]) throw new NotFoundException('Account not found.');
      const current = await client.query<DraftRow>(draftSelectSql + ' FOR UPDATE', [account.accountId]);
      const row = current.rows[0];
      if (!row || row.generation !== revision.expectedGeneration || row.version !== revision.expectedVersion) {
        throw new DraftConflictError(row ? await this.presentDraft(client, account.accountId, row) : null);
      }
      const removed = await client.query(
        'DELETE FROM post_drafts WHERE account_id=$1 AND generation=$2 AND version=$3',
        [account.accountId, revision.expectedGeneration, revision.expectedVersion],
      );
      if (removed.rowCount !== 1) throw new DraftConflictError(null);
      return { discarded: true };
    });
  }

  private async presentDraft(client: SqlClient, accountId: string, row: DraftRow) {
    const mediaIds = row.media_ids ?? [];
    const known = mediaIds.length || row.narration_asset_id
      ? await client.query<{ id: string }>("SELECT id FROM media_assets WHERE account_id=$1 AND status<>'deleted' AND id=ANY($2::uuid[])", [accountId, row.narration_asset_id ? [...mediaIds, row.narration_asset_id] : mediaIds])
      : { rows: [] as { id: string }[] };
    const owned = new Set(known.rows.map(item => item.id));
    const collection = row.collection_id
      ? await client.query<{ id: string }>('SELECT id FROM collections WHERE id=$1 AND account_id=$2 AND deleted_at IS NULL', [row.collection_id, accountId])
      : { rows: [] as { id: string }[] };
    const place = row.place_id
      ? await client.query<{ id: string; name: string; parent_name: string | null; country_code: string; status: string }>(
        `SELECT l.id,l.name,l.parent_name,l.country_code,l.status FROM places l WHERE l.id=$1 AND l.is_fine AND (l.status='approved' OR (l.status='pending'
          AND EXISTS (SELECT 1 FROM place_requests r WHERE r.provisional_place_id=l.id AND r.account_id=$2 AND r.status='pending')))`, [row.place_id, accountId])
      : { rows: [] as { id: string; name: string; parent_name: string | null; country_code: string; status: string }[] };
    const located = place.rows[0];
    return {
      generation: row.generation,
      version: row.version,
      caption: row.caption,
      privateContext: row.private_context,
      mediaIds: mediaIds.filter(id => owned.has(id)),
      narrationId: row.narration_asset_id && owned.has(row.narration_asset_id) ? row.narration_asset_id : null,
      narrationVisibility: row.narration_visibility,
      collectionId: collection.rows[0]?.id ?? null,
      place: located ? { id: located.id, name: located.name, parentName: located.parent_name, countryCode: located.country_code.trim(), ...(located.status === 'pending' ? { provisional: true } : {}) } : null,
      details: draftDetailsView(row.details, mediaIds.filter(id => owned.has(id))),
      updatedAt: dateString(row.updated_at),
    };
  }
}

/** Made for a member's first post when they chose no collection (M-174). */
export const OWN_WORK_COLLECTION = 'My work';

const draftSelectSql = 'SELECT generation,version,caption,private_context,media_ids,narration_asset_id,narration_visibility,collection_id,place_id,details,updated_at FROM post_drafts WHERE account_id=$1';

/** Stored draft details (M-105), trimmed to the draft's current media. */
function draftDetailsView(value: unknown, mediaIds: string[]) {
  const details = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const text = (item: unknown) => typeof item === 'string' ? item : '';
  const credit = details.stylingCredit as { kind?: string; name?: string } | null | undefined;
  const descriptions = (details.mediaDescriptions && typeof details.mediaDescriptions === 'object' ? details.mediaDescriptions : {}) as Record<string, unknown>;
  return {
    title: text(details.title), styleCategory: text(details.styleCategory), transcript: text(details.transcript),
    stylingCredit: credit?.kind === 'self' ? { kind: 'self' } : credit?.kind === 'other' ? { kind: 'other', name: text(credit.name) } : null,
    mediaDescriptions: Object.fromEntries(Object.entries(descriptions).filter(([id, item]) => mediaIds.includes(id) && typeof item === 'string')),
    ...(details.attach && typeof details.attach === 'object' ? { attach: details.attach } : {}),
  };
}

type DraftRow = {
  details?: unknown;
  generation: string;
  version: number;
  caption: string;
  private_context: string;
  media_ids: string[] | null;
  narration_asset_id: string | null;
  narration_visibility: 'public' | 'private';
  collection_id: string | null;
  place_id: string | null;
  updated_at: Date | string;
};

const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });

function placeLabel(name: string, country: string) {
  const region = /^[a-z]{2}$/i.test(country) ? (regionNames.of(country.toUpperCase()) ?? country) : country;
  return [name.trim(), region].filter(Boolean).join(', ');
}

function encodeCollectionCursor(name: string, id: string) {
  return Buffer.from(JSON.stringify({ name: name.toLowerCase(), id }), 'utf8').toString('base64url');
}

function collectionCursor(value: unknown): { name: string; id: string } | null {
  const cursor = Array.isArray(value) ? value[0] : value;
  if (cursor === undefined || cursor === null || cursor === '') return null;
  value = cursor;
  if (typeof value !== 'string' || value.length > 500) throw new ContentValidationError('The collection cursor is invalid.');
  try {
    const parsed = JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as { name?: unknown; id?: unknown };
    if (typeof parsed.name !== 'string' || parsed.name.length > 160) throw new Error('name');
    return { name: parsed.name.toLowerCase(), id: uuidInput(parsed.id, 'Collection') };
  } catch (error) {
    if (error instanceof ContentValidationError) throw error;
    throw new ContentValidationError('The collection cursor is invalid.');
  }
}

function uniqueViolation(error: unknown) {
  if (!error || typeof error !== 'object') return false;
  const code = 'code' in error ? String(error.code) : '';
  const message = 'message' in error ? String(error.message) : '';
  return code === '23505' || /duplicate key|accounts_handle_lower/i.test(message);
}

function applyChoice(value: unknown): 'everything' | 'each' | null {
  if (value === undefined || value === null) return null;
  if (value === 'everything' || value === 'each') return value;
  throw new ContentValidationError('Choose whether everything inside follows this setting or keeps its own.');
}

/** Optimal string alignment distance: swaps of two neighbouring letters count as one edit. */
export function editDistance(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 2) return 99;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + 1);
    }
  }
  return d[a.length]![b.length]!;
}

/** An optional approximate pin for a missing place, rounded to about 100 m (M-092). */
function pinInput(value: unknown) {
  if (value === undefined || value === null) return null;
  const pin = objectInput(value);
  const latitude = Number(pin.latitude);
  const longitude = Number(pin.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
    throw new ContentValidationError('The map pin could not be read. Place it again or leave it out.');
  }
  return { latitude: Math.round(latitude * 1000) / 1000, longitude: Math.round(longitude * 1000) / 1000 };
}

/** M-100: a deactivated account stays out of public view until its owner reactivates it. */
async function refuseWhileDeactivated(client: Pick<SqlClient, 'query'>, accountId: string, message: string) {
  const column = await client.query<{ ok: boolean }>("SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='accounts' AND column_name='deactivated_at') AS ok");
  if (!column.rows[0]?.ok) return;
  const found = await client.query<{ deactivated_at: Date | null }>('SELECT deactivated_at FROM accounts WHERE id=$1', [accountId]);
  if (found.rows[0]?.deactivated_at) throw new ForbiddenException(message);
}
