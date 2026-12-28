// Merge rules (M-138): owner paths wait for the owner; everything else needs a second review,
// and every approval names the exact commit it covers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ownerPaths, ownerLogins, protectedChanges, decide, approvedFor, judge, settle, changedPaths, pages, openPullsWith, OWNER_LABEL, REVIEW_LABEL } from '../governance/check-approvals.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const patterns = ownerPaths(readFileSync(join(root, '.github', 'CODEOWNERS'), 'utf8'));
const sha = 'a'.repeat(40);
const old = 'b'.repeat(40);
const owners = new Set(['x']);
const said = (marker, s, who = 'NONE', login = 'x') => ({ user: { login }, author_association: who, body: `Looks good.\n${marker}: ${s}\n` });

test('CODEOWNERS covers migrations, money, sign-in and staff rights, CI and deployment', () => {
  const sensitive = ['apps/api/migrations/0101_x.sql', 'apps/api/src/migrate.ts', 'apps/api/src/billing/paystack.ts', 'apps/api/src/bookings/booking.service.ts',
    'apps/api/src/shop/medusa.ts', 'apps/api/src/auth/auth.service.ts', 'apps/api/src/admin/admin.policy.ts', 'apps/api/src/ai-secrets.ts',
    '.github/workflows/verify.yml', 'ops/compose.yml', 'scripts/deploy-production.sh', 'ops/migrate-and-grant.mjs', '.github/CODEOWNERS',
    'scripts/governance/check-approvals.mjs', 'docs/handoff/history-rule.mjs'];
  assert.deepEqual(protectedChanges(sensitive, patterns), sensitive);
  assert.deepEqual(protectedChanges(['apps/web/src/features/connected/Feed.tsx', 'docs/quality/README.md', 'apps/api/src/content/content.service.ts'], patterns), []);
});

test('an approval counts only for the exact commit, from a trusted commenter, with its label', () => {
  assert.equal(approvedFor('owner', sha, [said('Approved-SHA', sha)], owners), true);
  assert.equal(approvedFor('owner', sha, [said('Approved-SHA', old)], owners), false, 'an approval of an older commit does not carry over');
  assert.equal(approvedFor('owner', sha, [said('Approved-SHA', sha, 'NONE', 'y')], owners), false, 'a stranger cannot approve on a public repository');
  for (const who of ['OWNER', 'MEMBER', 'COLLABORATOR']) {
    assert.equal(approvedFor('owner', sha, [said('Approved-SHA', sha, who, 'y')], owners), false, 'only an account named on main speaks for the owner');
    assert.equal(approvedFor('review', sha, [said('Reviewed-SHA', sha, who, 'y')], owners), true);
  }
  assert.equal(approvedFor('owner', sha, [said('Reviewed-SHA', sha)], owners), false, 'a review is not an owner approval');
  const base = { author: 'wbdevworld', patterns, sha, owners };
  const path = ['apps/api/migrations/0101_x.sql'];
  assert.equal(decide('owner', { ...base, labels: [], paths: ['apps/web/src/a.tsx'], comments: [] }).ok, true);
  assert.equal(decide('owner', { ...base, labels: [OWNER_LABEL], paths: path, comments: [said('Approved-SHA', old)] }).ok, false);
  assert.equal(decide('owner', { ...base, labels: [], paths: path, comments: [said('Approved-SHA', sha)] }).ok, false);
  assert.equal(decide('owner', { ...base, labels: [OWNER_LABEL], paths: path, comments: [said('Approved-SHA', sha)] }).ok, true);
});

test('the owner named on main counts when GitHub hides the membership; nobody else does', () => {
  assert.deepEqual([...ownerLogins('# @comment\nops/ @Boss @org/team a@b.c\n')], ['boss']);
  const by = (login) => [{ user: { login }, author_association: 'NONE', body: `Reviewed-SHA: ${sha}` }];
  const answer = (login) => judge(github({
    // The pull request adds itself to CODEOWNERS: only main's copy counts.
    [`repos/o/r/contents/.github/CODEOWNERS?ref=${sha}`]: { content: Buffer.from('ops/ @x @intruder\n').toString('base64') },
    'repos/o/r/issues/7/labels?per_page=100&page=1': [{ name: REVIEW_LABEL }],
    'repos/o/r/issues/7/comments?per_page=100&page=1': by(login) }), 'o/r', 7).answers.review.ok;
  assert.equal(answer('X'), true);
  assert.equal(answer('intruder'), false);
  assert.equal(answer('x-1'), false);
});

