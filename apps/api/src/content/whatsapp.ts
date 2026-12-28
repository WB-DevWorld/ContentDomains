import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { SqlClient } from '../database.js';

// M-178: a member's WhatsApp number. Private: only the member reads it here. The shop gets one with
// an order, and a client who paid a seller's booking fee gets that seller's through the booking.

/** A WhatsApp number as digits with its country code. Without + or 00 only a Ghana number is taken:
 * 024 123 4567, the same without its 0, or 233…. Any other could be read as the wrong country. */
export function parseWhatsapp(value: unknown, whose = 'your'): string | null {
  if (value === null || value === undefined || value === '') return null;
  const problem = new BadRequestException(`Enter ${whose} WhatsApp number like 024 123 4567, or with its country code like +44 7700 900123.`);
  if (typeof value !== 'string' || value.length > 40) throw problem;
  const text = value.trim().replace(/[\s().-]/g, '');
  if (!text) return null;
  if (!/^\+?\d+$/.test(text)) throw problem;
  const digits = text.startsWith('+') ? text.slice(1) : text.startsWith('00') ? text.slice(2) : text.startsWith('0') ? '233' + text.slice(1)
    : /^[235]\d{8}$/.test(text) ? '233' + text : text.startsWith('233') ? text : '';
  if (!/^[1-9]\d{7,14}$/.test(digits) || (digits.startsWith('233') && !/^233[1-9]\d{8}$/.test(digits))) throw problem;
  return digits;
}

type Db = Pick<SqlClient, 'query'>;

/** Someone who may only look at an organisation's account does not get its number, here or in the download. */
export async function onlyLooks(db: Db, account: { identityId: string; accountId: string }): Promise<boolean> {
  return (await db.query<{ role: string }>('SELECT role FROM account_memberships WHERE identity_id=$1 AND account_id=$2', [account.identityId, account.accountId])).rows[0]?.role === 'viewer';
}

/** GET /api/me/whatsapp. */
export async function readWhatsapp(db: Db, account: { identityId: string; accountId: string }): Promise<{ number: string | null }> {
  if (await onlyLooks(db, account)) throw new ForbiddenException('Only an owner or editor can see this number.');
  const row = (await db.query<{ whatsapp_number: string | null }>('SELECT whatsapp_number FROM accounts WHERE id=$1', [account.accountId])).rows[0];
  if (!row) throw new NotFoundException('Account not found.');
  return { number: row.whatsapp_number };
}

/** PUT /api/me/whatsapp {number}: null or an empty text removes it. */
export async function saveWhatsapp(db: Db, accountId: string, value: unknown): Promise<{ number: string | null }> {
  const number = parseWhatsapp(value && typeof value === 'object' ? (value as Record<string, unknown>).number : undefined);
  const saved = await db.query('UPDATE accounts SET whatsapp_number=$2 WHERE id=$1 AND managed IS NOT TRUE RETURNING id', [accountId, number]);
  if (!saved.rows.length) throw new ForbiddenException('Matlao-managed accounts have no WhatsApp number.');
  return { number };
}
