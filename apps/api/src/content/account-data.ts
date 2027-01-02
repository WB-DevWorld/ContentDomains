import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { onlyLooks } from './whatsapp.js';
import { loadWalletSettings, walletBalance, walletCredit, walletDebit } from '../wallet/wallet-ledger.js';
import { promisedDay } from '../shop/promised-day.js';
import { DELETED_NAME, eraseAccountText } from './erase-text.js';
import { tellRecommended } from './attachments.js';
import { lockTeam } from '../auth/team-seats.js';

/** The wallet balance, or null before migration 0059 (M-100). */
async function walletHeld(client: Pick<SqlClient, 'query'>, accountId: string): Promise<{ balanceMinor: number; currency: string } | null> {
  const ok = (await client.query<{ ok: boolean }>("SELECT to_regclass('wallet_entries') IS NOT NULL AS ok")).rows[0]?.ok === true;
  if (!ok) return null;
  const { balanceMinor } = await walletBalance(client, accountId);
  const cur = (await client.query<{ currency: string }>('SELECT currency FROM wallet_entries WHERE account_id=$1 ORDER BY created_at DESC LIMIT 1', [accountId])).rows[0];
  return { balanceMinor, currency: cur?.currency ?? 'GHS' };
}
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database.js';
import type { SqlClient } from '../database.js';
import type { ActingAccount } from './content.service.js';
import { ContentValidationError, objectInput } from './content.policy.js';
import { holdHandle } from './handle-holds.js';

/** Owner decision 12 December 2026 23:32: 30 days to change your mind (M-063). */
export const DELETION_GRACE_DAYS = 30;
export { DELETED_NAME };
export const EXPORT_NOTE = 'Everything you added to Matlao. Photos, videos and recordings are listed here; open them in your library to save copies. '
  + 'Your shop orders and the Promote campaigns you paid for are included with their amounts, stages and dates. Your plan, its invoices and your wallet top-ups are under membership and walletTopUps. '
  + 'Campaign money is in minor units (pesewas for GHS) and charges in millionths of the currency. '
  + 'Shop views, impressions and clicks are used only as counts in Matlao\'s reports, so they are not part of this download; deleting your account removes their link to you. '
  + 'The post and profile views and searches Matlao measured while you were signed in are under measuredActivity; they are kept 5 years and 3 months. '
  + 'Bookings you made and took are under bookings (booking money in minor units); as a seller you get your side only, without the client\'s note. '
  + 'Your booking payout details, what you owe Matlao from bookings, your Ads sponsorships and your Data & Intelligence plan and invoices are included too.';

const iso = (value: Date | string | null | undefined) => (value ? new Date(value).toISOString() : null);

export type DeletionView = { requestedAt: string; dueAt: string; givesUpCredit: boolean } | null;

/**
 * Members' own data (M-063): download everything they put into Matlao, and close the
 * account with 30 days to change their mind. Nothing about other people is exported
 * beyond the names of accounts the member chose to follow or block.
 */
@Injectable()
export class AccountDataService {
  constructor(private readonly db: DatabaseService) {}

  /** M-109: the name WooCommerce receipts use. Unset, receipts use the display name. */
  async billingName(account: ActingAccount) {
    const row = (await this.db.query<{ billing_name: string | null; display_name: string }>('SELECT billing_name,display_name FROM accounts WHERE id=$1', [account.accountId])).rows[0];
    return { billingName: row?.billing_name ?? null, suggested: row?.billing_name ?? row?.display_name ?? '' };
  }

  async setBillingName(account: ActingAccount, value: unknown) {
    const raw = objectInput(value).billingName;
    if (raw !== null && typeof raw !== 'string') throw new ContentValidationError('Write the billing name as text.');
    const name = typeof raw === 'string' ? raw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim() : '';
    if (name && (Array.from(name).length < 2 || Array.from(name).length > 120)) throw new ContentValidationError('Use a billing name of 2–120 characters.');
    await this.db.query('UPDATE accounts SET billing_name=$2 WHERE id=$1', [account.accountId, name || null]);
    return { billingName: name || null };
  }

