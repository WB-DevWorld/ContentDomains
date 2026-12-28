import { Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database.js';
import type { SqlClient } from '../database.js';
import { allowance, loadSettings } from '../billing/plan-settings.js';
import { publicBiography, uuidInput } from './content.policy.js';
import { assetSeenSql } from './privacy.js';

/**
 * Link previews (M-068). The web server asks these, without cookies, to fill the Open Graph
 * tags of a shared post or profile. They answer only what a signed-out guest may already see:
 * a published, public post, or a visible profile with at least one such post. Anything else,
 * including link-only, private and chosen-people posts, is not found, so the page falls back
 * to generic Matlao tags. Link keys are never read or returned here.
 */

/** `listed`: also in the site map, so search engines may index it (M-146). */
export type ShareImage = { url: string; width: number; height: number };
export type SharePost = { id: string; caption: string; title: string | null; place: { name: string } | null; author: { id: string; displayName: string; kind: string }; image: ShareImage | null; listed: boolean };
export type ShareAccount = { id: string; displayName: string; handle: string | null; bio: string; image: ShareImage | null; listed: boolean };

/** WhatsApp needs an image at least 300 px wide with an aspect ratio of at most 4:1. */
export const SHARE_IMAGE_MIN_WIDTH = 300;
export const SHARE_IMAGE_MAX_RATIO = 4;

// The 720-pixel rendition only: the full rendition can be 1600 px and too heavy for a preview.
// The asset must open for a signed-out viewer (no account, so only public files or files that follow their post).
const IMAGE_FILTER = `m.kind='image' AND m.status='ready' AND m.small_key IS NOT NULL
  AND m.small_width >= ${SHARE_IMAGE_MIN_WIDTH} AND m.small_height > 0
  AND m.small_width <= ${SHARE_IMAGE_MAX_RATIO} * m.small_height AND m.small_height <= ${SHARE_IMAGE_MAX_RATIO} * m.small_width
  AND ${assetSeenSql('NULL::uuid')}`;

type ImageRow = { id: string; small_width: number | string; small_height: number | string; has_share?: boolean };

function image(row?: ImageRow): ShareImage | null {
  if (!row) return null;
  // The JPEG copy (M-085) when the worker has made it: every app that unfurls links shows JPEG.
  return { url: `/api/media/${row.id}/content?size=${row.has_share ? 'share' : 'small'}`, width: Number(row.small_width), height: Number(row.small_height) };
}

/** Site map (M-146): addresses in one file. The format allows 50,000; this keeps each read small. */
export const SITEMAP_PAGE = 5000;
// Only what a signed-out guest can open, and nothing staff are still looking at.
// `words`: what the web server makes the readable address from (M-175): a post's title or the first line
// of its caption, with its place; a profile's name.
const SITEMAP_SOURCES: Record<string, { from: string; updated: string; order: string; words: string }> = {
  posts: { from: "posts p JOIN accounts a ON a.id=p.account_id LEFT JOIN places pl ON pl.id=p.place_id WHERE p.status='published' AND p.visibility='public' AND p.flagged_at IS NULL AND coalesce(a.profile_status,'visible')='visible'", updated: 'p.updated_at', order: 'p.created_at,p.id', words: `left(coalesce(nullif(btrim(p.title),''),split_part(btrim(p.caption,E' \\t\\r\\n'),E'\\n',1)),200) AS title,pl.name AS place` },
  profiles: { from: "accounts p WHERE coalesce(p.profile_status,'visible')='visible' AND p.profile_flagged_at IS NULL AND EXISTS (SELECT 1 FROM posts o WHERE o.account_id=p.id AND o.status='published' AND o.visibility='public')", updated: 'NULL::timestamptz', order: 'p.created_at,p.id', words: 'p.display_name AS "displayName"' },
};

@Injectable()
export class ShareService {
  constructor(private readonly db: DatabaseService) {}

  async post(idValue: unknown): Promise<{ post: SharePost }> {
    const id = uuidInput(idValue, 'Post');
    const rows = await this.db.query<{ id: string; caption: string | null; title: string | null; place_name: string | null; account_id: string; display_name: string; kind: string; listed: boolean }>(
      `SELECT p.id, p.caption, p.title, pl.name AS place_name, p.account_id, a.display_name, a.kind, (p.flagged_at IS NULL AND coalesce(a.profile_status,'visible')='visible') AS listed FROM posts p JOIN accounts a ON a.id=p.account_id LEFT JOIN places pl ON pl.id=p.place_id
       WHERE p.id=$1 AND p.status='published' AND p.visibility='public'`, [id],
    );
    const post = rows.rows[0];
    if (!post) throw new NotFoundException('Post not found.');
    return { post: {
      id: post.id, caption: post.caption ?? '', title: post.title, place: post.place_name ? { name: post.place_name } : null,
      author: { id: post.account_id, displayName: post.display_name, kind: post.kind },
      image: await this.postImage(this.db, post.id), listed: post.listed,
    } };
  }

  async account(idValue: unknown): Promise<{ account: ShareAccount }> {
    const id = uuidInput(idValue, 'Account');
    const rows = await this.db.query<{ id: string; display_name: string; handle: string | null; bio: string | null; plan: string; portrait_asset_id: string | null; listed: boolean }>(
      `SELECT a.id, a.display_name, a.handle, a.bio, a.plan, a.portrait_asset_id, a.profile_flagged_at IS NULL AS listed FROM accounts a
       WHERE a.id=$1 AND coalesce(a.profile_status,'visible')='visible'
         AND EXISTS (SELECT 1 FROM posts p WHERE p.account_id=a.id AND p.status='published' AND p.visibility='public')`, [id],
    );
    const account = rows.rows[0];
    if (!account) throw new NotFoundException('Account not found.');
    const bioLimit = allowance((await loadSettings(this.db)).plans, account.plan, 'bioCharacters');
    let picture: ShareImage | null = null;
    if (account.portrait_asset_id) {
      picture = image((await this.db.query<ImageRow>(
        `SELECT m.id, m.small_width, m.small_height, m.share_key IS NOT NULL AS has_share FROM media_assets m WHERE m.id=$1 AND m.account_id=$2 AND ${IMAGE_FILTER}`,
        [account.portrait_asset_id, account.id],
      )).rows[0]);
    }
    if (!picture) {
      picture = image((await this.db.query<ImageRow>(
        `SELECT m.id, m.small_width, m.small_height, m.share_key IS NOT NULL AS has_share FROM posts p
         JOIN post_media pm ON pm.post_id=p.id JOIN media_assets m ON m.id=pm.asset_id
         WHERE p.account_id=$1 AND p.status='published' AND p.visibility='public' AND ${IMAGE_FILTER}
         ORDER BY p.published_at DESC NULLS LAST, p.created_at DESC, p.id DESC, pm.position LIMIT 1`, [account.id],
      )).rows[0]);
    }
    return { account: {
      id: account.id, displayName: account.display_name, handle: account.handle,
      bio: publicBiography(account.bio ?? '', account.plan, bioLimit),
      image: picture, listed: account.listed,
    } };
  }

  /** How many addresses of each kind, so the web server knows how many files to list. */
  async sitemapCounts() {
    const [posts, profiles] = await Promise.all(['posts', 'profiles'].map(async kind =>
      Number((await this.db.query<{ n: string }>(`SELECT count(*)::text AS n FROM ${SITEMAP_SOURCES[kind]!.from}`)).rows[0]?.n ?? 0)));
    return { pageSize: SITEMAP_PAGE, posts, profiles };
  }

  async sitemapPage(kind: string, pageValue?: string) {
    const source = Object.hasOwn(SITEMAP_SOURCES, kind) ? SITEMAP_SOURCES[kind]! : null;
    const page = Number(pageValue ?? '1');
    if (!source || !Number.isInteger(page) || page < 1 || page > 1000) throw new NotFoundException('Not found.');
    const rows = (await this.db.query<{ id: string; updated_at: Date | string | null; title?: string | null; place?: string | null; displayName?: string }>(
      `SELECT p.id,${source.updated} AS updated_at,${source.words} FROM ${source.from} ORDER BY ${source.order} LIMIT ${SITEMAP_PAGE} OFFSET $1`, [(page - 1) * SITEMAP_PAGE])).rows;
    return { items: rows.map(({ updated_at, ...row }) => ({ ...row, ...(updated_at ? { updatedAt: new Date(updated_at).toISOString() } : {}) })) };
  }

  private async postImage(client: Pick<SqlClient, 'query'>, postId: string) {
    return image((await client.query<ImageRow>(
      `SELECT m.id, m.small_width, m.small_height, m.share_key IS NOT NULL AS has_share FROM post_media pm JOIN media_assets m ON m.id=pm.asset_id
       WHERE pm.post_id=$1 AND ${IMAGE_FILTER} ORDER BY pm.position LIMIT 1`, [postId],
    )).rows[0]);
  }
}
