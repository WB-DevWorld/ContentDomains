#!/usr/bin/env node
// Merge rules for agent pull requests (M-138, owner decision 21 December 2026):
//   - every agent pull request needs an independent second (AI) review: label "ai-review-passed",
//     added by a reviewer that did not write the change, after reading the final diff;
//   - a pull request that touches an owner path in .github/CODEOWNERS (migrations, money, sign-in,
//     CI, deployment) also needs label "owner-approved", added only on the owner's own word.
// New commits remove both labels (see .github/workflows/governance.yml), so an approval always
// covers the code that merges. Dependency bots skip the AI review; their owner paths still apply.
// Usage in Actions: node scripts/governance/check-approvals.mjs owner|review
// Locally: node scripts/governance/check-approvals.mjs owner|review <labels,comma,separated> <changed-path> ...
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const OWNER_LABEL = 'owner-approved';
export const REVIEW_LABEL = 'ai-review-passed';
export const BOTS = new Set(['dependabot[bot]', 'renovate[bot]', 'github-actions[bot]']);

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

export function decide(kind, { labels, paths, author, patterns }) {
  const has = name => labels.includes(name);
  if (kind === 'review') {
    if (BOTS.has(author)) return { ok: true, note: `Opened by ${author}: dependency updates rely on the cooldown and CI, not an AI review.` };
    return has(REVIEW_LABEL)
      ? { ok: true, note: 'An independent review passed this exact revision.' }
      : { ok: false, note: `Waiting for an independent second review of this revision (label "${REVIEW_LABEL}"). New commits clear it.` };
  }
  const touched = protectedChanges(paths, patterns);
  if (!touched.length) return { ok: true, note: 'No owner paths changed: this can merge on green checks and the second review.' };
  const list = touched.slice(0, 20).map(p => '  ' + p).join('\n');
  return has(OWNER_LABEL)
    ? { ok: true, note: `Owner paths changed and the owner approved this revision:\n${list}` }
    : { ok: false, note: `This changes owner paths (migrations, money, sign-in, CI or deployment), so it waits for the owner (M-138). Add "${OWNER_LABEL}" only on the owner's word:\n${list}` };
}

function main() {
  const [kind, ...rest] = process.argv.slice(2);
  if (!['owner', 'review'].includes(kind)) { console.error('Usage: check-approvals.mjs owner|review'); process.exitCode = 2; return; }
  const codeowners = existsSync('.github/CODEOWNERS') ? readFileSync('.github/CODEOWNERS', 'utf8') : '';
  let labels; let paths; let author = '';
  if (process.env.GITHUB_EVENT_PATH) {
    const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
    const pr = event.pull_request;
    if (!pr) { console.log('Not a pull request.'); return; }
    // Labels as they are now (the event copy can predate a label removed on a new commit).
    labels = (process.env.PR_LABELS ? JSON.parse(process.env.PR_LABELS) : pr.labels.map(l => l.name));
    if (event.action === 'synchronize') labels = labels.filter(l => l !== OWNER_LABEL && l !== REVIEW_LABEL);
    author = pr.user?.login || '';
    paths = execFileSync('git', ['diff', '--name-only', `${pr.base.sha}...${pr.head.sha}`], { encoding: 'utf8' }).split('\n').filter(Boolean);
  } else {
    labels = (rest[0] || '').split(',').filter(Boolean);
    paths = rest.slice(1);
  }
  const { ok, note } = decide(kind, { labels, paths, author, patterns: ownerPaths(codeowners) });
  (ok ? console.log : console.error)(note);
  if (!ok) process.exitCode = 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
