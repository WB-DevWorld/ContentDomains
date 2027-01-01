import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { SqlClient } from '../database.js';
import { uuidInput } from './content.policy.js';
import { accountCountry, onlyLooks, parseWhatsapp } from './whatsapp.js';

// M-216: the people a member invited on WhatsApp. They may not be on Matlao and did not give Matlao
// their number themselves, so only the account that saved them reads them, and Matlao never writes to them.

export const CONTACTS_MAX = 500;
const PAGE = 30;
const NAME_MAX = 80;

type Db = Pick<SqlClient, 'query'>;
type Actor = { identityId: string; accountId: string };
type Row = { id: string; name: string; whatsapp_number: string; last_invited_at: Date | string; code: string | null };
export type Contact = { id: string; name: string; number: string; lastInvitedAt: string; code: string | null };

const view = (row: Row): Contact => ({ id: row.id, name: row.name, number: row.whatsapp_number, lastInvitedAt: new Date(row.last_invited_at).toISOString(), code: row.code });
/** Only while nobody has joined with it: who joined is that person's own business. */
const OPEN_CODE = '(SELECT i.code FROM unnest(k.invite_codes) WITH ORDINALITY sent(code,n) JOIN invite_codes i ON i.code=sent.code WHERE i.used_at IS NULL AND i.revoked_at IS NULL ORDER BY sent.n LIMIT 1)';
/** What a contact was sent, the new code first, once each and the latest 50. */
const ALL_CODES = '(excluded.invite_codes || array_remove(k.invite_codes, excluded.invite_codes[1]))[1:50]';

export function contactName(value: unknown): string {
  const name = typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim() : '';
  if (!name || Array.from(name).length > NAME_MAX) throw new BadRequestException(`Enter the person’s name, up to ${NAME_MAX} characters.`);
  return name;
}

async function mayUse(db: Db, account: Actor) {
  if (await onlyLooks(db, account)) throw new ForbiddenException('Only an owner or editor can use this account’s contacts.');
}

/** GET /api/me/contacts?after=<id>: the latest invited first, 30 at a time. */
export async function listContacts(db: Db, account: Actor, query: Record<string, unknown>): Promise<{ contacts: Contact[]; next: string | null }> {
  await mayUse(db, account);
  const after = query.after === undefined ? null : uuidInput(query.after, 'Contact');
  const rows = (await db.query<Row>(
    `SELECT k.id,k.name,k.whatsapp_number,k.last_invited_at,${OPEN_CODE} AS code FROM account_contacts k
      WHERE k.account_id=$1 AND ($2::uuid IS NULL OR (k.last_invited_at,k.id)<(SELECT a.last_invited_at,a.id FROM account_contacts a WHERE a.id=$2 AND a.account_id=$1))
      ORDER BY k.last_invited_at DESC,k.id DESC LIMIT ${PAGE + 1}`, [account.accountId, after])).rows;
  return { contacts: rows.slice(0, PAGE).map(view), next: rows.length > PAGE ? rows[PAGE - 1]!.id : null };
}

/**
 * POST /api/me/contacts {name, number, code?}: somebody was just invited. The same number again
 * renews that contact with the name typed last. A code that is not the caller's to give is left out.
 */
export async function saveContact(db: Db, account: Actor, value: unknown): Promise<Contact> {
  await mayUse(db, account);
  const body = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const name = contactName(body.name);
  const number = parseWhatsapp(body.number, 'the person’s', await accountCountry(db, account.accountId));
  if (!number) throw new BadRequestException('Enter the person’s WhatsApp number.');
  const code = typeof body.code === 'string' && /^[A-Z2-9]{10}$/.test(body.code) ? body.code : null;
  const known = (await db.query<{ managed: boolean; saved: boolean; full: boolean }>(
    `SELECT a.managed IS TRUE AS managed,EXISTS(SELECT 1 FROM account_contacts k WHERE k.account_id=a.id AND k.whatsapp_number=$2) AS saved,
            (SELECT count(*) FROM account_contacts k WHERE k.account_id=a.id)>=${CONTACTS_MAX} AS full FROM accounts a WHERE a.id=$1`, [account.accountId, number])).rows[0];
  if (!known || known.managed) throw new ForbiddenException('Matlao-managed accounts have no contacts.');
  if (known.full && !known.saved) throw new ConflictException(`You have ${CONTACTS_MAX} contacts, which is the most. Remove one to save another.`);
  const row = (await db.query<Row>(
    `INSERT INTO account_contacts AS k (id,account_id,name,whatsapp_number,invite_codes)
     VALUES($1,$2,$3,$4,ARRAY(SELECT i.code FROM invite_codes i WHERE i.code=$5 AND i.used_at IS NULL AND i.revoked_at IS NULL
       AND (i.inviter_identity_id=$6 OR EXISTS(SELECT 1 FROM staff_roles s WHERE s.identity_id=$6 AND s.role='admin'))))
     ON CONFLICT (account_id,whatsapp_number) DO UPDATE SET name=excluded.name,last_invited_at=now(),invite_codes=CASE WHEN cardinality(excluded.invite_codes)=0 THEN k.invite_codes ELSE ${ALL_CODES} END
     RETURNING k.id,k.name,k.whatsapp_number,k.last_invited_at,${OPEN_CODE} AS code`, [randomUUID(), account.accountId, name, number, code, account.identityId])).rows[0]!;
  return view(row);
}

/** DELETE /api/me/contacts/:id. Removing one that is already gone is fine. */
export async function removeContact(db: Db, account: Actor, id: unknown): Promise<{ removed: true }> {
  await mayUse(db, account);
  await db.query('DELETE FROM account_contacts WHERE id=$1 AND account_id=$2', [uuidInput(id, 'Contact'), account.accountId]);
  return { removed: true };
}
