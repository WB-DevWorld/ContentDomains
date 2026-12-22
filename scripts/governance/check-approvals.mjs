#!/usr/bin/env node
// Merge rules for agent pull requests (M-138, owner decision 21 December 2026):
//   - every agent pull request needs an independent second (AI) review of its final revision;
//   - a pull request that touches an owner path in .github/CODEOWNERS (migrations, money, sign-in,
//     CI, deployment) also needs the owner's approval of its final revision.
// Each approval is tied to an exact commit: a comment by a repository owner, member or collaborator
// with a line "Reviewed-SHA: <head sha>" (second review) or "Approved-SHA: <head sha>" (owner),
// plus the matching label (ai-review-passed / owner-approved) that re-runs this check. A new
// commit therefore needs a new approval, whatever happens to labels or workflow runs.
// The workflow runs this file from the BASE branch with the union of the base and head
// CODEOWNERS, so a pull request cannot switch off its own gate (pull_request_target, read-only).
// Dependency bots skip the second review; owner paths still apply to them.
// Usage in Actions: node scripts/governance/check-approvals.mjs owner|review
//   env: GITHUB_EVENT_PATH, GH_TOKEN, GITHUB_REPOSITORY, OWNER_PATHS_HEAD (head CODEOWNERS text)
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const OWNER_LABEL = 'owner-approved';
export const REVIEW_LABEL = 'ai-review-passed';
export const BOTS = new Set(['dependabot[bot]', 'renovate[bot]']);
export const TRUSTED = new Set(['OWNER', 'MEMBER', 'COLLABORATOR']);
const MARKER = { owner: 'Approved-SHA', review: 'Reviewed-SHA' };

export function ownerPaths(codeowners) {
  return codeowners.split('\n').map(line => line.replace(/#.*/, '').trim()).filter(Boolean).map(line => line.split(/\s+/)[0]);
}

export function matches(pattern, path) {
  const p = pattern.replace(/^\//, '');
  return p.endsWith('/') ? path.startsWith(p) : path === p;
}

export function protectedChanges(paths, patterns) {
  return paths.filter(path => patterns.some(pattern => matches(pattern, path)));
}

// True when a trusted comment names this exact head commit for this kind of approval.
export function approvedFor(kind, sha, comments) {
  const line = new RegExp(`^\\s*${MARKER[kind]}:\\s*${sha}\\s*$`, 'mi');
  return comments.some(c => TRUSTED.has(c.author_association) && line.test(c.body || ''));
}

export function decide(kind, { labels, paths, author, patterns, sha, comments }) {
  const ok = (label) => labels.includes(label) && approvedFor(kind, sha, comments);
  if (kind === 'review') {
    if (BOTS.has(author)) return { ok: true, note: `Opened by ${author}: dependency updates rely on the cooldown and CI, not an AI review.` };
    return ok(REVIEW_LABEL)
      ? { ok: true, note: `An independent review passed ${sha.slice(0, 7)}.` }
      : { ok: false, note: `Waiting for an independent second review of ${sha.slice(0, 7)}: a comment "Reviewed-SHA: ${sha}" from a reviewer that did not write the change, and the label "${REVIEW_LABEL}".` };
  }
  const touched = protectedChanges(paths, patterns);
  if (!touched.length) return { ok: true, note: 'No owner paths changed: this can merge on green checks and the second review.' };
  const list = touched.slice(0, 20).map(p => '  ' + p).join('\n');
  return ok(OWNER_LABEL)
    ? { ok: true, note: `Owner paths changed and the owner approved ${sha.slice(0, 7)}:\n${list}` }
    : { ok: false, note: `This changes owner paths (migrations, money, sign-in, CI or deployment), so it waits for the owner (M-138). After the owner says yes, comment "Approved-SHA: ${sha}" linking her message, and add "${OWNER_LABEL}":\n${list}` };
}

function api(path) {
  return JSON.parse(execFileSync('gh', ['api', path], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }));
}

function allComments(repo, number) {
  const out = [];
  for (let page = 1; page <= 20; page++) {
    const batch = api(`repos/${repo}/issues/${number}/comments?per_page=100&page=${page}`);
    out.push(...batch);
    if (batch.length < 100) break;
  }
  return out;
}

function main() {
  const [kind] = process.argv.slice(2);
  if (!['owner', 'review'].includes(kind)) { console.error('Usage: check-approvals.mjs owner|review'); process.exitCode = 2; return; }
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  const pr = event.pull_request;
  if (!pr) { console.log('Not a pull request.'); return; }
  const repo = process.env.GITHUB_REPOSITORY;
  const base = existsSync('.github/CODEOWNERS') ? readFileSync('.github/CODEOWNERS', 'utf8') : '';
  const patterns = [...new Set([...ownerPaths(base), ...ownerPaths(process.env.OWNER_PATHS_HEAD || '')])];
  const labels = api(`repos/${repo}/issues/${pr.number}/labels`).map(l => l.name);
  const paths = execFileSync('git', ['diff', '--name-only', '--no-renames', `${pr.base.sha}...${pr.head.sha}`], { encoding: 'utf8' }).split('\n').filter(Boolean);
  const comments = allComments(repo, pr.number);
  const { ok, note } = decide(kind, { labels, paths, author: pr.user?.login || '', patterns, sha: pr.head.sha, comments });
  (ok ? console.log : console.error)(note);
  if (!ok) process.exitCode = 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
