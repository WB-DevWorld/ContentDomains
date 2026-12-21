// Merge rules (M-138): owner paths wait for the owner; everything else needs a second review,
// and every approval names the exact commit it covers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ownerPaths, protectedChanges, decide, approvedFor, OWNER_LABEL, REVIEW_LABEL } from '../governance/check-approvals.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const patterns = ownerPaths(readFileSync(join(root, '.github', 'CODEOWNERS'), 'utf8'));
const sha = 'a'.repeat(40);
const old = 'b'.repeat(40);
const said = (marker, s, who = 'OWNER') => ({ author_association: who, body: `Looks good.\n${marker}: ${s}\n` });

test('CODEOWNERS covers migrations, money, sign-in and staff rights, CI and deployment', () => {
  const sensitive = ['apps/api/migrations/0101_x.sql', 'apps/api/src/migrate.ts', 'apps/api/src/billing/paystack.ts', 'apps/api/src/bookings/booking.service.ts',
    'apps/api/src/shop/medusa.ts', 'apps/api/src/auth/auth.service.ts', 'apps/api/src/admin/admin.policy.ts', 'apps/api/src/ai-secrets.ts',
    '.github/workflows/verify.yml', 'ops/compose.yml', 'scripts/deploy-production.sh', 'ops/migrate-and-grant.mjs', '.github/CODEOWNERS',
    'scripts/governance/check-approvals.mjs', 'docs/handoff/history-rule.mjs'];
  assert.deepEqual(protectedChanges(sensitive, patterns), sensitive);
  assert.deepEqual(protectedChanges(['apps/web/src/features/connected/Feed.tsx', 'docs/quality/README.md', 'apps/api/src/content/content.service.ts'], patterns), []);
});

test('an approval counts only for the exact commit, from a trusted commenter, with its label', () => {
  assert.equal(approvedFor('owner', sha, [said('Approved-SHA', sha)]), true);
  assert.equal(approvedFor('owner', sha, [said('Approved-SHA', old)]), false, 'an approval of an older commit does not carry over');
  assert.equal(approvedFor('owner', sha, [said('Approved-SHA', sha, 'NONE')]), false, 'a stranger cannot approve on a public repository');
  assert.equal(approvedFor('owner', sha, [said('Reviewed-SHA', sha)]), false, 'a review is not an owner approval');
  const base = { author: 'wbdevworld', patterns, sha };
  const path = ['apps/api/migrations/0101_x.sql'];
  assert.equal(decide('owner', { ...base, labels: [], paths: ['apps/web/src/a.tsx'], comments: [] }).ok, true);
  assert.equal(decide('owner', { ...base, labels: [OWNER_LABEL], paths: path, comments: [said('Approved-SHA', old)] }).ok, false);
  assert.equal(decide('owner', { ...base, labels: [], paths: path, comments: [said('Approved-SHA', sha)] }).ok, false);
  assert.equal(decide('owner', { ...base, labels: [OWNER_LABEL], paths: path, comments: [said('Approved-SHA', sha)] }).ok, true);
});

test('every agent change needs the second review; dependency bots are exempt from it but not from owner paths', () => {
  const review = [said('Reviewed-SHA', sha, 'OWNER')];
  assert.equal(decide('review', { author: 'wbdevworld', labels: [REVIEW_LABEL], paths: ['docs/a.md'], patterns, sha, comments: [] }).ok, false);
  assert.equal(decide('review', { author: 'wbdevworld', labels: [REVIEW_LABEL], paths: ['docs/a.md'], patterns, sha, comments: review }).ok, true);
  assert.equal(decide('review', { author: 'dependabot[bot]', labels: [], paths: ['apps/web/package.json'], patterns, sha, comments: [] }).ok, true);
  assert.equal(decide('review', { author: 'github-actions[bot]', labels: [], paths: ['docs/a.md'], patterns, sha, comments: [] }).ok, false);
  assert.equal(decide('owner', { author: 'dependabot[bot]', labels: [], paths: ['.github/workflows/verify.yml'], patterns, sha, comments: [] }).ok, false);
});