test('every agent change needs the second review; dependency bots are exempt from it but not from owner paths', () => {
  const bot = { sha, author: { login: 'dependabot[bot]' }, committer: { login: 'web-flow' }, commit: { verification: { verified: true } } };
  const review = [said('Reviewed-SHA', sha)];
  assert.equal(decide('review', { author: 'wbdevworld', labels: [REVIEW_LABEL], paths: ['docs/a.md'], patterns, sha, comments: [] }).ok, false);
  assert.equal(decide('review', { author: 'wbdevworld', labels: [REVIEW_LABEL], paths: ['docs/a.md'], patterns, sha, owners, comments: review }).ok, true);
  assert.equal(decide('review', { author: 'dependabot[bot]', labels: [], paths: ['apps/web/package.json'], patterns, sha, comments: [], commits: [bot] }).ok, true);
  for (const commits of [[], [bot, { ...bot, author: { login: 'y' } }], [{ ...bot, author: null }], [{ ...bot, committer: { login: 'y' } }], [{ ...bot, commit: { verification: { verified: false } } }]])
    assert.equal(decide('review', { author: 'dependabot[bot]', labels: [], paths: ['apps/web/package.json'], patterns, sha, comments: [], commits }).ok, false, 'someone else wrote part of it');
  assert.equal(decide('review', { author: 'github-actions[bot]', labels: [], paths: ['docs/a.md'], patterns, sha, comments: [] }).ok, false);
  assert.equal(decide('owner', { author: 'dependabot[bot]', labels: [], paths: ['.github/workflows/verify.yml'], patterns, sha, comments: [] }).ok, false);
});

test('the commits of a dependency bot are read from GitHub, all of them', () => {
  const bot = { sha, author: { login: 'dependabot[bot]' }, committer: { login: 'web-flow' }, commit: { verification: { verified: true } } };
  const answer = (commits, count = commits.length) => judge(github({
    'repos/o/r/pulls/7': { state: 'open', changed_files: 1, commits: count, user: { login: 'dependabot[bot]' }, head: { sha }, base: { ref: 'main' } },
    'repos/o/r/pulls/7/commits?per_page=100&page=1': commits }), 'o/r', 7).answers.review.ok;
  assert.equal(answer([bot]), true);
  assert.equal(answer([{ ...bot, author: { login: 'y' } }]), false);
  assert.equal(answer([bot], 2), false, 'a list cut short');
  assert.equal(answer([{ ...bot, sha: old }]), false, 'another last commit');
});

/** GitHub's answers for one pull request, from a table of addresses. */
function github(over = {}) {
  const b64 = (text) => ({ content: Buffer.from(text).toString('base64') });
  const answers = {
    'repos/o/r/pulls/7': { state: 'open', changed_files: 1, user: { login: 'wbdevworld' }, head: { sha }, base: { ref: 'main' } },
    'repos/o/r/contents/.github/CODEOWNERS?ref=main': b64('ops/ @x\n'),
    [`repos/o/r/contents/.github/CODEOWNERS?ref=${sha}`]: b64('# emptied by the pull request\n'),
    'repos/o/r/issues/7/labels?per_page=100&page=1': [],
    'repos/o/r/issues/7/comments?per_page=100&page=1': [],
    'repos/o/r/pulls/7/files?per_page=100&page=1': [{ filename: 'docs/a.md' }],
    ...over };
  return (path) => { if (!(path in answers)) throw new Error('HTTP 404 ' + path); return answers[path]; };
}