  async exportData(account: ActingAccount) {
    const id = account.accountId;
    const q = async <T extends object>(sql: string) => (await this.db.query<T>(sql, [id])).rows;
    const [profile] = await q<Record<string, unknown>>(
      `SELECT id,kind,display_name AS "displayName",handle,bio,plan,interests,asks_open AS "asksOpen",recommendations_open AS "recommendationsOpen",whatsapp_number AS "whatsappNumber",created_at AS "createdAt" FROM accounts WHERE id=$1`);
    const looksOnly = await onlyLooks(this.db, account);
    if (profile && looksOnly) delete profile.whatsappNumber;
    // M-216: the people this account invited on WhatsApp, as its owner typed them.
    const contacts = looksOnly ? [] : await q(`SELECT name,whatsapp_number AS "whatsappNumber",created_at AS "savedAt",last_invited_at AS "lastInvitedAt" FROM account_contacts WHERE account_id=$1 ORDER BY created_at`);
    const collections = await q(`SELECT id,name,visibility,created_at AS "createdAt" FROM collections WHERE account_id=$1 AND deleted_at IS NULL ORDER BY created_at`);
    const posts = await q(`SELECT p.id,p.status,p.caption,p.private_context AS "privateContext",p.narration_visibility AS "narrationVisibility",
        p.narration_transcript AS "narrationTranscript",p.article,p.hashtags,p.visibility,c.name AS collection,pl.name AS place,
        p.created_at AS "createdAt",p.published_at AS "publishedAt"
      FROM posts p LEFT JOIN collections c ON c.id=p.collection_id LEFT JOIN places pl ON pl.id=p.place_id
      WHERE p.account_id=$1 AND p.status<>'deleted' ORDER BY p.created_at`);
    // M-233: every version of the words of a voice note: what the AI heard, and each correction.
    const transcripts = await q(`SELECT v.post_id AS "postId",v.asset_id AS "recordingId",CASE v.source WHEN 'creator' THEN 'you' WHEN 'ai' THEN 'AI' ELSE 'Matlao' END AS "writtenBy",v.transcript,v.created_at AS "createdAt"
      FROM transcript_versions v JOIN media_assets m ON m.id=v.asset_id WHERE m.account_id=$1 AND m.status<>'deleted' ORDER BY v.created_at NULLS FIRST,v.id`);
    const media = await q(`SELECT id,kind,status,file_name AS "fileName",content_type AS "contentType",byte_length AS "byteLength",
        duration_seconds AS "durationSeconds",visibility,created_at AS "createdAt"
      FROM media_assets WHERE account_id=$1 AND status<>'deleted' ORDER BY created_at`);
    const comments = await q(`SELECT id,post_id AS "postId",body,status,created_at AS "createdAt" FROM post_comments
      WHERE account_id=$1 AND status<>'deleted' ORDER BY created_at`);
    const likes = await q(`SELECT post_id AS "postId",created_at AS "createdAt" FROM post_likes WHERE account_id=$1 ORDER BY created_at`);
    const saved = await q(`SELECT post_id AS "postId",created_at AS "createdAt" FROM post_saves WHERE account_id=$1 ORDER BY created_at`);
    const following = await q(`SELECT a.id,a.display_name AS "displayName",f.created_at AS "since" FROM account_follows f JOIN accounts a ON a.id=f.followee_account_id
      WHERE f.follower_account_id=$1 ORDER BY f.created_at`);
    const [followers] = await q<{ count: string }>(`SELECT count(*)::text AS count FROM account_follows WHERE followee_account_id=$1`);
    const blocked = await q(`SELECT a.id,a.display_name AS "displayName",b.created_at AS "since" FROM account_blocks b JOIN accounts a ON a.id=b.blocked_account_id
      WHERE b.blocker_account_id=$1 ORDER BY b.created_at`);
    const offerings = await q(`SELECT id,kind,name,description,status,home_visits AS "homeVisits",created_at AS "createdAt" FROM content_offerings WHERE account_id=$1 ORDER BY created_at`);
    const messages = await q(`SELECT m.enquiry_id AS "enquiryId",m.body,m.created_at AS "createdAt" FROM enquiry_messages m WHERE m.account_id=$1 ORDER BY m.created_at`);
    const reports = await q(`SELECT 'post' AS kind,post_id AS "targetId",reason,details,status,created_at AS "createdAt" FROM content_reports WHERE account_id=$1
      UNION ALL SELECT target_kind,target_id,reason,details,status,created_at FROM member_reports WHERE account_id=$1
      UNION ALL SELECT 'message',message_id,reason,details,status,created_at FROM message_reports WHERE account_id=$1 ORDER BY 6`);
    const reportAppeals = await q(`SELECT source,report_id AS "reportId",reason,status,decision_note AS "decisionNote",created_at AS "createdAt",decided_at AS "decidedAt"
      FROM report_appeals WHERE account_id=$1 ORDER BY created_at`);
    // M-146: staff decisions on this account's own content, and the review it asked for.
    const contentDecisions = await q(`SELECT m.target_kind AS kind,m.target_id AS "contentId",m.action,m.reason,m.note,m.created_at AS "decidedAt",
        r.reason AS "reviewRequest",r.status AS "reviewStatus",r.decision_note AS "reviewNote",r.created_at AS "reviewRequestedAt",r.decided_at AS "reviewDecidedAt"
      FROM moderation_actions m LEFT JOIN moderation_reviews r ON r.action_id=m.id
      WHERE m.target_account_id=$1 AND m.action IN ('hide','return_to_draft','delete','restore') ORDER BY m.created_at`);
    const notifications = await q(`SELECT kind,title,body,created_at AS "createdAt" FROM notifications WHERE account_id=$1 ORDER BY created_at DESC LIMIT 1000`);
    // M-079: the member's shop orders and the campaigns they paid for. Payment links, order
    // keys and internal WooCommerce addresses are left out; the WooCommerce order number is
    // the one on the member's receipt.
    const shopOrders = (await q(`SELECT id,stage,method,country,area,delivery_address AS "deliveryAddress",contact_phone AS "contactPhone",contact_whatsapp AS "contactWhatsapp",delivery_option_name AS "deliveryOption",payment_method AS "paymentMethod",momo_submitted_at AS "momoProofSentAt",ready_at AS "readyAt",delivered_at AS "deliveredAt",refunded_total::float8 AS "refunded",lines,goods_total::float8 AS "goodsTotal",delivery_quote::float8 AS "deliveryQuote",
        refund_amount::float8 AS "refundAmount",currency,simulated,goods_woo_order_id::text AS "wooOrderNumber",goods_paid_at AS "goodsPaidAt",
        delivery_paid_at AS "deliveryPaidAt",note,created_at AS "createdAt",updated_at AS "updatedAt",delivery_option,delivery_terms
      FROM shop_orders WHERE account_id=$1 ORDER BY created_at`)).map(({ delivery_option, delivery_terms, ...order }: any) => ({
      ...order, promisedDay: promisedDay({ delivery_option, delivery_terms, delivery_quote: order.deliveryQuote, goods_paid_at: order.goodsPaidAt, created_at: order.createdAt }) }));
    const campaigns = await q(`SELECT c.id,c.post_id AS "postId",(c.creator_account_id=c.payer_account_id) AS "ownPost",c.status,c.country,pl.name AS place,
        o.name AS "promotedOffering",c.currency,c.budget_minor::float8 AS "budgetMinor",c.guaranteed_impressions AS "guaranteedImpressions",
        c.delivery_days AS "deliveryDays",c.simulated,c.created_at AS "createdAt",c.paid_at AS "paidAt",c.starts_at AS "startsAt",c.ends_at AS "endsAt",
        c.ended_at AS "endedAt",c.settled_at AS "settledAt",c.decision_reason AS "decisionReason",
        (SELECT count(*)::int FROM promotion_impressions i WHERE i.campaign_id=c.id) AS impressions,
        (SELECT count(*)::int FROM promotion_ledger l WHERE l.campaign_id=c.id AND l.kind='click') AS clicks,
        (SELECT count(*)::int FROM promotion_ledger l WHERE l.campaign_id=c.id AND l.kind='enquiry') AS enquiries,
        (SELECT coalesce(sum(amount_micros),0)::float8 FROM promotion_ledger l WHERE l.campaign_id=c.id) AS "spentMicros",
        c.refund_minor::float8 AS "refundMinor",c.refund_reason AS "refundReason",c.refund_status AS "refundStatus",c.refunded_at AS "refundedAt"
      FROM promotion_campaigns c LEFT JOIN places pl ON pl.id=c.place_id LEFT JOIN content_offerings o ON o.id=c.beneficiary_offering_id
      WHERE c.payer_account_id=$1 ORDER BY c.created_at`);
    // M-100: the wallet ledger (top-ups, spending, credits). Payment links are left out.
    const wallet = await q(`SELECT kind,amount_minor::float8 AS "amountMinor",currency,reference_type AS "referenceType",reference_id AS "referenceId",simulated,note,created_at AS "createdAt"
      FROM wallet_entries WHERE account_id=$1 ORDER BY created_at`);
    // M-090: how this account joined, and how many people joined from its invites.
    const [signupSource] = await q(`SELECT s.via,r.display_name AS "invitedBy",s.utm_source AS "source",s.utm_medium AS "medium",s.utm_campaign AS "campaign",
        s.landing_path AS "landingPath",s.created_at AS "createdAt" FROM signup_sources s LEFT JOIN accounts r ON r.id=s.referrer_account_id WHERE s.account_id=$1`);
    // M-125: what this account did that Matlao measured (its own views and searches, newest 5,000).
    const activity = await q(`SELECT name,surface,subject_id AS "subjectId",props,created_at AS "createdAt" FROM analytics_events
      WHERE account_id=$1 ORDER BY created_at DESC LIMIT 5000`);
    // M-134: this account's answers to Matlao's quick questions.
    const quickAnswers = await q(`SELECT q.prompt,a.choice,a.skipped,a.placement,a.created_at AS "createdAt" FROM survey_answers a JOIN survey_questions q ON q.id=a.question_id
      WHERE a.account_id=$1 ORDER BY a.created_at`);
    // M-145: products this account saved in the shop, and the notices it asked for.
    const savedProducts = await q(`SELECT product_id AS "productId",notify_stock AS "notifyStock",notify_price AS "notifyPrice",created_at AS "savedAt" FROM shop_saves
      WHERE account_id=$1 ORDER BY created_at`);
    // M-243: the delivery addresses this account keeps.
    const savedAddresses = looksOnly ? [] : await q(`SELECT kind,name,area,address,phone,usual,created_at AS "savedAt" FROM shop_places WHERE account_id=$1 ORDER BY created_at`);
    // M-182: what this account asked the shop for, and the answers.
    const productRequests = await q(`SELECT title,details,quantity,for_business AS "forBusiness",area,needed_by AS "neededBy",status,answer,created_at AS "askedAt" FROM shop_requests
      WHERE account_id=$1 ORDER BY created_at`);
    // M-146: reviews this account wrote, of members' offers and of shop products.
    const reviews = await q(`SELECT 'offer' AS about,o.name AS name,r.rating,r.body,r.status,r.created_at AS "createdAt",r.edited_at AS "editedAt",r.lasted,r.lasted_days AS "lastedAfterDays" FROM offering_reviews r JOIN content_offerings o ON o.id=r.offering_id WHERE r.reviewer_account_id=$1
      UNION ALL SELECT 'shop product',product_title,rating,body,status,created_at,edited_at,NULL,NULL FROM shop_product_reviews WHERE reviewer_account_id=$1 ORDER BY "createdAt"`);
    // M-137: messages this account sent to Matlao and the answers.
    const contactMessages = await q(`SELECT reference,topic,message,link,status,reply,created_at AS "sentAt",handled_at AS "answeredAt" FROM contact_messages
      WHERE account_id=$1 ORDER BY created_at`);
    // M-133: bookings on both sides. As a client the member's own note; as a seller only the
    // seller's side (the client's identity and note are the client's data). No payment links.
    const bookingsAsClient = await q(`SELECT id,offering_snapshot->>'name' AS service,mode,starts_at AS "startsAt",note,status,currency,fee_minor::float8 AS "feeMinor",
        simulated,paid_at AS "paidAt",refund_status AS "refundStatus",refunded_at AS "refundedAt",cancel_reason AS "cancelReason",dispute_note AS "reportNote",created_at AS "createdAt"
      FROM bookings WHERE client_account_id=$1 ORDER BY created_at`);
    const bookingsAsSeller = await q(`SELECT id,offering_id AS "offeringId",offering_snapshot->>'name' AS service,mode,starts_at AS "startsAt",status,currency,fee_minor::float8 AS "feeMinor",
        matlao_fee_minor::float8 AS "matlaoFeeMinor",matlao_due_minor::float8 AS "matlaoDueMinor",fee_reason AS "feeReason",simulated,paid_at AS "paidAt",
        refund_status AS "refundStatus",cancel_reason AS "cancelReason",created_at AS "createdAt"
      FROM bookings WHERE seller_account_id=$1 AND paid_at IS NOT NULL AND payment_status<>'time_taken' ORDER BY created_at`);
    // M-200: times suggested for those bookings, by either side.
    const bookingMoves = await q(`SELECT m.booking_id AS "bookingId",CASE WHEN (m.asked_by='client')=(b.client_account_id=$1) THEN 'you' ELSE 'the other side' END AS "suggestedBy",
        m.from_starts_at AS "from",m.starts_at AS "to",m.status,m.created_at AS "suggestedAt",m.answered_at AS "answeredAt"
      FROM booking_moves m JOIN bookings b ON b.id=m.booking_id WHERE b.client_account_id=$1 OR b.seller_account_id=$1 ORDER BY m.created_at`);
    const [bookingPayout] = await q(`SELECT business_name AS "businessName",settlement_kind AS "settlementKind",bank_name AS "bankName",account_last4 AS "accountLast4",
        mode,created_at AS "createdAt",updated_at AS "updatedAt" FROM booking_payouts WHERE account_id=$1`);
    const [bookingTeam] = await q(`SELECT people,updated_at AS "updatedAt" FROM booking_teams WHERE account_id=$1`);
    const bookingCapacity = await q(`SELECT o.name AS service,f.clients_at_once AS "clientsAtOnce",f.people_per_client AS "peoplePerClient"
      FROM offering_booking_fees f JOIN content_offerings o ON o.id=f.offering_id WHERE o.account_id=$1 ORDER BY o.created_at`);
    const [bookingHours] = await q(`SELECT time_zone AS "timeZone",days,finish_by_close AS "finishByClose",closed_on_holidays AS "closedOnHolidays",updated_at AS "updatedAt" FROM booking_schedules WHERE account_id=$1`);
    const bookingDaysOff = await q(`SELECT to_char(first_day,'YYYY-MM-DD') AS "from",to_char(last_day,'YYYY-MM-DD') AS "to",note FROM booking_days_off WHERE account_id=$1 ORDER BY first_day`);
    const bookingBalance = await q(`SELECT kind,amount_minor::float8 AS "amountMinor",currency,note,booking_id AS "bookingId",created_at AS "createdAt"
      FROM booking_seller_ledger WHERE seller_account_id=$1 ORDER BY created_at`);
    const bookingBalancePayments = await q(`SELECT amount_minor::float8 AS "amountMinor",currency,status,simulated,created_at AS "createdAt",paid_at AS "paidAt"
      FROM booking_debt_payments WHERE seller_account_id=$1 ORDER BY created_at`);
    // Matlao Ads (M-131): sponsorships this account paid for.
    const adSponsorships = await q(`SELECT id,spot_key AS "spot",sponsor_name AS "sponsorName",headline,country,days::text[] AS days,mode,pricing,
        price_minor::float8 AS "priceMinor",currency,status,simulated,paid_at AS "paidAt",delivered_views AS "deliveredViews",spent_micros::float8 AS "spentMicros",
        credited_minor::float8 AS "creditedMinor",settled_at AS "settledAt",decision_reason AS "decisionReason",created_at AS "createdAt"
      FROM ad_sponsorships WHERE payer_account_id=$1 ORDER BY created_at`);
    // Data & Intelligence (M-135): the plan and its invoices, as issued. No payment links.
    const [intelSubscription] = await q(`SELECT plan,started_at AS "startedAt",paid_through AS "paidThrough",status FROM intel_subscriptions WHERE account_id=$1`);
    const intelInvoices = await q(`SELECT number,plan,months,amount::float8 AS amount,currency,period_start AS "periodStart",period_end AS "periodEnd",status,simulated,
        bill_to AS "billTo",payment_method AS "paymentMethod",created_at AS "createdAt",paid_at AS "paidAt"
      FROM intel_invoices WHERE account_id=$1 ORDER BY created_at`);
    // M-219: how often the person confirms it is them before a deletion, and their last check. M-225: when they set up two-step sign-in from Matlao. M-238: when they said they are 18 or older.
    const [deletionCheck] = await q(`SELECT deletion_check AS "howOften",deletion_checked_at AS "lastConfirmedAt",two_step_set_at AS "twoStepSetAt",age_confirmed_at AS "confirmedAdultAt" FROM identities WHERE account_id=$1`);
    // M-146: this person's sign-ins to Matlao that are still kept; old ones are deleted about a day after they run out.
    const signIns = await q(`SELECT s.device,s.created_at AS "signedInAt",s.last_verified_at AS "lastUsedAt",s.revoked_at AS "endedAt"
      FROM auth_sessions s JOIN identities i ON i.id=s.identity_id WHERE i.account_id=$1 ORDER BY s.created_at`);
    // M-193: the rest of what a member wrote, chose or paid for. A test names every table with an
    // account in it, so a new one is either here or left out for a stated reason.
    const [draft] = await q(`SELECT caption,private_context AS "privateContext",narration_visibility AS "narrationVisibility",details,updated_at AS "updatedAt" FROM post_drafts WHERE account_id=$1`);
    const [subscription] = await q(`SELECT plan,billing_interval AS "interval",status,paid_through AS "paidThrough",scheduled_plan AS "nextPlan",scheduled_interval AS "nextInterval",created_at AS "since"
      FROM account_subscriptions WHERE account_id=$1`);
    const planInvoices = await q(`SELECT id,kind,plan,billing_interval AS "interval",amount::float8 AS amount,currency,period_start AS "periodStart",period_end AS "periodEnd",status,payment_method AS "paymentMethod",
        provider,simulated,created_at AS "createdAt",paid_at AS "paidAt" FROM billing_invoices WHERE account_id=$1 ORDER BY created_at`);
    const extraSeats = await q(`SELECT seats,months,total_minor::float8 AS "totalMinor",currency,simulated,starts_at AS "startsAt",ends_at AS "endsAt",created_at AS "createdAt" FROM extra_team_seats WHERE account_id=$1 ORDER BY created_at`);
    const [pilotOffer] = await q(`SELECT plan,months,granted_through AS "grantedThrough",claimed_at AS "claimedAt" FROM business_pilot_claims WHERE account_id=$1`);
    const walletTopUps = await q(`SELECT amount_minor::float8 AS "amountMinor",currency,status,simulated,payment_method AS "paymentMethod",terms_accepted_at AS "termsAcceptedAt",created_at AS "createdAt",paid_at AS "paidAt"
      FROM wallet_topups WHERE account_id=$1 ORDER BY created_at`);
    const promotionPayments = await q(`SELECT campaigns,total_minor::float8 AS "totalMinor",currency,method,status,simulated,created_at AS "createdAt",paid_at AS "paidAt" FROM promotion_bundles WHERE payer_account_id=$1 ORDER BY created_at`);
    const storeCharges = await q(`SELECT store_key AS "store",kind,amount_minor::float8 AS "amountMinor",currency,status,simulated,created_at AS "createdAt",settled_at AS "settledAt" FROM shop_store_charges WHERE account_id=$1 ORDER BY created_at`);
    const bag = await q(`SELECT product_id AS "productId",quantity,updated_at AS "updatedAt" FROM shop_bag_items WHERE account_id=$1 ORDER BY updated_at`);
    const conversations = await q(`SELECT id,CASE WHEN sender_account_id=$1 THEN 'you asked' ELSE 'you were asked' END AS side,offering_snapshot->>'name' AS about,status,created_at AS "startedAt"
      FROM enquiries WHERE sender_account_id=$1 OR recipient_account_id=$1 ORDER BY created_at`);
    const servicesOnPosts = await q(`SELECT a.post_id AS "postId",o.name AS service,a.relevance_note AS "note",a.status,a.created_at AS "createdAt",
      (a.provider_account_id<>$1) AS "youRecommendedIt",a.paid_partnership AS "paidPartnership" FROM post_attachments a JOIN content_offerings o ON o.id=a.offering_id
      WHERE a.provider_account_id=$1 OR (a.kind='recommended' AND a.post_id IN (SELECT id FROM posts WHERE account_id=$1)) ORDER BY a.created_at`);
    // Who this account chose to share something with; what others share with it is theirs.
    const sharedWith = await q(`SELECT 'post' AS kind,s.post_id AS "itemId",a.display_name AS "displayName",s.added_at AS "since" FROM post_shares s JOIN posts p ON p.id=s.post_id JOIN accounts a ON a.id=s.account_id WHERE p.account_id=$1
      UNION ALL SELECT 'collection',s.collection_id,a.display_name,s.added_at FROM collection_shares s JOIN collections c ON c.id=s.collection_id JOIN accounts a ON a.id=s.account_id WHERE c.account_id=$1
      UNION ALL SELECT 'file',s.asset_id,a.display_name,s.added_at FROM media_shares s JOIN media_assets m ON m.id=s.asset_id JOIN accounts a ON a.id=s.account_id WHERE m.account_id=$1 ORDER BY 4`);
    const placesSuggested = await q(`SELECT name,parent_name AS "parentName",country_code AS country,status,pin_latitude AS latitude,pin_longitude AS longitude,created_at AS "createdAt" FROM place_requests WHERE account_id=$1 ORDER BY created_at`);
    const [notificationSettings] = await q<{ value: unknown }>(`SELECT value FROM notification_settings WHERE account_id=$1`);
    const devicesNotified = await q(`SELECT created_at AS "since",last_sent_at AS "lastSentAt" FROM push_subscriptions WHERE account_id=$1 ORDER BY created_at`);
    const featured = await q(`SELECT post_id AS "postId",starts_at AS "startsAt",ends_at AS "endsAt",ended_at AS "endedAt" FROM featured_members WHERE account_id=$1 ORDER BY starts_at`);
    const [inviteLink] = await q<{ key: string }>(`SELECT key FROM referral_keys WHERE account_id=$1`);
    // Only a count of the people this account brought in: who they are is their own data.
    const [invited] = await q<{ count: number }>(`SELECT count(*)::int AS count FROM signup_sources WHERE referrer_account_id=$1`);
    return {
      format: 'matlao-export-1',
      exportedAt: new Date().toISOString(),
      note: EXPORT_NOTE,
      account: profile ?? null,
      deletion: await this.deletion(account),
      collections, posts, transcripts, media, comments, likes, saved, following,
      followerCount: Number(followers?.count ?? 0),
      blocked, offerings, enquiryMessages: messages, reports, reportAppeals, contentDecisions, notifications,
      shopOrders, promotionCampaigns: campaigns, walletEntries: wallet,
      signupSource: signupSource ?? null, peopleInvited: Number(invited?.count ?? 0), measuredActivity: activity, quickAnswers, contactMessages, savedProducts, savedAddresses, productRequests, reviews, signIns, deletionCheck: deletionCheck ?? null,
      bookings: { asClient: bookingsAsClient, asSeller: bookingsAsSeller, timeChanges: bookingMoves, payout: bookingPayout ?? null, team: bookingTeam ?? null, clientsAtOnce: bookingCapacity, hours: bookingHours ?? null, daysOff: bookingDaysOff, owedToMatlao: bookingBalance, owedPayments: bookingBalancePayments },
      draft: draft ?? null, membership: { subscription: subscription ?? null, invoices: planInvoices, extraSeats, pilotOffer: pilotOffer ?? null }, walletTopUps, promotionPayments, storeCharges,
      bag, conversations, servicesOnPosts, sharedWith, placesSuggested, notificationSettings: notificationSettings?.value ?? null, devicesNotified, featured, inviteLinkKey: inviteLink?.key ?? null, contacts,
      adSponsorships, intelligence: { subscription: intelSubscription ?? null, invoices: intelInvoices },
    };
  }

