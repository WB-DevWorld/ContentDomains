// Every address that deletes something is either behind the person's own check, or here with the reason why not (M-219).
import assert from 'node:assert/strict';
import test from 'node:test';
import { readdir, readFile } from 'node:fs/promises';
import { checkedUntil, lessCareful } from '../dist/auth/deletion-check.js';

const CHECKED = ['collections/:id', 'posts/:id', 'comments/:id', 'me/contacts/:id', 'shop/products/:id/review', 'media/:id'];
const NOT_CHECKED: Record<string, string> = {
  'accounts/:id/follow': 'undone with one press', 'posts/:id/like': 'undone with one press', 'posts/:id/save': 'undone with one press',
  'accounts/:id/block': 'undone with one press', 'shop/saves/:productId': 'undone with one press',
  'posts/:id/attachment': 'the product or service stays; only its place on the post goes',
  'studio/draft': 'unfinished work, also cleared by Studio itself after publishing',
  'me/deletion': 'cancels a deletion', 'me/deactivation': 'opens the account again',
  'billing/invoices/:id': 'cancels an unpaid payment', 'intelligence/invoices/:id': 'cancels an unpaid payment', 'wallet/top-ups/:id': 'cancels an unpaid payment',
  'shop/places/:id': 'takes an address off a list after a second press; orders keep theirs',
  'shop/requests/:id': 'withdraws a request', 'push/subscriptions': 'turns notifications off',
  'auth/organization-seats/:person': 'takes away access', 'auth/sign-ins/:id': 'signs a device out, which must never wait',
  'bookings/schedule': 'turns bookable times off', 'bookings/days-off/:id': 'opens days again', 'bookings/services/:offeringId': 'turns booking of a service off',
};

test('every deletion a member can make asks as often as they chose, or says why not', async () => {
  const root = new URL('../src/', import.meta.url);
  const files = (await readdir(root, { recursive: true })).filter(name => name.endsWith('.ts'));
  const found: string[] = [];
  for (const file of files) {
    const source = await readFile(new URL(file.replaceAll('\\', '/'), root), 'utf8');
    if (!source.includes('@Delete(')) continue;
    const base = /@Controller\('([^']*)'\)/.exec(source)?.[1] ?? '';
    for (const match of source.matchAll(/@Delete\('([^']*)'\)([\s\S]*?)(?=\n\s*(?:@|\/\/|\/\*\*)|\n\}|$)/g)) {
      const path = [base, match[1]].filter(Boolean).join('/');
      // Staff work keeps its own rules: a staff role, and a recent password where it matters (M-045).
      if (path.startsWith('admin/')) continue;
      found.push(path);
      if (path === 'media/:id') assert.match(source, /return this\.auth\.withDeletionCheck\(req,actor=>this\.removeFile\(actor,id\)\)/);
      else assert.equal(match[2]!.includes('withDeletionCheck'), CHECKED.includes(path), path);
    }
  }
  assert.deepEqual(found.sort(), [...CHECKED, ...Object.keys(NOT_CHECKED)].sort());
  assert.match(await readFile(new URL('content/account-data.controller.ts', root), 'utf8'), /withDeletionCheck\(request, actor => this\.data\.requestDeletion\(actor, body\), true\)/);
});

test('a check lasts 24 hours, 7 days or 30 days, and otherwise not at all', () => {
  const at = new Date('2026-12-30T12:00:00Z');
  assert.equal(checkedUntil('every_time', at), null);
  assert.equal(checkedUntil('never', at), null);
  assert.equal(checkedUntil('day', null), null);
  assert.equal(checkedUntil('day', at)!.toISOString(), '2026-12-31T12:00:00.000Z');
  assert.equal(checkedUntil('week', at)!.toISOString(), '2027-01-06T12:00:00.000Z');
  assert.equal(checkedUntil('month', at)!.toISOString(), '2027-01-29T12:00:00.000Z');
  assert.equal(lessCareful('every_time', 'day'), true);
  assert.equal(lessCareful('never', 'month'), false);
});