test('a bad change is refused: owner path, emptied CODEOWNERS, moved file, no review', () => {
  assert.deepEqual(Object.values(judge(github(), 'o/r', 7).answers).map((a) => a.ok), [true, false]);
  const files = (...list) => ({ 'repos/o/r/pulls/7/files?per_page=100&page=1': list });
  assert.equal(judge(github(files({ filename: 'ops/compose.yml' })), 'o/r', 7).answers.owner.ok, false, 'main decides which paths wait for the owner');
  assert.equal(judge(github(files({ filename: 'docs/compose.yml', previous_filename: 'ops/compose.yml' })), 'o/r', 7).answers.owner.ok, false);
  const approved = { ...files({ filename: 'ops/compose.yml' }),
    'repos/o/r/issues/7/labels?per_page=100&page=1': [{ name: OWNER_LABEL }, { name: REVIEW_LABEL }],
    'repos/o/r/issues/7/comments?per_page=100&page=1': [said('Approved-SHA', sha), said('Reviewed-SHA', sha)] };
  assert.deepEqual(Object.values(judge(github(approved), 'o/r', 7).answers).map((a) => a.ok), [true, true]);
});

test('when something cannot be read in full there is no answer, so nothing merges', () => {
  assert.throws(() => changedPaths([{ filename: 'a' }], 2), /Only 1 of 2/);
  assert.throws(() => pages(() => Array(100).fill({}), 'x', 2), /more than 200/);
  assert.throws(() => judge(github({ 'repos/o/r/contents/.github/CODEOWNERS?ref=main': { content: '' } }), 'o/r', 7), /missing or empty/);
  assert.deepEqual(openPullsWith(() => [{ number: 1, head: { sha } }, { number: 2, head: { sha: old } }], 'o/r', sha), [1]);
});

test('a pull request to another branch, or a closed one, gets no answer on its commit', () => {
  const pr = { state: 'open', changed_files: 1, user: { login: 'wbdevworld' }, head: { sha }, base: { ref: 'main' } };
  assert.equal(judge(github({ 'repos/o/r/pulls/7': { ...pr, base: { ref: 'feature-a' } } }), 'o/r', 7).answers, null);
  assert.equal(judge(github({ 'repos/o/r/pulls/7': { ...pr, state: 'closed' } }), 'o/r', 7).answers, null);
  assert.match(readFileSync(join(root, '.github/workflows/governance-signal.yml'), 'utf8'), /edited/, 'a changed base asks again');
});

test('an answer that became wrong while it was written is written again', () => {
  const say = (ok) => ({ sha, answers: { owner: { ok, note: '' }, review: { ok: true, note: '' } } });
  const looks = [say(true), say(false), say(false)], written = [];
  settle(() => looks.shift(), (_, kind, { ok }) => written.push([kind, ok]), () => assert.fail());
  assert.deepEqual(written.filter(([kind]) => kind === 'owner').map(([, ok]) => ok), [true, false]);
  assert.equal(looks.length, 0);
  // It cannot read again, or the answer never rests: a yes does not stay.
  let turn = 0; const after = {};
  const keep = (_, kind, { ok }) => { after[kind] = ok; };
  assert.throws(() => settle(() => { if (turn++) throw new Error('502'); return say(true); }, keep, () => assert.fail()), /502/);
  assert.deepEqual(after, { owner: false, review: false });
  turn = 0;
  settle(() => say(turn++ % 2 === 0), keep, () => assert.fail());
  assert.deepEqual(after, { owner: false, review: false });
  assert.doesNotMatch(readFileSync(join(root, '.github/workflows/governance.yml'), 'utf8'), /^\s*concurrency:/m);
});

test('the workflow with rights runs main only, and the one on the pull request has no rights', () => {
  const read = (name) => readFileSync(join(root, '.github/workflows', name), 'utf8');
  const strong = read('governance.yml'), weak = read('governance-signal.yml');
  assert.doesNotMatch(strong.replace(/^\s*#.*$/gm, ''), /pull_request/);
  assert.match(strong, /ref: main/);
  assert.match(weak, /permissions: \{\}/);
  assert.doesNotMatch(weak, /uses:|secrets\./);
  assert.match(strong, new RegExp(`workflows: \\[${weak.match(/^name: (.*)$/m)[1]}\\]`));
});