  async deletion(account: ActingAccount): Promise<DeletionView> {
    const row = (await this.db.query<{ requested_at: Date | string; due_at: Date | string; gives_up_credit: boolean }>(
      'SELECT requested_at,due_at,gives_up_credit FROM account_deletions WHERE account_id=$1 AND cancelled_at IS NULL AND completed_at IS NULL', [account.accountId])).rows[0];
    return row ? { requestedAt: iso(row.requested_at)!, dueAt: iso(row.due_at)!, givesUpCredit: row.gives_up_credit } : null;
  }

  /** Deletion, deactivation and the wallet balance that decides between them (M-100). */
  async accountState(account: ActingAccount) {
    const row = (await this.db.query<{ deactivated_at: Date | string | null; deactivated_by: string | null; deactivation_reason: string | null }>('SELECT deactivated_at,deactivated_by,deactivation_reason FROM accounts WHERE id=$1', [account.accountId])).rows[0];
    const wallet = await walletHeld(this.db, account.accountId);
    return { deletion: await this.deletion(account), deactivatedAt: iso(row?.deactivated_at ?? null), deactivatedBy: row?.deactivated_by ?? null, deactivationReason: row?.deactivated_by === 'moderation' ? row.deactivation_reason : null, wallet, canGiveUpCredit: (await loadWalletSettings(this.db)).settings.giveUpToDelete };
  }

