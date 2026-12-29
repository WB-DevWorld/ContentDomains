#!/usr/bin/env node
// Merge rules for agent pull requests (M-138, owner decision 21 December 2026):
//   - every agent pull request needs an independent second (AI) review of its final revision;
//   - a pull request that touches an owner path in .github/CODEOWNERS (migrations, money, sign-in,
//     CI, deployment) also needs the owner's approval of its final revision.
// Each approval is tied to an exact commit: a comment by an account named in main's CODEOWNERS (for a
// second review also a repository owner, member or collaborator) with a line "Reviewed-SHA: <head sha>" (second review) or "Approved-SHA: <head sha>" (owner),
// plus the matching label (ai-review-passed / owner-approved) that re-runs this check. A new
// commit therefore needs a new approval, whatever happens to labels or workflow runs.
// How it runs (M-172): GitHub no longer starts workflows on pull_request_target in public
// repositories, so "Governance signal" (no rights, no steps of the pull request) runs on the pull
// request, and when it ends "Governance" runs from MAIN on workflow_run, or by hand. That run may
// write commit statuses: it answers "Owner approval" and "Second review" on the exact head commit.
// Main's own copy of this file and of CODEOWNERS decides, together with the pull request's
// CODEOWNERS read as text, so a pull request cannot switch off its own gate.
// Only the pull request's number is taken from outside; everything else is read from GitHub.
// Dependency bots skip the second review while every commit is their own, signed by GitHub; owner
// paths still apply to them.
// Usage in Actions: node scripts/governance/check-approvals.mjs   (GH_TOKEN, GITHUB_REPOSITORY)
//   HEAD_SHA=<sha>  every open pull request to main with this head (from workflow_run)
//   PR_NUMBER=<n>   one pull request (by hand); --dry-run prints and writes nothing
import { readFileSync } from 'node:fs';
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

