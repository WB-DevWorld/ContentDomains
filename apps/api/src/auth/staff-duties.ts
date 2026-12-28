import { ForbiddenException } from '@nestjs/common';
import type { SqlClient } from '../database.js';

/**
 * Which staff roles may do which money, campaign and shop work (M-146). An admin may do all of
 * it. Anything not listed here, such as prices, switches, balances and roles, stays with admins;
 * review, moderation and the whole Contact inbox stay with moderators (admin.service.ts, contact.ts). The app cannot grant a role:
 * the owner decides who holds one and an operator records it (scripts/grant-review-role.mjs).
 */
const DUTIES = {
  'revenue.view': ['finance'],
  'wallet.view': ['finance'],
  'bookings.view': ['moderator', 'finance'],
  /** Ask Paystack about a payment, or send a failed refund again. */
  'bookings.refunds': ['moderator', 'finance'],
  /** Decide a no-show report. */
  'bookings.decide': ['moderator'],
  /** Record a refund that was made by hand. */
  'bookings.mark-refunded': ['finance'],
  'promotions.view': ['moderator', 'campaigns', 'finance'],
  'promotions.review': ['moderator', 'campaigns'],
  /** Settle a campaign, or ask about its refund. */
  'promotions.settle': ['finance'],
  'ads.review': ['moderator', 'campaigns'],
  /** Orders and hidden products. */
  'shop.orders': ['shop'],
  /** Read and answer Contact messages about a shop order or booking, and no other topic (M-215). */
  'contact.orders': ['shop'],
  /** Say by hand that a real order's money went back. */
  'shop.mark-refunded': [],
} as const satisfies Record<string, readonly string[]>;
export type StaffDuty = keyof typeof DUTIES;

const covers = (roles: readonly string[], duty: StaffDuty) => roles.includes('admin') || (DUTIES[duty] as readonly string[]).some(role => roles.includes(role));

/** The duties a person with these roles holds; the pages use it to show only what will work. */
export const dutiesOf = (roles: readonly string[]) => (Object.keys(DUTIES) as StaffDuty[]).filter(duty => covers(roles, duty));

/** Checked on every request, never cached, so removing a role takes effect at once. */
export async function requireDuty(client: Pick<SqlClient, 'query'>, identityId: string, duty: StaffDuty) {
  const roles = (await client.query<{ role: string }>('SELECT role FROM staff_roles WHERE identity_id=$1', [identityId])).rows.map(row => row.role);
  if (!covers(roles, duty)) throw new ForbiddenException('Your Matlao staff role doesn’t cover this. Ask an admin.');
}