  /**
   * Hides the account from the public (owner, 13 December 2026): the profile is hidden and
   * public posts become private, recording what changed so reactivation restores exactly that.
   * The member still signs in, contacts support and can spend a wallet balance promoting
   * other members' posts.
   */
  async deactivate(account: ActingAccount) {
    await this.db.transaction(async (client) => {
      const found = (await client.query<{ kind: string; managed: boolean; deactivated_at: Date | null; profile_status: string }>('SELECT kind,managed,deactivated_at,profile_status FROM accounts WHERE id=$1 FOR UPDATE', [account.accountId])).rows[0];
      if (!found) throw new ForbiddenException('Account not found.');
      if (found.managed) throw new ForbiddenException('Curated accounts are managed by Matlao staff.');
      if (!await this.isOwner(client, account)) throw new ForbiddenException('Only the account owner can deactivate it.');
      if (!found.deactivated_at) {
        await client.query("UPDATE accounts SET deactivated_at=now(),deactivated_by='owner',deactivation_reason=NULL,deactivated_profile_status=profile_status,profile_status='hidden' WHERE id=$1", [account.accountId]);
        const hidden = await hidePublic(client, account.accountId);
        await this.audit(client, account, 'account.deactivated', { by: 'owner', postsHidden: hidden });
      }
    });
    return this.accountState(account);
  }

  async reactivate(account: ActingAccount) {
    await this.db.transaction(async (client) => {
      const found = (await client.query<{ deactivated_at: Date | null; deactivated_by: string | null }>('SELECT deactivated_at,deactivated_by FROM accounts WHERE id=$1 FOR UPDATE', [account.accountId])).rows[0];
      if (!found?.deactivated_at) throw new ConflictException('This account is not deactivated.');
      if (found.deactivated_by === 'moderation') throw new ForbiddenException('Matlao deactivated this account for breaking the community rules. Contact support to ask for a review.');
      if (!await this.isOwner(client, account)) throw new ForbiddenException('Only the account owner can reactivate it.');
      if (await this.isClosing(client, account.accountId)) throw new ConflictException('This page is being closed. Press Keep the page to show it again.');
      const shown = await restoreAccount(client, account.accountId);
      await this.audit(client, account, 'account.reactivated', { postsShown: shown });
    });
    return this.accountState(account);
  }

  private async isOwner(client: SqlClient, account: ActingAccount) {
    return (await client.query("SELECT 1 FROM account_memberships WHERE identity_id=$1 AND account_id=$2 AND role='owner'", [account.identityId, account.accountId])).rows.length > 0;
  }

  /** An organisation's page that an owner is closing (M-244). */
  private async isClosing(client: Pick<SqlClient, 'query'>, accountId: string) {
    return (await client.query("SELECT 1 FROM account_deletions d JOIN accounts a ON a.id=d.account_id WHERE d.account_id=$1 AND a.kind='organization' AND d.cancelled_at IS NULL AND d.completed_at IS NULL", [accountId])).rows.length > 0;
  }

  /**
   * Starts the 30 days; the member said DELETE and just confirmed it is them. A person's account stays as it is
   * until then. An organisation's page is hidden at once, so that nobody books or follows what is going away (M-244).
   */
  async requestDeletion(account: ActingAccount, value: unknown) {
    const body = objectInput(value);
    if (body.confirm !== 'DELETE') throw new ForbiddenException('Type DELETE to confirm.');
    return this.db.transaction(async (client) => {
      const found = (await client.query<{ kind: string; managed: boolean; display_name: string; deactivated_at: Date | null }>('SELECT kind,managed,display_name,deactivated_at FROM accounts WHERE id=$1 FOR UPDATE', [account.accountId])).rows[0];
      if (!found) throw new ForbiddenException('Account not found.');
      if (found.managed) throw new ForbiddenException('Curated accounts are closed by Matlao staff.');
      const page = found.kind === 'organization';
      if (page && !await this.isOwner(client, account)) throw new ForbiddenException('Only an owner of the organisation can close its page.');
      // M-100: an account holding wallet money cannot be deleted; it can be deactivated.
      const held = await walletHeld(client, account.accountId);
      // M-177: or, where Matlao allows it, the member gives up what is left on the day the account goes.
      const givesUp = body.giveUpCredit === true && (await loadWalletSettings(client)).settings.giveUpToDelete;
      if (held && held.balanceMinor > 0 && !givesUp) throw new ConflictException(`Your wallet holds ${held.currency} ${(held.balanceMinor / 100).toFixed(2)}, so ${page ? 'this page can’t be closed' : 'this account can’t be deleted'} yet. Wallet money can’t be withdrawn or refunded, so deleting would lose it. Spend it to GHS 0.00 and you can delete: pay for a plan, or promote your own or other members’ posts (several posts and places at once from Promotions). If nothing is sold where you are, contact support. Or deactivate the account instead: it is hidden from everyone, and you can still sign in, contact support and spend the balance.`);
      const existing = (await client.query<{ requested_at: Date; due_at: Date; gives_up_credit: boolean }>(
        'SELECT requested_at,due_at,gives_up_credit FROM account_deletions WHERE account_id=$1 AND cancelled_at IS NULL AND completed_at IS NULL', [account.accountId])).rows[0];
      if (existing) return { deletion: { requestedAt: iso(existing.requested_at)!, dueAt: iso(existing.due_at)!, givesUpCredit: existing.gives_up_credit } };
      const saved = (await client.query<{ requested_at: Date; due_at: Date }>(
        `INSERT INTO account_deletions(id,account_id,requested_by,requested_at,due_at,gives_up_credit) VALUES($1,$2,$3,now(),now()+make_interval(days => $4),$5)
         RETURNING requested_at,due_at`, [randomUUID(), account.accountId, account.identityId, DELETION_GRACE_DAYS, givesUp])).rows[0]!;
      await this.audit(client, account, 'account.deletion_requested', { dueAt: iso(saved.due_at), ...(givesUp ? { givesUpCredit: true, balanceMinor: held?.balanceMinor ?? 0 } : {}) });
      if (page) {
        // In the same transaction, so both carry the same time: that is how keeping the page knows that closing hid it.
        if (!found.deactivated_at) {
          await client.query("UPDATE accounts SET deactivated_at=now(),deactivated_by='owner',deactivation_reason=NULL,deactivated_profile_status=profile_status,profile_status='hidden' WHERE id=$1", [account.accountId]);
          await hidePublic(client, account.accountId);
        }
        await tellTeam(client, account.accountId, account.identityId, 'closing', `${found.display_name}’s page will be closed`,
          `An owner is closing it. Nobody else can see it now, and it is removed on ${new Date(saved.due_at).toUTCString().slice(0, 16)}. Until then an owner can keep it, under Account.`);
        return { deletion: { requestedAt: iso(saved.requested_at)!, dueAt: iso(saved.due_at)!, givesUpCredit: givesUp } };
      }
      await client.query(`INSERT INTO notifications(id,account_id,event_key,kind,title,body,post_id) VALUES($1,$2,$3,'account',$4,$5,NULL) ON CONFLICT(event_key) DO NOTHING`,
        [randomUUID(), account.accountId, `account-deletion:${account.accountId}:${new Date(saved.requested_at).getTime()}`, 'Your account will be deleted',
          `Your Matlao posts, media and profile will be removed on ${new Date(saved.due_at).toUTCString().slice(0, 16)}. You can cancel from Account and settings until then. Your AccessLobby account and other apps are not affected.`]);
      return { deletion: { requestedAt: iso(saved.requested_at)!, dueAt: iso(saved.due_at)!, givesUpCredit: givesUp } };
    });
  }

