import { randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { ContentValidationError, parseDisplayName } from '../content/content.policy.js';
import type { SqlClient } from '../database.js';
import { lockPerson } from './suspension.js';
import { lockTeam } from './team-seats.js';

// A business that began as a person's profile becomes its organisation's page (M-241, the owner's yes
// of 2 January 2027). The account itself is handed to the organisation, so everything published under
// it keeps its address, and the person gets a new personal account. Nothing is copied except blocks.
// What the person did as a visitor or a buyer follows them. Every column that names an account is in
// one of the lists below; a test reads the database and fails when a new one is in none.

type Query = Pick<SqlClient, 'query'>;
type Column = `${string}.${string}`;

/** Goes with the person: what they looked at, liked, bought, booked, asked, reported and reviewed. */
export const WITH_PERSON: readonly Column[] = [
  'post_likes.account_id', 'post_saves.account_id',
  'collection_shares.account_id', 'post_shares.account_id', 'media_shares.account_id',
  'collections.shared_with_account_id', 'posts.shared_with_account_id', 'media_assets.shared_with_account_id',
  'shop_bag_items.account_id', 'shop_orders.account_id', 'shop_saves.account_id', 'shop_requests.account_id', 'shop_places.account_id',
  'shop_product_reviews.reviewer_account_id', 'shop_store_clicks.account_id',
  'bookings.client_account_id', 'offering_reviews.reviewer_account_id', 'enquiries.sender_account_id',
  'content_reports.account_id', 'member_reports.account_id', 'message_reports.account_id', 'report_appeals.account_id',
  'contact_messages.account_id', 'account_contacts.account_id', 'survey_answers.account_id', 'signup_sources.account_id',
  'analytics_events.account_id', 'promotion_impressions.viewer_account_id', 'ad_sponsor_views.viewer_account_id', 'featured_appearances.viewer_account_id',
];

/** Stays with the page: what it published and sells, who follows it, its plan, money and agreements. */
export const WITH_PAGE: readonly Column[] = [
  'posts.account_id', 'collections.account_id', 'media_assets.account_id', 'media_placements.account_id', 'post_drafts.account_id', 'place_requests.account_id',
  'content_offerings.account_id', 'post_attachments.provider_account_id', 'offering_reviews.seller_account_id',
  // Comments stand in the page's name, often under its own posts.
  'post_comments.account_id', 'comment_mentions.account_id',
  // Whom a Free page follows decides whether new people can follow it (M-225).
  'account_follows.follower_account_id', 'account_follows.followee_account_id', 'account_follow_grace.account_id',
  'enquiries.recipient_account_id',
  'bookings.seller_account_id', 'booking_payouts.account_id', 'booking_seller_ledger.seller_account_id', 'booking_debt_payments.seller_account_id',
  'booking_teams.account_id', 'booking_schedules.account_id', 'booking_days_off.account_id',
  'account_subscriptions.account_id', 'billing_invoices.account_id', 'extra_team_seats.account_id', 'business_pilot_claims.account_id', 'paystack_transactions.account_id',
  'wallet_entries.account_id', 'wallet_topups.account_id', 'usage_events.account_id', 'write_limit_counts.account_id',
  'promotion_campaigns.payer_account_id', 'promotion_campaigns.creator_account_id', 'promotion_campaigns.beneficiary_account_id', 'promotion_bundles.payer_account_id',
  'promote_plan_credits.account_id', 'ad_sponsorships.payer_account_id', 'intel_subscriptions.account_id', 'intel_invoices.account_id',
  'featured_members.account_id', 'featured_activations.account_id', 'featured_appearances.account_id', 'analytics_events.owner_account_id',
  'shop_store_terms.owner_account_id', 'shop_store_charges.account_id',
  'handle_holds.account_id', 'staff_requests.account_id', 'account_deletions.account_id', 'referral_keys.account_id', 'signup_sources.referrer_account_id',
  // The person's devices go on telling them about the page; a freed seat ends that.
  'push_subscriptions.account_id', 'push_sends.account_id', 'audit_events.account_id',
];

/** Handled one by one in moveProfile, for the reason given there. */
export const IN_BETWEEN: readonly Column[] = [
  'identities.account_id', 'account_memberships.account_id', 'auth_sessions.active_account_id',
  'account_blocks.blocker_account_id', 'account_blocks.blocked_account_id', 'notification_settings.account_id',
  'enquiry_messages.account_id', 'moderation_actions.target_account_id', 'moderation_reviews.account_id', 'notifications.account_id', 'commerce_events.account_id',
];

/** An organisation that was opened in Matlao but never used has at most these. Opening it alone gives it an invite link. */
const UNUSED_HAS: ReadonlySet<string> = new Set(['referral_keys', 'push_subscriptions', 'push_sends', 'analytics_events', 'usage_events', 'write_limit_counts', 'audit_events',
  'survey_answers', 'promotion_impressions', 'ad_sponsor_views', 'featured_appearances', 'shop_store_clicks', 'shop_bag_items', 'shop_saves', 'post_likes', 'post_saves']);

const columns = (list: readonly Column[]) => list.map((column) => column.split('.') as [string, string]);

/** Also true for a page that staff or AccessLobby hid: giving way would bring the name back into view. */
async function used(client: Query, accountId: string): Promise<boolean> {
  const rows = columns([...WITH_PAGE, ...WITH_PERSON]).filter(([table]) => !UNUSED_HAS.has(table));
  return (await client.query<{ used: boolean }>(
    `SELECT EXISTS(SELECT 1 FROM accounts WHERE id=$1 AND (handle IS NOT NULL OR bio<>'' OR portrait_asset_id IS NOT NULL OR plan<>'Free' OR deactivated_at IS NOT NULL OR accesslobby_suspended_at IS NOT NULL OR profile_status<>'visible' OR managed))
       OR ${rows.map(([table, column]) => `EXISTS(SELECT 1 FROM ${table} WHERE ${column}=$1)`).join(' OR ')} AS used`, [accountId])).rows[0]!.used;
}

export type Organization = { id: string; name: string };
type Page = { kind: string; managed: boolean; display_name: string; handle: string | null; profile_status: string; deactivated_at: Date | null; accesslobby_suspended_at: Date | null };

/** Why this profile can't become the organisation's page now, in the person's words; null when it can. */
async function refusal(client: Query, pageId: string, organization: Organization, page: Page | undefined): Promise<string | null> {
  if (!page || page.kind !== 'personal') return 'Only a personal profile can become an organisation’s page. Return to your own account first.';
  if (page.managed) return 'Curated accounts are managed by Matlao staff.';
  const state = (await client.query<{ leaving: boolean; paying: boolean }>(
    `SELECT EXISTS(SELECT 1 FROM account_deletions WHERE account_id=$1 AND cancelled_at IS NULL AND completed_at IS NULL) AS leaving,
       (EXISTS(SELECT 1 FROM bookings WHERE client_account_id=$1 AND status='awaiting_payment' AND payment_expires_at>now())
        OR EXISTS(SELECT 1 FROM shop_orders WHERE account_id=$1 AND stage='awaiting-payment' AND updated_at>now()-interval '1 hour')) AS paying`, [pageId])).rows[0]!;
  if (state.leaving) return 'This account is being deleted. Cancel the deletion first.';
  if (page.deactivated_at || page.accesslobby_suspended_at || page.profile_status !== 'visible') return 'Your profile is hidden at the moment, so it can’t be moved. Contact us if you need help.';
  if (state.paying) return 'You started paying for a booking or an order. Finish or cancel it, or come back in an hour.';
  const existing = (await client.query<{ id: string }>('SELECT id FROM accounts WHERE accesslobby_organization_id=$1', [organization.id])).rows[0]?.id;
  if (existing && await used(client, existing)) return `${organization.name} already has a page of its own on Matlao, and two pages can’t be joined. Contact us if you need help.`;
  return null;
}

const readPage = async (client: Query, id: string, lock = '') => (await client.query<Page>(
  `SELECT kind,managed,display_name,handle,profile_status,deactivated_at,accesslobby_suspended_at FROM accounts WHERE id=$1 ${lock}`, [id])).rows[0];

/** What the person reads before they say yes. */
export async function previewMove(client: Query, pageId: string, identityId: string, organization: Organization) {
  const page = await readPage(client, pageId);
  const reason = await refusal(client, pageId, organization, page);
  const counts = (await client.query<{ posts: number; offers: number; followers: number; reviews: number; written: number; name: string }>(
    `SELECT (SELECT count(*)::int FROM posts WHERE account_id=$1 AND status<>'deleted') AS posts,
       (SELECT count(*)::int FROM content_offerings WHERE account_id=$1 AND status='active') AS offers,
       (SELECT count(*)::int FROM account_follows WHERE followee_account_id=$1) AS followers,
       (SELECT count(*)::int FROM offering_reviews WHERE seller_account_id=$1 AND status='visible') AS reviews,
       (SELECT count(*)::int FROM offering_reviews WHERE reviewer_account_id=$1) + (SELECT count(*)::int FROM shop_product_reviews WHERE reviewer_account_id=$1) AS written,
       (SELECT display_name FROM identities WHERE id=$2) AS name`, [pageId, identityId])).rows[0]!;
  return { possible: reason === null, reason, organization: organization.name,
    page: { name: page?.display_name ?? '', handle: page?.handle ?? null, posts: counts.posts, offers: counts.offers, followers: counts.followers, reviews: counts.reviews },
    personal: { name: counts.name, reviewsWritten: counts.written } };
}

/**
 * Hands the account to the organisation and gives the person a new one, all or nothing. The caller has
 * checked live that the person owns the organisation, and that it is them.
 */
async function move(client: SqlClient, input: { pageId: string; identityId: string; sessionId: string; organization: Organization; personalName?: unknown }) {
  const { pageId, identityId, sessionId, organization } = input;
  const person = (await client.query<{ issuer: string; subject: string; display_name: string }>('SELECT issuer,subject,display_name FROM identities WHERE id=$1', [identityId])).rows[0];
  if (!person) throw new ForbiddenException('Account not found.');
  let name = person.display_name;
  if (input.personalName !== undefined && input.personalName !== person.display_name) {
    try { name = parseDisplayName(input.personalName); }
    catch (error) { if (error instanceof ContentValidationError) throw new BadRequestException(error.message); throw error; }
  }
  await lockPerson(client, person.issuer, person.subject);
  await lockTeam(client, organization.id);
  const mine = (await client.query<{ account_id: string }>('SELECT account_id FROM identities WHERE id=$1 FOR UPDATE', [identityId])).rows[0]!.account_id;
  // Both accounts are held before anything is judged, so nobody can post for the organisation meanwhile.
  const empty = (await client.query<{ id: string }>('SELECT id FROM accounts WHERE accesslobby_organization_id=$1 FOR UPDATE', [organization.id])).rows[0]?.id;
  const page = await readPage(client, pageId, 'FOR UPDATE');
  const reason = mine !== pageId ? 'Return to your own account first.' : await refusal(client, pageId, organization, page);
  if (reason) throw new ConflictException(reason);

  // Somebody opened the organisation before and left its page empty: its team comes along, and the empty page is closed.
  if (empty) {
    await client.query('INSERT INTO account_memberships(identity_id,account_id,role) SELECT identity_id,$2,role FROM account_memberships WHERE account_id=$1 ON CONFLICT DO NOTHING', [empty, pageId]);
    await client.query('DELETE FROM account_memberships WHERE account_id=$1', [empty]);
    for (const [table, column] of [['auth_sessions', 'active_account_id'], ['push_subscriptions', 'account_id']]) await client.query(`UPDATE ${table} SET ${column}=$2 WHERE ${column}=$1`, [empty, pageId]);
    await client.query('INSERT INTO account_blocks(blocker_account_id,blocked_account_id,created_at) SELECT $2,blocked_account_id,created_at FROM account_blocks WHERE blocker_account_id=$1 AND blocked_account_id<>$2 ON CONFLICT DO NOTHING', [empty, pageId]);
    await client.query('INSERT INTO account_blocks(blocker_account_id,blocked_account_id,created_at) SELECT blocker_account_id,$2,created_at FROM account_blocks WHERE blocked_account_id=$1 AND blocker_account_id<>$2 ON CONFLICT DO NOTHING', [empty, pageId]);
    await client.query(`UPDATE accounts SET accesslobby_organization_id=NULL,profile_status='hidden',deactivated_profile_status=profile_status,deactivated_at=now(),deactivated_by='owner' WHERE id=$1`, [empty]);
  }

  // The person joined when they joined: the new account keeps that day, their country and their choices.
  const personalId = randomUUID();
  await client.query(`INSERT INTO accounts(id,kind,display_name,display_name_source,plan,created_at,country,country_source,currency,time_zone,interests,survey_prompted_at,survey_opt_out,survey_sensitive_opt_in)
    SELECT $2,'personal',$3,$4,'Free',created_at,country,country_source,currency,time_zone,interests,survey_prompted_at,survey_opt_out,survey_sensitive_opt_in FROM accounts WHERE id=$1`,
    [pageId, personalId, name, name === person.display_name ? 'accesslobby' : 'member']);
  await client.query('UPDATE identities SET account_id=$2 WHERE id=$1', [identityId, personalId]);
  await client.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [identityId, personalId]);

  // An organisation's name is the one AccessLobby has, as for every other organisation.
  await client.query(`UPDATE accounts SET kind='organization',accesslobby_organization_id=$2,display_name=$3,display_name_source='accesslobby',display_name_changed_at=NULL,profile_version=profile_version+1 WHERE id=$1`,
    [pageId, organization.id, organization.name]);
  // What its owner already said it is.
  if (empty) await client.query(`UPDATE accounts p SET organization_type=e.organization_type,organization_business_category=e.organization_business_category,organization_type_set_at=e.organization_type_set_at FROM accounts e WHERE p.id=$1 AND e.id=$2`, [pageId, empty]);

  // Blocks protect both: nobody the page blocked can reach the person, and who blocked the page stays free of them.
  await client.query('INSERT INTO account_blocks(blocker_account_id,blocked_account_id,created_at) SELECT $2,blocked_account_id,created_at FROM account_blocks WHERE blocker_account_id=$1', [pageId, personalId]);
  await client.query('INSERT INTO account_blocks(blocker_account_id,blocked_account_id,created_at) SELECT blocker_account_id,$2,created_at FROM account_blocks WHERE blocked_account_id=$1', [pageId, personalId]);
  await client.query('INSERT INTO notification_settings(account_id,value) SELECT $2,value FROM notification_settings WHERE account_id=$1', [pageId, personalId]);

  // Before the enquiries change sides: the person's own words in the ones they sent go with them.
  await client.query('UPDATE enquiry_messages m SET account_id=$2 FROM enquiries e WHERE e.id=m.enquiry_id AND e.sender_account_id=$1 AND m.account_id=$1', [pageId, personalId]);
  for (const [table, column] of columns(WITH_PERSON)) await client.query(`UPDATE ${table} SET ${column}=$2 WHERE ${column}=$1`, [pageId, personalId]);

  // A staff decision follows the review or message it was about, and so does the request to look again.
  await client.query(`UPDATE moderation_actions m SET target_account_id=$2 WHERE m.target_account_id=$1 AND (
      (m.target_kind='review' AND EXISTS(SELECT 1 FROM offering_reviews r WHERE r.id=m.target_id AND r.reviewer_account_id=$2))
      OR (m.target_kind='product_review' AND EXISTS(SELECT 1 FROM shop_product_reviews r WHERE r.id=m.target_id AND r.reviewer_account_id=$2))
      OR (m.target_kind='message' AND EXISTS(SELECT 1 FROM enquiry_messages x WHERE x.id=m.target_id AND x.account_id=$2)))`, [pageId, personalId]);
  await client.query('UPDATE moderation_reviews r SET account_id=$2 FROM moderation_actions m WHERE m.id=r.action_id AND r.account_id=$1 AND m.target_account_id=$2', [pageId, personalId]);

  // Notices about what went with the person; a team must not read about somebody's own order or booking.
  await client.query(`WITH own AS (
      SELECT id FROM bookings WHERE client_account_id=$2 UNION ALL SELECT v.id FROM booking_moves v JOIN bookings b ON b.id=v.booking_id WHERE b.client_account_id=$2
      UNION ALL SELECT id FROM enquiries WHERE sender_account_id=$2 UNION ALL SELECT id FROM offering_reviews WHERE reviewer_account_id=$2 UNION ALL SELECT id FROM shop_product_reviews WHERE reviewer_account_id=$2
      UNION ALL SELECT m.id FROM enquiry_messages m JOIN enquiries e ON e.id=m.enquiry_id WHERE e.sender_account_id=$2 UNION ALL SELECT id FROM content_reports WHERE account_id=$2 UNION ALL SELECT id FROM member_reports WHERE account_id=$2
      UNION ALL SELECT id FROM message_reports WHERE account_id=$2 UNION ALL SELECT id FROM report_appeals WHERE account_id=$2 UNION ALL SELECT id FROM moderation_reviews WHERE account_id=$2)
    UPDATE notifications n SET account_id=$2 WHERE n.account_id=$1 AND (n.kind IN ('contact','share') OR (n.kind='shop' AND n.event_key NOT LIKE 'shop-store:%')
      OR EXISTS(SELECT 1 FROM regexp_matches(n.event_key,'[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}','g') AS found(ids) JOIN own ON own.id::text=found.ids[1]))`, [pageId, personalId]);
  // Shop statistics are append-only and may only lose their account, as after a deletion (M-074).
  await client.query('UPDATE commerce_events SET account_id=NULL WHERE account_id=$1', [pageId]);

  // Devices from before notifications named a person, so that freeing the seat also ends them.
  await client.query('UPDATE push_subscriptions SET identity_id=$2 WHERE account_id=$1 AND identity_id IS NULL', [pageId, identityId]);
  // This sign-in goes on as the organisation; on other devices the person is back on their own profile.
  await client.query('UPDATE auth_sessions SET active_account_id=$3 WHERE identity_id=$4 AND active_account_id=$1 AND id<>$2', [pageId, sessionId, personalId, identityId]);
  await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
    [randomUUID(), identityId, pageId, 'organization.profile_moved', pageId, JSON.stringify({ organizationId: organization.id, personalAccount: personalId, previousName: page!.display_name, ...(empty ? { closedEmptyAccount: empty } : {}) })]);
  // Every account this person had before, newest first: the record of an order still names the account of its day.
  const earlier = (await client.query<{ previous: string[] }>("SELECT metadata->'previous' AS previous FROM audit_events WHERE account_id=$1 AND action='account.fresh_start_after_move'", [pageId])).rows[0]?.previous ?? [];
  await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
    [randomUUID(), identityId, personalId, 'account.fresh_start_after_move', personalId, JSON.stringify({ previous: [pageId, ...earlier] })]);
  return { accountId: pageId, personalAccountId: personalId };
}

const BUSY = new Set(['40P01', '55P03']);

/**
 * It touches much at once. When a payment or a follow holds one of the rows, this gives way before PostgreSQL
 * would have to stop one of the two (after a second), and tries again.
 */
export async function moveProfile(db: { transaction<T>(fn: (client: SqlClient) => Promise<T>): Promise<T> }, input: Parameters<typeof move>[1]) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await db.transaction(async (client) => {
        await client.query("SET LOCAL lock_timeout='500ms'");
        return move(client, input);
      });
    } catch (error) {
      if (!BUSY.has((error as { code?: string }).code ?? '')) throw error;
      if (attempt === 4) throw new ConflictException('Your profile is being used at this moment. Nothing was changed. Try again in a minute.');
      await new Promise((resolve) => setTimeout(resolve, 200 * attempt));
    }
  }
}
