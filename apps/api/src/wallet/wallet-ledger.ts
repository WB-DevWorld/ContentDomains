import { BadRequestException, ConflictException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { SqlClient } from '../database.js';

// Matlao wallet (M-100). A closed credit balance: it pays for plans and Promote only, cannot
// be withdrawn, sent to others or spent in the shop, and is not refunded. Every number is
// admin-set under commercial_settings key 'wallet' (owner, M-050). These helpers run inside
// the caller's transaction so a payment and its wallet entry commit together.

export type WalletSettings = {
  enabled: boolean;
  currency: string;
  minimumTopUpMinor: number;
  maximumTopUpMinor: number;
  maximumBalanceMinor: number;
  presetsMinor: number[];
  payPlans: boolean;
  payPromotions: boolean;
  /** M-177: a member may give up the credit left to delete the account. Off until legal advice says yes. */
  giveUpToDelete: boolean;
};

export const DEFAULT_WALLET_SETTINGS: WalletSettings = {
  enabled: true,
  currency: 'GHS',
  minimumTopUpMinor: 500,
  maximumTopUpMinor: 200000,
  maximumBalanceMinor: 500000,
  presetsMinor: [2000, 5000, 10000, 20000],
  payPlans: true,
  payPromotions: true,
  giveUpToDelete: false,
};

export type WalletEntryKind = 'top_up' | 'plan' | 'promotion' | 'campaign_credit' | 'adjustment' | 'forfeit' | 'store_fee' | 'store_fee_refund' | 'extra_seats';

type Query = Pick<SqlClient, 'query'>;

function int(body: Record<string, unknown>, key: string, min: number, max: number): number {
  const value = body[key];
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) throw new BadRequestException(`${key} must be a whole number from ${min} to ${max}.`);
  return value;
}

export function parseWalletSettings(value: unknown): WalletSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new BadRequestException('Wallet settings must be an object.');
  const body = value as Record<string, unknown>;
  for (const key of ['enabled', 'payPlans', 'payPromotions']) if (typeof body[key] !== 'boolean') throw new BadRequestException(`Say whether ${key} is on.`);
  const currency = typeof body.currency === 'string' ? body.currency.trim().toUpperCase() : '';
  if (!/^[A-Z]{3}$/.test(currency)) throw new BadRequestException('Currency must be a three-letter code, for example GHS.');
  const minimumTopUpMinor = int(body, 'minimumTopUpMinor', 100, 10_000_000);
  const maximumTopUpMinor = int(body, 'maximumTopUpMinor', minimumTopUpMinor, 10_000_000);
  const maximumBalanceMinor = int(body, 'maximumBalanceMinor', maximumTopUpMinor, 50_000_000);
  const presets = body.presetsMinor;
  if (!Array.isArray(presets) || presets.length > 6 || presets.some((p) => typeof p !== 'number' || !Number.isSafeInteger(p) || p < minimumTopUpMinor || p > maximumTopUpMinor)) {
    throw new BadRequestException('Give up to six preset amounts between the minimum and maximum top-up.');
  }
  return {
    enabled: body.enabled as boolean, currency, minimumTopUpMinor, maximumTopUpMinor, maximumBalanceMinor,
    presetsMinor: Array.from(new Set(presets as number[])).sort((a, b) => a - b), payPlans: body.payPlans as boolean, payPromotions: body.payPromotions as boolean, giveUpToDelete: body.giveUpToDelete === true,
  };
}