  async cancelDeletion(account: ActingAccount) {
    return this.db.transaction(async (client) => {
      // The request first and the account after it, as in purgeDueAccounts: whoever comes second then sees what the first one did.
      await client.query('SELECT 1 FROM account_deletions WHERE account_id=$1 AND cancelled_at IS NULL AND completed_at IS NULL FOR UPDATE', [account.accountId]);
      const found = (await client.query<{ kind: string; display_name: string }>('SELECT kind,display_name FROM accounts WHERE id=$1 FOR UPDATE', [account.accountId])).rows[0];
      const page = found?.kind === 'organization';
      if (page && !await this.isOwner(client, account)) throw new ForbiddenException('Only an owner of the organisation can keep its page.');
      const cancelled = await client.query<{ hid: boolean }>(`UPDATE account_deletions d SET cancelled_at=now() FROM accounts a WHERE d.account_id=$1 AND a.id=d.account_id AND d.cancelled_at IS NULL AND d.completed_at IS NULL
        RETURNING coalesce(a.deactivated_by='owner' AND a.deactivated_at=d.requested_at,false) AS hid`, [account.accountId]);
      if (!cancelled.rows.length) throw new ConflictException('There is no deletion to cancel.');
      if (page) {
        // A page its owner had hidden before stays hidden.
        if (cancelled.rows[0]!.hid) await restoreAccount(client, account.accountId);
        await tellTeam(client, account.accountId, account.identityId, 'kept', `${found.display_name}’s page stays`, 'An owner decided to keep it.');
      }
      await this.audit(client, account, 'account.deletion_cancelled', {});
      return { deletion: null };
    });
  }

  private async audit(client: SqlClient, account: ActingAccount, action: string, metadata: Record<string, unknown>) {
    await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
      [randomUUID(), account.identityId, account.accountId, action, account.accountId, JSON.stringify(metadata)]);
  }
}

/** Tells everybody in an organisation's team, on their own profile, what happened to its page (M-244). */
async function tellTeam(client: Pick<SqlClient, 'query'>, pageId: string, except: string | null, what: 'closing' | 'kept' | 'closed' | 'not-closed', title: string, body: string) {
  await client.query(`INSERT INTO notifications(id,account_id,event_key,kind,title,body)
    SELECT gen_random_uuid(),i.account_id,'organization-'||$3::text||':'||$1::uuid::text||':'||i.id::text||':'||extract(epoch FROM now())::text,'account',$4,$5
    FROM account_memberships m JOIN identities i ON i.id=m.identity_id WHERE m.account_id=$1::uuid AND i.id IS DISTINCT FROM $2::uuid ON CONFLICT (event_key) DO NOTHING`, [pageId, except, what, title, body]);
}

export type StoredKey = { Key: string; VersionId?: string };

/**
 * The worker removes accounts whose 30 days have passed (M-063). Content is removed the
 * way the owner would remove it (posts, comments and library files become 'deleted' and
 * stored files are erased); social links go; the profile becomes "Deleted account".
 * Records other people and staff rely on stay: enquiry messages, reports, moderation,
 * billing, paid shop orders, campaign ledgers and audit history; shop and Promote
 * activity is closed by closeCommerce (M-079), bookings, Ads and Data & Intelligence by
 * closeBookingsAndPlans (EA-054). Returns the storage keys to erase after commit.
 *
 * `again` names one account that was already deleted once, before the database was put back from
 * an older backup (M-166). Its wallet was empty then, so what the old copy shows does not stop it.
 * If the member had given up what was left (M-177), that booking was lost with the newer database, so
 * what this copy holds is booked out again (M-203), whatever the setting says now: it already happened.
 */
