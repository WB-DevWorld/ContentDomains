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

export type ShareImage = { url: string; width: number; height: number };
export type SharePost = { id: string; caption: string; author: { id: string; displayName: string }; image: ShareImage | null };
export type ShareAccount = { id: string; displayName: string; handle: string | null; bio: string; image: ShareImage | null };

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

@Injectable()
export class ShareService {
  constructor(private readonly db: DatabaseService) {}

  async post(idValue: unknown): Promise<{ post: SharePost }> {
    const id = uuidInput(idValue, 'Post');
    const rows = await this.db.query<{ id: string; caption: string | null; account_id: string; display_name: string }>(
      `SELECT p.id, p.caption, p.account_id, a.display_name FROM posts p JOIN accounts a ON a.id=p.account_id
       WHERE p.id=$1 AND p.status='published' AND p.visibility='public'`, [id],
    );
    const post = rows.rows[0];
    if (!post) throw new NotFoundException('Post not found.');
    return { post: {
      id: post.id, caption: post.caption ?? '',
      author: { id: post.account_id, displayName: post.display_name },
      image: await this.postImage(this.db, post.id),
    } };
  }

  async account(idValue: unknown): Promise<{ account: ShareAccount }> {
    const id = uuidInput(idValue, 'Account');
    const rows = await this.db.query<{ id: string; display_name: string; handle: string | null; bio: string | null; plan: string; portrait_asset_id: string | null }>(
      `SELECT a.id, a.display_name, a.handle, a.bio, a.plan, a.portrait_asset_id FROM accounts a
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
      image: picture,
    } };
  }

  private async postImage(client: Pick<SqlClient, 'query'>, postId: string) {
    return image((await client.query<ImageRow>(
      `SELECT m.id, m.small_width, m.small_height, m.share_key IS NOT NULL AS has_share FROM post_media pm JOIN media_assets m ON m.id=pm.asset_id
       WHERE pm.post_id=$1 AND ${IMAGE_FILTER} ORDER BY pm.position LIMIT 1`, [postId],
    )).rows[0]);
  }
}