/** The accounts named in CODEOWNERS (@name, not teams or email addresses), in lower case. */
export function ownerLogins(codeowners) {
  return new Set(codeowners.split('\n').flatMap(line => line.replace(/#.*/, '').trim().split(/\s+/).slice(1))
    .filter(name => /^@[a-z0-9-]+$/i.test(name)).map(name => name.slice(1).toLowerCase()));
}

// True when a trusted comment names this exact head commit for this kind of approval.
// The workflow's own token does not see a private organisation membership: GitHub then does not
// answer MEMBER for the owner's comment. So the accounts in main's CODEOWNERS count by name.
// Only those accounts can give the owner's approval.
export function approvedFor(kind, sha, comments, owners = new Set()) {
  const line = new RegExp(`^\\s*${MARKER[kind]}:\\s*${sha}\\s*$`, 'mi');
  return comments.some(c => ((kind === 'review' && TRUSTED.has(c.author_association)) || owners.has(String(c.user?.login ?? '').toLowerCase())) && line.test(c.body || ''));
}

/** Is every commit the bot's own, made and signed by GitHub? The signature covers who committed, not the author's name. */
export function onlyBy(author, commits) {
  return commits.length > 0 && commits.every((c) => c.author?.login === author && c.committer?.login === 'web-flow' && c.commit?.verification?.verified === true);
}

export function decide(kind, { labels, paths, author, commits = [], patterns, sha, comments, owners }) {
  const ok = (label) => labels.includes(label) && approvedFor(kind, sha, comments, owners);
  if (kind === 'review') {
    if (BOTS.has(author) && onlyBy(author, commits)) return { ok: true, note: `Opened by ${author}: dependency updates rely on the cooldown and CI, not an AI review.` };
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

export const CONTEXTS = { owner: 'Owner approval', review: 'Second review' };

function api(path, fields) {
  const args = ['api', path, ...(fields ? ['-X', 'POST', ...Object.entries(fields).flatMap(([k, v]) => ['-f', `${k}=${v}`])] : [])];
  return JSON.parse(execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }));
}

/** Every page of a list, or an error: a list cut short could hide an owner path. */
export function pages(read, path, most) {
  const out = [];
  for (let page = 1; page <= most; page++) {
    const batch = read(`${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${page}`);
    out.push(...batch);
    if (batch.length < 100) return out;
  }
  throw new Error(`${path} has more than ${most * 100} entries.`);
}

/** Old and new name of every changed file: moving a file out of an owner path touches it too. */
export function changedPaths(files, expected) {
  // GitHub lists at most 3000 files. Fewer than the pull request has means we did not see them all.
  if (files.length < expected) throw new Error(`Only ${files.length} of ${expected} changed files could be read.`);
  return [...new Set(files.flatMap((f) => [f.filename, f.previous_filename]).filter(Boolean))];
}

/** Both answers for one pull request, on the exact commit that was read. */
export function judge(read, repo, number) {
  const pr = read(`repos/${repo}/pulls/${number}`);
  const sha = pr.head.sha;
  // A status belongs to the commit. An answer for another base, which may already hold unapproved
  // work, would still stand there when the pull request is pointed at main.
  if (pr.state !== 'open' || pr.base.ref !== 'main') return { sha, answers: null };
  const codeowners = (ref) => {
    try { return Buffer.from(read(`repos/${repo}/contents/.github/CODEOWNERS?ref=${ref}`).content, 'base64').toString('utf8'); }
    catch (error) { if (/HTTP 404/.test(String(error.stderr ?? error.message))) return ''; throw error; }
  };
  const main = codeowners('main');
  if (!ownerPaths(main).length) throw new Error('CODEOWNERS on main is missing or empty.');
  const patterns = [...new Set([...ownerPaths(main), ...ownerPaths(codeowners(sha))])];
  const labels = pages(read, `repos/${repo}/issues/${number}/labels`, 5).map((l) => l.name);
  const comments = pages(read, `repos/${repo}/issues/${number}/comments`, 50);
  const paths = changedPaths(pages(read, `repos/${repo}/pulls/${number}/files`, 30), pr.changed_files);
  const author = pr.user?.login || '';
  // GitHub lists at most 250 commits; with fewer than the pull request has, a bot gets no exemption.
  const listed = BOTS.has(author) ? pages(read, `repos/${repo}/pulls/${number}/commits`, 3) : [];
  const commits = listed.length === pr.commits && listed.at(-1)?.sha === sha ? listed : [];
  const input = { labels, paths, author, commits, patterns, sha, comments, owners: ownerLogins(main) };
  return { sha, answers: { owner: decide('owner', input), review: decide('review', input) } };
}

export function openPullsWith(read, repo, sha) {
  return pages(read, `repos/${repo}/pulls?state=open&base=main`, 10).filter((pr) => pr.head.sha === sha).map((pr) => pr.number);
}

/**
 * Writes both answers, then reads again: a label or commit may have changed meanwhile, and two runs
 * can end in the other order. Stops when what it wrote is still true. When it cannot make sure, it
 * takes a yes back: a missing yes only makes someone run the check again.
 */
export function settle(look, write, none) {
  let written = '', last;
  for (let round = 0; round < 5; round++) {
    let seen;
    for (let attempt = 1; !seen; attempt++) {
      try { seen = look(); } catch (error) {
        if (attempt < 3) continue;
        if (last) unsure(write, last);
        throw error;
      }
    }
    const { sha, answers } = seen;
    if (!answers) { none(); return; }
    const now = [sha, answers.owner.ok, answers.review.ok].join();
    if (now === written) return;
    for (const kind of ['owner', 'review']) write(sha, kind, answers[kind]);
    written = now;
    last = sha;
  }
  unsure(write, last);
}
const unsure = (write, sha) => { for (const kind of ['owner', 'review']) write(sha, kind, { ok: false, note: 'GitHub could not be read again. Run Governance once more.' }); };

function main() {
  const repo = process.env.GITHUB_REPOSITORY, dry = process.argv.includes('--dry-run');
  const given = process.env.PR_NUMBER || '', head = process.env.HEAD_SHA || '';
  if (!(/^\d{1,7}$/.test(given) || /^[0-9a-f]{40}$/.test(head))) { console.error('Set PR_NUMBER or HEAD_SHA.'); process.exitCode = 2; return; }
  const numbers = given ? [Number(given)] : openPullsWith(api, repo, head);
  if (!numbers.length) console.log('No open pull request to main has this commit as its last one.');
  for (const number of numbers) settle(() => judge(api, repo, number), (sha, kind, { ok, note }) => {
    console.log(`#${number} ${CONTEXTS[kind]}: ${ok ? 'yes' : 'not yet'}. ${note}`);
    if (dry) return;
    // "pending" and not "failure" while it waits: nothing is broken, and the pull request still cannot merge.
    api(`repos/${repo}/statuses/${sha}`, { state: ok ? 'success' : 'pending', context: CONTEXTS[kind], description: note.split('\n')[0].slice(0, 139),
      ...(process.env.RUN_URL ? { target_url: process.env.RUN_URL } : {}) });
  }, () => console.log(`#${number} is not an open pull request to main: no answer is written.`));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