export async function purgeDueAccounts(db: { transaction<T>(fn: (client: SqlClient) => Promise<T>): Promise<T>; query: SqlClient['query'] }, limit = 5, again?: { accountId: string; gaveUpCredit: boolean }) {
  const due = again ? [{ account_id: again.accountId }] : (await db.query<{ account_id: string }>(
    'SELECT account_id FROM account_deletions WHERE cancelled_at IS NULL AND completed_at IS NULL AND due_at<=now() ORDER BY due_at LIMIT $1', [limit])).rows;
  const done: { accountId: string; keys: StoredKey[] }[] = [];
  for (const { account_id: id } of due) {
    const keys = await db.transaction(async (client) => {
      const still = await client.query<{ id: string; gives_up_credit: boolean }>('SELECT id,gives_up_credit FROM account_deletions WHERE account_id=$1 AND cancelled_at IS NULL AND completed_at IS NULL AND (due_at<=now() OR $2) FOR UPDATE', [id, Boolean(again)]);
      if (!still.rows.length) return null;
      // M-244: nobody joins the team, or gives the organisation another page, while its page goes.
      const team = (await client.query<{ id: string | null }>('SELECT accesslobby_organization_id AS id FROM accounts WHERE id=$1', [id])).rows[0]?.id;
      if (team) await lockTeam(client, team);
      // The seller's payout row before anything else: the order in which a payment is recorded and a
      // booking is confirmed. The other way round, PostgreSQL would have to stop one of the two.
      await client.query('SELECT 1 FROM booking_payouts WHERE account_id=$1 FOR UPDATE', [id]);
      // M-100: money arrived in the wallet after the request (for example a campaign credit).
      // The account is deactivated instead of deleted, and the member is told why.
      const held = again && !again.gaveUpCredit ? null : await walletHeld(client, id);
      // Only while Matlao still allows it: if it was switched off meanwhile, the money stays and so does the account.
      const givesUp = again?.gaveUpCredit || still.rows[0]!.gives_up_credit && (await loadWalletSettings(client)).settings.giveUpToDelete;
      if (held && held.balanceMinor > 0 && givesUp) {
        await walletDebit(client, { accountId: id, kind: 'forfeit', amountMinor: held.balanceMinor, currency: held.currency, referenceType: 'account_deletion', referenceId: still.rows[0]!.id, note: 'Given up with the account' });
      } else if (held && held.balanceMinor > 0) {
        await client.query("UPDATE account_deletions SET cancelled_at=now() WHERE account_id=$1 AND cancelled_at IS NULL AND completed_at IS NULL", [id]);
        await client.query("UPDATE accounts SET deactivated_by=CASE WHEN deactivated_by='moderation' THEN 'moderation' ELSE 'owner' END,deactivated_profile_status=CASE WHEN deactivated_at IS NULL THEN profile_status ELSE deactivated_profile_status END,deactivated_at=coalesce(deactivated_at,now()),profile_status='hidden' WHERE id=$1", [id]);
        await hidePublic(client, id);
        await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,NULL,$2,$3,$4,$5::jsonb)', [randomUUID(), id, 'account.deletion_blocked_by_wallet', id, JSON.stringify({ balanceMinor: held.balanceMinor })]);
        await client.query("INSERT INTO notifications(id,account_id,event_key,kind,title,body) VALUES($1,$2,$3,'account',$4,$5) ON CONFLICT (event_key) DO NOTHING",
          [randomUUID(), id, `account-deactivated-wallet:${id}:${Date.now()}`, 'Your account was deactivated, not deleted',
            `Your wallet holds ${held.currency} ${(held.balanceMinor / 100).toFixed(2)}, so your account can’t be deleted. It is now hidden from everyone. You can still sign in, contact support and use the balance to promote other members’ posts.`]);
        const page = (await client.query<{ display_name: string }>("SELECT display_name FROM accounts WHERE id=$1 AND kind='organization'", [id])).rows[0];
        if (page) await tellTeam(client, id, null, 'not-closed', `${page.display_name}’s page was not closed`, `Its wallet holds ${held.currency} ${(held.balanceMinor / 100).toFixed(2)}. The page stays hidden. An owner can show it again, or spend the money and close it, under Account.`);
        return null;
      }
      await client.query(`UPDATE posts SET status='deleted',deleted_at=now(),version=version+1,narration_transcript=NULL,private_context='',article=NULL,caption='',
        processing_message=NULL,link_token=NULL,updated_at=now() WHERE account_id=$1 AND status<>'deleted'`, [id]);
      await client.query('DELETE FROM comment_mentions WHERE account_id=$1 OR comment_id IN (SELECT id FROM post_comments WHERE account_id=$1)', [id]);
      await client.query("UPDATE post_comments SET status='deleted',body='[deleted]',version=version+1 WHERE account_id=$1 AND status<>'deleted'", [id]);
      // M-146: the reviews this account wrote go too, like its comments.
      await client.query('DELETE FROM offering_reviews WHERE reviewer_account_id=$1', [id]);
      await client.query('DELETE FROM shop_product_reviews WHERE reviewer_account_id=$1', [id]);
      await client.query("UPDATE member_reports SET status='resolved',resolved_by='author_deleted',resolved_at=now() WHERE target_kind='comment' AND status='pending' AND target_id IN (SELECT id FROM post_comments WHERE account_id=$1)", [id]);
      await client.query("UPDATE content_offerings SET status='archived',archived_at=coalesce(archived_at,now()),version=version+1,updated_at=now() WHERE account_id=$1 AND status='active'", [id]);
      await client.query("UPDATE post_attachments SET status='inactive',updated_at=now() WHERE provider_account_id=$1", [id]);
      await client.query('UPDATE collections SET deleted_at=coalesce(deleted_at,now()),link_token=NULL WHERE account_id=$1', [id]);
      await client.query('DELETE FROM post_drafts WHERE account_id=$1', [id]);
      const assets = (await client.query<{ object_key: string | null; original_version_id: string | null; upload_key: string | null; derivative_key: string | null; small_key: string | null; share_key: string | null }>(
        `UPDATE media_assets SET status='deleted',deleted_at=now(),link_token=NULL,updated_at=now() WHERE account_id=$1 AND status<>'deleted'
         RETURNING object_key,original_version_id,upload_key,derivative_key,small_key,share_key`, [id])).rows;
      for (const table of ['post_likes', 'post_saves', 'notifications', 'push_subscriptions', 'notification_settings']) await client.query(`DELETE FROM ${table} WHERE account_id=$1`, [id]);
      await client.query('DELETE FROM account_follows WHERE follower_account_id=$1 OR followee_account_id=$1', [id]);
      await client.query('DELETE FROM account_follow_grace WHERE account_id=$1', [id]);
      // Commerce events (M-074) stay as anonymous counts: only the link to the account is cleared.
      await client.query('UPDATE commerce_events SET account_id=NULL WHERE account_id=$1', [id]);
      // M-125: analytics rows the account made, and rows about its posts and profile, are deleted.
      await client.query('DELETE FROM analytics_events WHERE account_id=$1 OR owner_account_id=$1', [id]);
      // M-134: quick-question answers go with the account.
      await client.query('DELETE FROM survey_answers WHERE account_id=$1', [id]);
      // M-137: messages to Matlao go with the account.
      await client.query('DELETE FROM contact_messages WHERE account_id=$1', [id]);
      // M-146: nobody is left to answer. One staff are deciding this moment is left to them.
      await client.query(`UPDATE moderation_reviews SET status='kept',decided_at=now(),decision_note='The account was deleted.'
        WHERE id IN (SELECT id FROM moderation_reviews WHERE account_id=$1 AND status='pending' FOR UPDATE SKIP LOCKED)`, [id]);
      // M-090: the personal link stops working; sign-up source rows stay as counts for the "Deleted account".
      await client.query('DELETE FROM referral_keys WHERE account_id=$1', [id]);
      await client.query('UPDATE signup_sources SET landing_path=NULL WHERE account_id=$1', [id]);
      const commerce = await closeCommerce(client, id);
      const bookings = await closeBookingsAndPlans(client, id);
      // M-177: and every other text it left, also in what was deleted or archived before.
      await eraseAccountText(client, id);
      // M-109: the handle stays held for 30 days; the person can take it back from a fresh account.
      const freed = (await client.query<{ handle: string | null; owner: string | null; kind: string; display_name: string }>(
        `SELECT a.handle,a.kind,a.display_name,coalesce((SELECT i.id FROM identities i WHERE i.account_id=a.id ORDER BY i.created_at LIMIT 1),
          (SELECT d.requested_by FROM account_deletions d WHERE d.account_id=a.id AND d.cancelled_at IS NULL ORDER BY d.requested_at DESC LIMIT 1)) AS owner FROM accounts a WHERE a.id=$1`, [id])).rows[0];
      if (freed?.handle) await holdHandle(client, freed.handle, { accountId: id, identityId: freed.owner }, 'deleted');
      await client.query("UPDATE accounts SET display_name=$2,handle=NULL,bio='',interests=NULL,whatsapp_number=NULL,asks_open=false,recommendations_open=false,portrait_asset_id=NULL,profile_version=profile_version+1 WHERE id=$1", [id, DELETED_NAME]);
      // M-173: an ask about a look or a person carries the name and the first line of a caption; neither outlives the account.
      await client.query(`UPDATE enquiries SET offering_snapshot=offering_snapshot || jsonb_build_object('name', CASE offering_snapshot->>'kind' WHEN 'look' THEN 'A look' ELSE 'General question' END,
        'owner', jsonb_build_object('id', $1::text, 'displayName', $2::text)) WHERE recipient_account_id=$1::uuid AND offering_snapshot->>'kind' IN ('look','person')`, [id, DELETED_NAME]);
      // Again, now that the handle is gone: a comment written during this purge may have mentioned it.
      await client.query('DELETE FROM comment_mentions WHERE account_id=$1', [id]);
      // M-146: sessions acting for an organisation end, their seat there is free again and its notifications stop.
      await client.query(`UPDATE auth_sessions s SET revoked_at=now() FROM identities i, accounts o
        WHERE s.revoked_at IS NULL AND i.id=s.identity_id AND i.account_id=$1 AND o.id=s.active_account_id AND o.kind='organization'`, [id]);
      for (const table of ['account_memberships', 'push_subscriptions']) await client.query(`DELETE FROM ${table} t USING identities i, accounts o
        WHERE i.id=t.identity_id AND i.account_id=$1 AND o.id=t.account_id AND o.kind='organization'`, [id]);
      // M-238: whoever comes back joins again and is asked again, so the old answer has no use.
      await client.query('UPDATE identities SET age_confirmed_at=NULL WHERE account_id=$1', [id]);
      // M-244: a closed page lets go of its organisation, which can start a new, empty one. Without a seat there, each
      // person's sign-in goes on as themselves at their next request (leaveFreedSeat), so none of them is signed out.
      if (freed?.kind === 'organization') {
        await tellTeam(client, id, null, 'closed', `${freed.display_name}’s page was closed`, 'Its posts, photos and followers are gone. The organisation itself stays in AccessLobby.');
        await client.query('DELETE FROM account_memberships WHERE account_id=$1', [id]);
        await client.query('UPDATE accounts SET accesslobby_organization_id=NULL,organization_type=NULL,organization_business_category=NULL,organization_type_set_at=NULL WHERE id=$1', [id]);
      }
      // End every Matlao session on the account; AccessLobby and other apps are not affected.
      else await client.query('UPDATE auth_sessions SET revoked_at=now() WHERE active_account_id=$1 AND revoked_at IS NULL', [id]);
      await client.query('UPDATE account_deletions SET completed_at=now() WHERE account_id=$1 AND cancelled_at IS NULL AND completed_at IS NULL', [id]);
      await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,NULL,$2,$3,$4,$5::jsonb)',
        [randomUUID(), id, 'account.deleted_after_grace', id, JSON.stringify({ files: assets.length, ...commerce, ...bookings })]);
      return assets.flatMap((a) => [
        ...(a.object_key ? [{ Key: a.object_key, ...(a.original_version_id ? { VersionId: a.original_version_id } : {}) }] : []),
        ...[a.upload_key, a.derivative_key, a.small_key, a.share_key].filter((k): k is string => Boolean(k)).map((Key) => ({ Key })),
      ]);
    });
    if (keys) done.push({ accountId: id, keys });
  }
  return done;
}

