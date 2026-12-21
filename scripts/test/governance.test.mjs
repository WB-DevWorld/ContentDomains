// Merge rules (M-138): owner paths wait for the owner; everything else needs a second review.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ownerPaths, protectedChanges, decide, OWNER_LABEL, REVIEW_LABEL } from '../governance/check-approvals.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const patterns = ownerPaths(readFileSync(join(root, '.github', 'CODEOWNERS'), 'utf8'));

test('CODEOWNERS covers migrations, money, sign-in, CI and deployment', () => {
  const sensitive = ['apps/api/migrations/0101_x.sql', 'apps/api/src/billing/paystack.ts', 'apps/api/src/bookings/booking.service.ts',
    'apps/api/src/shop/medusa.ts', 'apps/api/src/auth/auth.service.ts', '.github/workflows/verify.yml', 'ops/compose.yml',
    'scripts/deploy-production.sh', 'ops/migrate-and-grant.mjs', '.github/CODEOWNERS', 'scripts/governance/check-approvals.mjs'];
  assert.deepEqual(protectedChanges(sensitive, patterns), sensitive);
  assert.deepEqual(protectedChanges(['apps/web/src/features/connected/Feed.tsx', 'docs/quality/README.md', 'apps/api/src/content/content.service.ts'], patterns), []);
});

test('owner paths need the owner label; other changes do not', () => {
  const base = { author: 'wbdevworld', patterns };
  assert.equal(decide('owner', { ...base, labels: [], paths: ['apps/web/src/a.tsx'] }).ok, true);
  assert.equal(decide('owner', { ...base, labels: [REVIEW_LABEL], paths: ['apps/api/migrations/0101_x.sql'] }).ok, false);
  assert.equal(decide('owner', { ...base, labels: [OWNER_LABEL], paths: ['apps/api/migrations/0101_x.sql'] }).ok, true);
});

test('every agent change needs the second review; dependency bots are exempt from it but not from owner paths', () => {
  assert.equal(decide('review', { author: 'wbdevworld', labels: [], paths: ['docs/a.md'], patterns }).ok, false);
  assert.equal(decide('review', { author: 'wbdevworld', labels: [REVIEW_LABEL], paths: ['docs/a.md'], patterns }).ok, true);
  assert.equal(decide('review', { author: 'dependabot[bot]', labels: [], paths: ['apps/web/package.json'], patterns }).ok, true);
  assert.equal(decide('owner', { author: 'dependabot[bot]', labels: [], paths: ['.github/workflows/verify.yml'], patterns }).ok, false);
});
