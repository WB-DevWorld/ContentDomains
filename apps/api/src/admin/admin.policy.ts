import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { SqlClient } from '../database.js';

export function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new BadRequestException('A JSON object is required.');
  return value as Record<string, unknown>;
}

export function reviewText(value: unknown, label: string, maximum: number, required = true): string {
  if ((value === undefined || value === null) && !required) return '';
  if (typeof value !== 'string') throw new BadRequestException(`${label} must be plain text.`);
  const text = value.replace(/\r\n?/g, '\n').trim();
  if ((required && !text) || text.length > maximum || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(text)) {
    throw new BadRequestException(`${label} must contain ${required ? '1' : '0'}–${maximum} characters.`);
  }
  if (/<\/?[a-z!][^>]*>/iu.test(text)) throw new BadRequestException(`${label} must be plain text, without HTML.`);
  return text;
}

export function reviewVersion(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) throw new BadRequestException('Provide the current post version.');
  return value;
}

export function reviewId(value: unknown, label: string): string {
  if (typeof value !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value)) {
    throw new BadRequestException(`${label} must be a valid identifier.`);
  }
  return value.toLowerCase();
}

export function articleWordCount(text: string): number {
  const segmenter = new Intl.Segmenter(undefined, { granularity: 'word' });
  let count = 0;
  for (const segment of segmenter.segment(text)) if (segment.isWordLike) count++;
  return count;
}

export function parseReview(value: unknown) {
  const body = record(value);
  const version = reviewVersion(body.version);
  if (body.factsChecked !== true || body.rightsReviewed !== true || body.transcriptChecked !== true) {
    throw new BadRequestException('A reviewer must explicitly confirm source grounding, publication rights and transcript accuracy.');
  }
  const transcript = reviewText(body.transcript, 'Transcript', 50000);
  const article = reviewText(body.article, 'Article', 50000);
  const wordCount = articleWordCount(article);
  if (wordCount < 300) throw new BadRequestException('The reviewed article needs at least 300 useful words supported by the source. Request more detail instead of padding or inventing information.');
  return { version, transcript, article, wordCount };
}

/**
 * Nobody lifts a decision about themselves (M-193): not on their own account, nor on one they belong
 * to. Curated accounts are Matlao's own and are run by staff, so they are left out. The same person
 * rule as for reviews (admin/content-reviews.ts).
 */
export async function refuseOwnCase(client: Pick<SqlClient, 'query'>, identityId: string, accountId: string) {
  const yours = await client.query(
    `SELECT 1 FROM accounts a WHERE a.id=$2 AND NOT coalesce(a.managed,false)
       AND (EXISTS(SELECT 1 FROM identities s WHERE s.id=$1 AND s.account_id=a.id) OR EXISTS(SELECT 1 FROM account_memberships s WHERE s.identity_id=$1 AND s.account_id=a.id))`, [identityId, accountId]);
  if (yours.rows.length) throw new ForbiddenException('This is about your own content, or an account you belong to, so another staff member has to decide it.');
}

/** Only an admin deactivates or restores the account of someone on staff (M-193). */
export async function refuseStaffAccount(client: Pick<SqlClient, 'query'>, identityId: string, accountId: string) {
  const admin = await client.query("SELECT 1 FROM staff_roles WHERE identity_id=$1 AND role='admin'", [identityId]);
  if (admin.rows.length) return;
  const staff = await client.query('SELECT 1 FROM identities i JOIN staff_roles r ON r.identity_id=i.id WHERE i.account_id=$1 LIMIT 1', [accountId]);
  if (staff.rows.length) throw new ForbiddenException('This person works for Matlao, so an admin has to decide it.');
}