const ACCOUNT_GONE = 'The account that paid for this campaign was deleted.';
const CREATOR_GONE = 'The post was removed because its creator deleted their account.';

/**
 * Shop and Promote records of an account being purged (M-079). The account row stays
 * (M-064), so nothing here can break a foreign key; the aim is to keep every financial
 * record the business must keep while ending what should not go on:
 * - the bag is emptied and saved addresses go; unpaid orders are cancelled (a late payment then goes to staff
 *   review, as for any cancelled order); paid orders stay for fulfilment, refunds and
 *   accounting, and so does a MoMo payment already sent for checking (M-151); the area,
 *   address and phone of finished orders are cleared (a pickup keeps only the desk);
 * - campaigns the account paid for, and campaigns promoting its (now removed) posts, stop:
 *   unpaid ones are cancelled, ones in review are declined (another payer is credited in their wallet, M-100), and
 *   running ones end now and settle automatically with what they delivered; no refund (M-058, M-099).
 *   Ledger and impression rows stay; impressions lose their link to the account as viewer;
 * - "let others promote my posts" is switched off. An account holding wallet money is never
 *   purged: it is deactivated instead (M-100).
 * Campaigns waiting for staff (needs_review) are left to staff.
 */
async function closeCommerce(client: SqlClient, id: string) {
  await client.query('DELETE FROM shop_bag_items WHERE account_id=$1', [id]);
  await client.query('DELETE FROM shop_saves WHERE account_id=$1', [id]);
  await client.query('DELETE FROM shop_places WHERE account_id=$1', [id]);
  await client.query('DELETE FROM shop_purchasing_shares WHERE request_id IN (SELECT id FROM shop_requests WHERE account_id=$1)', [id]);
  await client.query('DELETE FROM shop_requests WHERE account_id=$1', [id]);
  const cancelledOrders = await client.query(`UPDATE shop_orders SET stage='cancelled',note='Cancelled before payment because the account was deleted.',version=version+1,updated_at=now()
    WHERE account_id=$1 AND stage='awaiting-payment' AND goods_paid_at IS NULL AND momo_submitted_at IS NULL RETURNING id`, [id]);
  await client.query(`UPDATE shop_orders SET area=CASE WHEN method='delivery' THEN '' ELSE area END,delivery_address=NULL,contact_phone=NULL,contact_whatsapp=NULL WHERE account_id=$1 AND ((method='delivery' AND area<>'') OR delivery_address IS NOT NULL OR contact_phone IS NOT NULL OR contact_whatsapp IS NOT NULL) AND stage IN ('dispatched','collected','refunded','cancelled')`, [id]);
  await client.query('DELETE FROM shop_order_emails WHERE order_id IN (SELECT id FROM shop_orders WHERE account_id=$1) OR identity_id IN (SELECT id FROM identities WHERE account_id=$1)', [id]);
  await client.query('UPDATE accounts SET allow_promotion=false WHERE id=$1', [id]);
  await client.query('UPDATE promotion_impressions SET viewer_account_id=NULL WHERE viewer_account_id=$1', [id]);

  type Row = { id: string; payer_account_id: string; status: string; currency: string; budget_minor: string; simulated: boolean; paid_at: Date | null; ends_at: Date | null };
  const rows = (await client.query<Row>(
    `SELECT id,payer_account_id,status,currency,budget_minor::text,simulated,paid_at,ends_at FROM promotion_campaigns
      WHERE (payer_account_id=$1 OR creator_account_id=$1) AND status IN ('draft','awaiting_payment','in_review','active') FOR UPDATE`, [id])).rows;
  const campaigns = { cancelled: 0, declined: 0, ended: 0 };
  for (const row of rows) {
    const reason = row.payer_account_id === id ? ACCOUNT_GONE : CREATOR_GONE;
    let to: string;
    if (row.status === 'draft' || row.status === 'awaiting_payment') {
      await client.query("UPDATE promotion_campaigns SET status='cancelled',decision_reason=$2,version=version+1,updated_at=now() WHERE id=$1", [row.id, reason]);
      to = 'cancelled'; campaigns.cancelled++;
    } else if (row.status === 'in_review') {
      // As a staff decline (M-100): another payer's paid campaign is credited in full to their
      // wallet. The deleted account's own payment is not refunded; its wallet is emptied below.
      const credit = row.paid_at !== null && row.payer_account_id !== id;
      await client.query(`UPDATE promotion_campaigns SET status='declined',reviewed_at=now(),decision_reason=$2,
          refund_minor=CASE WHEN $3 THEN budget_minor ELSE NULL END,refund_reason='declined',
          refund_status=CASE WHEN $3 THEN 'credited' ELSE 'none' END,
          refunded_at=CASE WHEN $3 THEN now() ELSE NULL END,version=version+1,updated_at=now() WHERE id=$1`, [row.id, reason, credit]);
      if (credit) await walletCredit(client, { accountId: row.payer_account_id, kind: 'campaign_credit', amountMinor: Number(row.budget_minor), currency: row.currency, referenceType: 'promotion_campaign', referenceId: row.id, simulated: row.simulated, note: 'The promoted post was removed' });
      to = 'declined'; campaigns.declined++;
    } else {
      // Delivery stops now; the worker settles it once the attribution window closes.
      await client.query("UPDATE promotion_campaigns SET status='ended',ends_at=least(ends_at,now()),ended_at=now(),decision_reason=$2,version=version+1,updated_at=now() WHERE id=$1", [row.id, reason]);
      to = 'ended'; campaigns.ended++;
    }
    await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,NULL,$2,$3,$4,$5::jsonb)',
      [randomUUID(), row.payer_account_id, 'promotion.stopped_account_deleted', row.id, JSON.stringify({ from: row.status, to, deletedAccount: id, plannedEnd: row.ends_at ? new Date(row.ends_at).toISOString() : null })]);
    if (row.payer_account_id !== id) {
      const refund = to === 'declined' ? ' Your full payment is added to your Matlao wallet.' : to === 'ended' ? ' It will be settled with what it delivered, and any unspent budget is added to your Matlao wallet.' : '';
      await client.query("INSERT INTO notifications(id,account_id,event_key,kind,title,body) VALUES($1,$2,$3,'promotion',$4,$5) ON CONFLICT (event_key) DO NOTHING",
        [randomUUID(), row.payer_account_id, `promotion:creator-deleted:${row.id}`, 'Campaign stopped', CREATOR_GONE + refund]);
    }
  }
  return { cancelledOrders: cancelledOrders.rows.length, campaigns };
}

const SPONSOR_GONE = 'The account that paid for this sponsorship was deleted.';
const SPONSOR_NOT_CREDITED = 'Not credited: the sponsor deleted their account (no wallet to credit).';
const BOOKING_CLIENT_GONE = 'The client deleted their Matlao account.';
const BOOKING_SELLER_GONE = 'The seller closed their Matlao account.';
const BLANK_BILL_TO = JSON.stringify({ name: '', organisation: '', address: '', taxId: '', email: '' });

/**
 * Bookings, Ads and Data & Intelligence of an account being purged (EA-054). As in
 * closeCommerce, money records stay with their amounts (the account row stays as "Deleted
 * account", M-064) while personal details go and nothing open is left hanging:
 * - bookings as client: unpaid ones expire; paid ones not yet held are cancelled by the client
 *   (the fee is kept, as for any client cancellation) and the seller is told; the client's note
 *   is cleared on every booking (a report note stays while staff decide it);
 * - bookings as seller: unpaid ones expire; paid ones not yet held are cancelled by the seller,
 *   the client is told and the worker refunds the fee in full; the payout details (business
 *   name, bank, last four digits, booking link) are deleted and booking fees switched off;
 *   unfinished pay-offs to Matlao expire. The seller's balance with Matlao stays for staff;
 * - reported bookings (disputed, needs_review) are left to staff, as campaigns are;
 * - Ads sponsorships: drafts are cancelled, ones in review declined (the deleted account's own
 *   payment is not credited, as for Promote), running ones suspended so delivery stops and the
 *   worker settles them; the sponsor name and headline are cleared; views lose the viewer link;
 * - Data & Intelligence: the plan ends; unpaid invoices are voided and their bill-to cleared;
 *   issued (paid) invoices stay as tax records without the email address.
 */