export async function loadWalletSettings(client: Query): Promise<{ settings: WalletSettings; updated: { by: string | null; at: string } | null }> {
  const found = await client.query<{ value: unknown; updated_by: string | null; updated_at: Date | string }>("SELECT value,updated_by,updated_at FROM commercial_settings WHERE key='wallet'").catch(() => ({ rows: [] as { value: unknown; updated_by: string | null; updated_at: Date | string }[] }));
  const row = found.rows[0];
  if (!row) return { settings: DEFAULT_WALLET_SETTINGS, updated: null };
  let settings: WalletSettings;
  try { settings = parseWalletSettings({ ...DEFAULT_WALLET_SETTINGS, ...(typeof row.value === 'string' ? JSON.parse(row.value) : row.value as object) }); }
  catch { settings = DEFAULT_WALLET_SETTINGS; }
  return { settings, updated: row.updated_by === 'migration 0059' ? null : { by: row.updated_by, at: new Date(row.updated_at).toISOString() } };
}

/** The balance, from the ledger. Lock the account row first (SELECT … FOR UPDATE) before spending. */
export async function walletBalance(client: Query, accountId: string): Promise<{ balanceMinor: number; simulatedMinor: number }> {
  const found = await client.query<{ total: string; simulated: string }>(
    'SELECT coalesce(sum(amount_minor),0)::text AS total, coalesce(sum(amount_minor) FILTER (WHERE simulated),0)::text AS simulated FROM wallet_entries WHERE account_id=$1', [accountId]);
  return { balanceMinor: Number(found.rows[0]?.total ?? 0), simulatedMinor: Number(found.rows[0]?.simulated ?? 0) };
}

async function lockAccount(client: Query, accountId: string) {
  const found = await client.query('SELECT id FROM accounts WHERE id=$1 FOR UPDATE', [accountId]);
  if (!found.rows[0]) throw new ConflictException('Account not found.');
}

export type WalletEntryInput = {
  accountId: string; kind: WalletEntryKind; amountMinor: number; currency: string;
  referenceType: string; referenceId: string; simulated: boolean; note?: string | null; createdBy?: string | null;
};

/**
 * Adds money (top-up, campaign credit, staff adjustment). Idempotent per kind and reference:
 * returns false when that entry already exists.
 */
export async function walletCredit(client: Query, input: WalletEntryInput): Promise<boolean> {
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) throw new BadRequestException('A credit must be a positive amount.');
  await lockAccount(client, input.accountId);
  const done = await client.query(
    `INSERT INTO wallet_entries(id,account_id,kind,amount_minor,currency,reference_type,reference_id,simulated,note,created_by)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (kind,reference_type,reference_id) DO NOTHING RETURNING id`,
    [randomUUID(), input.accountId, input.kind, input.amountMinor, input.currency, input.referenceType, input.referenceId, input.simulated, input.note ?? null, input.createdBy ?? null]);
  return done.rows.length > 0;
}

/**
 * Spends from the wallet. Locks the account, refuses when the balance is short, and posts a
 * negative entry once per kind and reference. Returns whether the entry was simulated money
 * (any simulated balance on staging is spent first, so a payment is simulated if it touched it).
 */
export async function walletDebit(client: Query, input: Omit<WalletEntryInput, 'simulated'>): Promise<{ simulated: boolean }> {
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) throw new BadRequestException('A payment must be a positive amount.');
  await lockAccount(client, input.accountId);
  const { balanceMinor, simulatedMinor } = await walletBalance(client, input.accountId);
  if (balanceMinor < input.amountMinor) throw new ConflictException(`Your wallet has ${input.currency} ${formatMinor(balanceMinor)}. Top it up or pay another way.`);
  const simulated = simulatedMinor > 0;
  const done = await client.query(
    `INSERT INTO wallet_entries(id,account_id,kind,amount_minor,currency,reference_type,reference_id,simulated,note,created_by)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (kind,reference_type,reference_id) DO NOTHING RETURNING id`,
    [randomUUID(), input.accountId, input.kind, -input.amountMinor, input.currency, input.referenceType, input.referenceId, simulated, input.note ?? null, input.createdBy ?? null]);
  if (!done.rows.length) throw new ConflictException('This has already been paid from your wallet.');
  return { simulated };
}

export function formatMinor(minor: number): string {
  const sign = minor < 0 ? '-' : '';
  const abs = Math.abs(minor);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}
