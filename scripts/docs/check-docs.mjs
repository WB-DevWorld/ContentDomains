// Checks the project's documents: links and headings resolve, every document can be reached from
// PROJECT_KNOWLEDGE_INDEX.md, the generated reference matches the code, every setting is in
// .env.example, every new decision is named beside what was asked for, and nothing that looks private was written down. That last part is a net, not a guarantee.
// Run: node scripts/docs/check-docs.mjs   (needs pnpm install; no server, network or secrets)
import { existsSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, normalize, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { settingsRead, staleReference, templateSettings } from './generate-reference.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
export const INDEX = 'PROJECT_KNOWLEDGE_INDEX.md';
const REQUESTS = 'docs/knowledge/REQUIREMENTS.md';
/** Prototypes are kept exactly as supplied; the pull request template is a form, not a document. */
const NOT_OURS = /^references\/|^\.github\/pull_request_template\.md$/;
/** Pages the app shows to members. Their links are app addresses or page names, not files. */
const MEMBER_PAGES = /^docs\/legal\/matlao\/(?!README)/;

/** GitHub's own rule for the address of a heading. */
export const slug = heading => heading.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[`*]/g, '').trim().toLowerCase()
  .replace(/[^\p{L}\p{N}\p{M}\p{Pc}\- ]/gu, '').replaceAll(' ', '-');

/** The text without code blocks and inline code, where a link is only an example. */
const withoutBlocks = text => text.replace(/^ *(`{3,}|~{3,})[\s\S]*?^ *\1.*$/gm, '');
const prose = text => withoutBlocks(text).replace(/`[^`\n]*`/g, '');

export function anchorsIn(text) {
  const seen = new Map(), anchors = new Set();
  for (const line of withoutBlocks(text).split('\n')) {
    const heading = /^#{1,6} +(.*?)#*$/.exec(line);
    if (heading) {
      const name = slug(heading[1]), count = seen.get(name) ?? 0;
      seen.set(name, count + 1);
      anchors.add(count ? `${name}-${count}` : name);
    }
    for (const [, id] of line.matchAll(/\bid="([^"]+)"/g)) anchors.add(id);
  }
  return anchors;
}

export function linksIn(text) {
  return [...prose(text).matchAll(/\]\(<?((?:[^()\s>]|\([^()\s]*\))+)>?(?: "[^"]*")?\)/g)].map(match => match[1]).filter(target => !/^[a-z][a-z+.-]*:/i.test(target));
}

const PRIVATE = [
  ['a payment key', /\b[sp]k_(?:live|test)_[A-Za-z0-9]{16,}/],
  ['an access token', /\b(?:ghp|gho|ghs|github_pat)_[A-Za-z0-9_]{20,}|\bAKIA[0-9A-Z]{16}\b|\bwhsec_[A-Za-z0-9]{16,}|\bxox[abprs]-[A-Za-z0-9-]{16,}|\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{24,}/],
  ['a private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['a database password', /\bpostgres(?:ql)?:\/\/[^\s:/]+:(?!CHANGE_ME|REPLACE_ME|local-development-only|test-only|<|\*|\$|\[)[^\s@]+@/],
  ['a computer’s folder path', /\b[A-Z]:\\(?:Users|Tech)|(?:^|[\s`"'(])\/(?:Users|home)\/[A-Za-z]/m],
];
const LOCAL_ADDRESS = /^(?:0|10|127|169\.254|172\.(?:1[6-9]|2\d|3[01])|192\.168|192\.0\.2|198\.51\.100|203\.0\.113)\./;
export function privateDetails(text) {
  const found = PRIVATE.filter(([, pattern]) => pattern.test(text)).map(([name]) => name);
  const addresses = text.match(/(?<![\w.]|[Ss]ection |[Vv]ersion |^#{1,6} )(?:\d{1,3}\.){3}\d{1,3}(?![\w.]*\d)/gm) ?? [];
  if (addresses.some(address => address.split('.').every(part => Number(part) < 256) && !LOCAL_ADDRESS.test(address))) found.push('a server address');
  return found;
}

/** Problems in a set of documents. `read` gives a file's text, `exists` says whether a path is in the repository. */
export function documentProblems(documents, read, exists) {
  const problems = [], reached = new Set([INDEX]), next = [INDEX], links = new Map();
  for (const file of documents) {
    const text = read(file), targets = [];
    if (/^(?:<{7}|>{7}) /m.test(text)) problems.push(`${file}: still holds the marks of an unsolved merge`);
    for (const detail of privateDetails(text)) problems.push(`${file}: looks like ${detail}; this repository is public`);
    for (const target of MEMBER_PAGES.test(file) ? [] : linksIn(text)) {
      let path, anchor;
      try { [path, anchor] = target.split('#').map(part => decodeURIComponent(part.split('?')[0])); }
      catch { problems.push(`${file}: ${target} is not a valid address`); continue; }
      if (path.startsWith('/')) { problems.push(`${file}: use a relative link instead of ${target}`); continue; }
      const goal = path ? normalize(join(dirname(file), path)).replace(/\/$/, '') : file;
      if (!exists(goal)) { problems.push(`${file}: ${target} does not exist`); continue; }
      if (anchor && !/^L\d+/.test(anchor) && goal.endsWith('.md') && !anchorsIn(read(goal)).has(anchor)) problems.push(`${file}: ${target} has no such heading`);
      targets.push(goal);
    }
    links.set(file, targets);
  }
  while (next.length) for (const goal of links.get(next.pop()) ?? []) if (!reached.has(goal)) { reached.add(goal); next.push(goal); }
  for (const file of documents) if (!reached.has(file)) problems.push(`${file}: cannot be reached from ${INDEX}; link it from there or from a page it links to`);
  return problems;
}

/** Decisions from M-230 on that the page of requests forgets. Older ones were compared by hand on 31 December 2026. */
export function unnamedDecisions(log, requests) {
  const named = new Set(requests.match(/\bM-\d+\b/g));
  return [...log.matchAll(/^## (M-(\d+))\b/gm)].filter(([, id, number]) => Number(number) >= 230 && !named.has(id)).map(([, id]) => id);
}

export async function repositoryProblems() {
  // Files not yet added to Git count too, so the check is useful before a commit.
  const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n')
    .filter(file => file && existsSync(join(root, file)));
  const read = file => readFileSync(join(root, file), 'utf8').replaceAll('\r\n', '\n');
  const problems = documentProblems(files.filter(file => file.endsWith('.md') && !NOT_OURS.test(file)), read,
    path => !relative(root, join(root, path)).startsWith('..') && existsSync(join(root, path)));
  for (const file of await staleReference()) problems.push(`${file}: out of date; run node scripts/docs/generate-reference.mjs`);
  for (const id of unnamedDecisions(read('docs/handoff/DECISIONS_LOG.md'), read(REQUESTS))) problems.push(`${REQUESTS}: name ${id}, in the table or in the list of decisions that change no request`);
  for (const detail of privateDetails(read('.env.example'))) problems.push(`.env.example: looks like ${detail}; this repository is public`);
  const template = templateSettings(read('.env.example'));
  for (const [name, users] of settingsRead()) if (!template.has(name)) problems.push(`.env.example: add ${name}, which ${[...users][0]} reads`);
  return problems;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const problems = await repositoryProblems();
  if (problems.length) { console.error(problems.join('\n')); process.exitCode = 1; }
  else console.log('The documents check passed.');
}