async function closeBookingsAndPlans(client: SqlClient, id: string) {
  const notifyOther = (accountId: string, key: string, title: string, body: string) =>
    client.query("INSERT INTO notifications(id,account_id,event_key,kind,title,body) VALUES($1,$2,$3,'booking',$4,$5) ON CONFLICT (event_key) DO NOTHING", [randomUUID(), accountId, key, title, body]);
  const auditBooking = (accountId: string, bookingId: string, metadata: Record<string, unknown>) =>
    client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,NULL,$2,$3,$4,$5::jsonb)',
      [randomUUID(), accountId, 'booking.closed_account_deleted', bookingId, JSON.stringify({ deletedAccount: id, ...metadata })]);
  type Open = { id: string; client_account_id: string; seller_account_id: string; status: string; offering_snapshot: { name?: string } };
  await client.query("UPDATE bookings SET status='expired',payment_url=NULL,version=version+1,updated_at=now() WHERE (client_account_id=$1 OR seller_account_id=$1) AND status='awaiting_payment' AND paid_at IS NULL", [id]);
  const asClient = (await client.query<Open>(
    `UPDATE bookings SET status='cancelled_by_client',cancel_reason=$2,version=version+1,updated_at=now()
     WHERE client_account_id=$1 AND status IN ('requested','confirmed') RETURNING id,client_account_id,seller_account_id,status,offering_snapshot`, [id, BOOKING_CLIENT_GONE])).rows;
  for (const row of asClient) {
    await notifyOther(row.seller_account_id, `booking:cancelled_by_client:${row.id}`, 'Booking cancelled', `${row.offering_snapshot.name ?? 'A booking'} is cancelled: ${BOOKING_CLIENT_GONE} The booking fee is not refunded.`);
    await auditBooking(row.seller_account_id, row.id, { side: 'client', to: 'cancelled_by_client' });
  }
  const asSeller = (await client.query<Open>(
    `UPDATE bookings SET status='cancelled_by_seller',cancel_reason=$2,refund_status=CASE WHEN paid_at IS NOT NULL AND refund_status='none' THEN 'due' ELSE refund_status END,version=version+1,updated_at=now()
     WHERE seller_account_id=$1 AND status IN ('requested','confirmed')
       -- M-244: a business's visit that took place stays, also when nobody marked it complete.
       AND NOT (status='confirmed' AND ends_at<=now() AND EXISTS(SELECT 1 FROM accounts WHERE id=$1 AND kind='organization'))
     RETURNING id,client_account_id,seller_account_id,status,offering_snapshot`, [id, BOOKING_SELLER_GONE])).rows;
  for (const row of asSeller) {
    await notifyOther(row.client_account_id, `booking:cancelled_by_seller:${row.id}`, 'Booking cancelled', `${row.offering_snapshot.name ?? 'Your booking'} is cancelled: ${BOOKING_SELLER_GONE} Your booking fee will be refunded.`);
    await auditBooking(row.client_account_id, row.id, { side: 'seller', to: 'cancelled_by_seller', refund: 'due' });
  }
  await client.query('UPDATE bookings SET payment_url=NULL WHERE (client_account_id=$1 OR seller_account_id=$1) AND payment_url IS NOT NULL', [id]);
  await client.query("UPDATE bookings SET note='',dispute_note=CASE WHEN status='disputed' THEN dispute_note ELSE NULL END WHERE client_account_id=$1 AND (note<>'' OR dispute_note IS NOT NULL)", [id]);
  await client.query('DELETE FROM booking_payouts WHERE account_id=$1', [id]);
  for (const table of ['booking_teams', 'booking_schedules', 'booking_days_off']) await client.query(`DELETE FROM ${table} WHERE account_id=$1`, [id]);
  await client.query('UPDATE offering_booking_fees f SET enabled=false,updated_at=now() FROM content_offerings o WHERE o.id=f.offering_id AND o.account_id=$1 AND f.enabled', [id]);
  await client.query("UPDATE booking_debt_payments SET status='expired',payment_url=NULL WHERE seller_account_id=$1 AND status='pending'", [id]);

  const ads = { cancelled: 0, declined: 0, suspended: 0 };
  ads.cancelled = (await client.query("UPDATE ad_sponsorships SET status='cancelled',decision_reason=$2,version=version+1,updated_at=now() WHERE payer_account_id=$1 AND status='draft' RETURNING id", [id, SPONSOR_GONE])).rows.length;
  // One rule for the deleted sponsor's own money (as promotion campaigns, M-100; owner to confirm):
  // nothing is credited back, because the account and its wallet are gone. A paid sponsorship in
  // review is declined with credited_minor 0 (not NULL), so it never reads as a staff decline that
  // credited the price; a booked one is stopped (suspended) and the worker settles it with what it
  // delivered and no credit, as for any suspended sponsorship. The amount paid stays on the row.
  ads.declined = (await client.query(`UPDATE ad_sponsorships SET status='declined',reviewed_at=now(),decision_reason=$2,credited_minor=0,note=$3,version=version+1,updated_at=now()
    WHERE payer_account_id=$1 AND status='in_review' RETURNING id`, [id, SPONSOR_GONE, SPONSOR_NOT_CREDITED])).rows.length;
  ads.suspended = (await client.query("UPDATE ad_sponsorships SET status='suspended',decision_reason=$2,note=$3,version=version+1,updated_at=now() WHERE payer_account_id=$1 AND status='active' RETURNING id", [id, SPONSOR_GONE, SPONSOR_NOT_CREDITED])).rows.length;
  await client.query("UPDATE ad_sponsorships SET sponsor_name=$2,headline='',updated_at=now() WHERE payer_account_id=$1", [id, DELETED_NAME]);
  await client.query('UPDATE ad_sponsor_views SET viewer_account_id=NULL WHERE viewer_account_id=$1', [id]);

  await client.query('DELETE FROM intel_subscriptions WHERE account_id=$1', [id]);
  const voided = (await client.query("UPDATE intel_invoices SET status='void',note='Account deleted.',payment_url=NULL,bill_to=$2::jsonb,updated_at=now() WHERE account_id=$1 AND status IN ('open','awaiting_payment') RETURNING id", [id, BLANK_BILL_TO])).rows.length;
  await client.query("UPDATE intel_invoices SET bill_to=jsonb_set(bill_to,'{email}','\"\"'::jsonb) WHERE account_id=$1 AND bill_to ? 'email'", [id]);
  await client.query('UPDATE intel_invoices SET payment_url=NULL WHERE account_id=$1 AND payment_url IS NOT NULL', [id]);
  return { bookings: { asClient: asClient.length, asSeller: asSeller.length }, ads, intelInvoicesVoided: voided };
}

/**
 * Hides an account's public side (M-100): public posts become private (marked, so they can be
 * restored), active products and services pause, and "let others promote my posts" is off.
 */
export async function hidePublic(client: Pick<SqlClient, 'query'>, accountId: string): Promise<number> {
  const hidden = await hidePosts(client, accountId);
  await client.query('UPDATE accounts SET allow_promotion=false WHERE id=$1', [accountId]);
  return hidden;
}

/** Makes public posts private, marked so that restoreAccount brings back exactly these. */
export async function hidePosts(client: Pick<SqlClient, 'query'>, accountId: string): Promise<number> {
  const hidden = await client.query("UPDATE posts SET visibility='private',hidden_by_deactivation=true,version=version+1,updated_at=now() WHERE account_id=$1 AND visibility='public' AND status<>'deleted' RETURNING id", [accountId]);
  return hidden.rows.length;
}

/** Undoes a deactivation: exactly what hidePublic changed, and the profile's earlier state. */
export async function restoreAccount(client: Pick<SqlClient, 'query'>, accountId: string): Promise<number> {
  // Suspended in AccessLobby too (M-149): Matlao's part ends, and the account stays hidden until AccessLobby admits the person.
  const held = await client.query("UPDATE accounts SET deactivated_by='accesslobby',deactivated_at=accesslobby_suspended_at,deactivation_reason=NULL WHERE id=$1 AND accesslobby_suspended_at IS NOT NULL RETURNING id", [accountId]);
  if (held.rows.length) return 0;
  // An owner is closing this page (M-244): it stays hidden, by the closing again, so that keeping it shows it.
  const closing = await client.query(`UPDATE accounts a SET deactivated_by='owner',deactivated_at=d.requested_at,deactivation_reason=NULL FROM account_deletions d
    WHERE a.id=$1 AND a.kind='organization' AND d.account_id=a.id AND d.cancelled_at IS NULL AND d.completed_at IS NULL RETURNING a.id`, [accountId]);
  if (closing.rows.length) return 0;
  // A profile staff hid separately stays hidden: only the deactivation is undone.
  await client.query(`UPDATE accounts SET profile_status=CASE WHEN profile_flagged_at IS NOT NULL THEN profile_status ELSE coalesce(deactivated_profile_status,'visible') END,
      deactivated_at=NULL,deactivated_by=NULL,deactivation_reason=NULL,deactivated_profile_status=NULL WHERE id=$1`, [accountId]);
  const shown = await client.query("UPDATE posts SET visibility='public',hidden_by_deactivation=false,version=version+1,updated_at=now() WHERE account_id=$1 AND hidden_by_deactivation=true AND visibility='private' AND status<>'deleted' RETURNING id", [accountId]);
  for (const post of shown.rows) await tellRecommended(client, { postId: post.id as string });
  await client.query('UPDATE posts SET hidden_by_deactivation=false WHERE account_id=$1 AND hidden_by_deactivation=true', [accountId]);
  return shown.rows.length;
}
