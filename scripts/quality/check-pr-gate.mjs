#!/usr/bin/env node
// Matlao quality gate for pull requests (M-136, Chameleon Q01–Q10 under M-140). A pull request
// that changes the product (apps/) must carry the "Quality gate" section of
// .github/pull_request_template.md with every one of the ten questions present by its ID and
// answered: ticked "- [x]", or "N/A: <reason>" written on the line. An unticked question without
// a reason means the work is not finished (docs/quality/QUALITY-GATE.md).
// Pull requests opened by dependency bots are exempt: they change no behaviour by intent, and
// their safety comes from the cooldown, CI and the patch/minor-only auto-merge rule (M-138).
// In GitHub Actions it reads the pull request from GITHUB_EVENT_PATH and the changed files
// from git. Locally: node scripts/quality/check-pr-gate.mjs <body-file> [changed-path ...]
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const HEADING = '## Quality gate';
export const QUESTIONS = [
  ['Q01', 'Need'], ['Q02', 'Fit'], ['Q03', 'Journey'], ['Q04', 'States'], ['Q05', 'Correctness'],
  ['Q06', 'Inclusion'], ['Q07', 'Adaptation'], ['Q08', 'Performance'], ['Q09', 'Trust'], ['Q10', 'Evidence'],
];
export const BOTS = new Set(['dependabot[bot]', 'renovate[bot]', 'github-actions[bot]']);

export function touchesProduct(paths) {
  return paths.some(path => /^apps\//.test(path) && !/(^|\/)(test|tests)\//.test(path) && !/\.test\.[cm]?[jt]sx?$/.test(path));
}

function answered(line) {
  return /^\s*[-*] \[[xX]\]/.test(line) || /\bN\/A:\s*\S.{9,}/i.test(line);
}

export function checkBody(body) {
  const text = (body || '').replaceAll('\r\n', '\n');
  const start = text.split('\n').findIndex(line => line.trim().toLowerCase() === HEADING.toLowerCase());
  if (start < 0) return { ok: false, problems: [`Add the "${HEADING}" section from the pull request template and answer every question.`] };
  const lines = text.split('\n').slice(start + 1);
  const end = lines.findIndex(line => /^#{1,2} /.test(line));
  const section = end < 0 ? lines : lines.slice(0, end);
  const items = section.filter(line => /^\s*[-*] \[[ xX]\]/.test(line));
  const problems = [];
  for (const [id, name] of QUESTIONS) {
    const found = items.filter(line => new RegExp(`\\*\\*${id}\\b`).test(line));
    if (found.length === 0) { problems.push(`Missing ${id} ${name}: keep all ten questions from the template.`); continue; }
    if (found.length > 1) { problems.push(`${id} ${name} appears more than once.`); continue; }
    if (!answered(found[0])) problems.push(`Not answered: ${id} ${name} (tick it only when true, or write "N/A: <reason>").`);
  }
  const evidence = section.join('\n').match(/Evidence:\s*(.*)/i);
  if (!evidence || evidence[1].replace(/<!--.*?-->/g, '').trim().length < 10) {
    problems.push('Give the evidence (screenshots at 390, 834 and 1440 px, /api counts, tests, or why none apply) on the "Evidence:" line.');
  }
  return { ok: problems.length === 0, problems };
}

function changedFiles(base, head) {
  return execFileSync('git', ['diff', '--name-only', `${base}...${head}`], { encoding: 'utf8' }).split('\n').filter(Boolean);
}

function main() {
  let body; let paths;
  if (process.env.GITHUB_EVENT_PATH) {
    const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
    const pr = event.pull_request;
    if (!pr) { console.log('Not a pull request; nothing to check.'); return; }
    if (BOTS.has(pr.user?.login)) { console.log(`Opened by ${pr.user.login}: dependency updates are exempt (M-138).`); return; }
    body = pr.body || '';
    paths = changedFiles(pr.base.sha, pr.head.sha);
  } else {
    const [file, ...rest] = process.argv.slice(2);
    if (!file) { console.error('Usage: check-pr-gate.mjs <body-file> [changed-path ...]'); process.exitCode = 2; return; }
    body = readFileSync(file, 'utf8');
    paths = rest.length ? rest : ['apps/web/x.tsx'];
  }
  if (!touchesProduct(paths)) { console.log('No product files changed; the quality gate does not apply.'); return; }
  const { ok, problems } = checkBody(body);
  if (ok) { console.log('Quality gate answered (M-136, Q01–Q10). The second review checks that the answers are true.'); return; }
  console.error('Matlao quality gate (M-136, docs/quality/QUALITY-GATE.md): this change is not finished yet.');
  for (const p of problems) console.error('  - ' + p);
  process.exitCode = 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
