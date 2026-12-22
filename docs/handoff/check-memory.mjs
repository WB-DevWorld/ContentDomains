// Run with Node from any directory. An optional base commit protects prior decisions.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { keepsHistory } from './history-rule.mjs';

const cwd = fileURLToPath(new URL('../../', import.meta.url));
const read = path => readFileSync(new URL('../../' + path, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' });
function requireText(ok, note) {
  if (!ok) throw new Error('Project memory: ' + note);
}
const folder = 'docs/handoff/';
const files = ['README.md', 'IMPLEMENTATION_STATUS.md', 'DECISIONS_LOG.md'].map(f => folder + f);
const [master, status, decisions] = files.map(read);
const shared = read('AGENTS.md');
const title = '## NON-NEGOTIABLE: PROJECT MEMORY PROTOCOL';
const handoff = '## MANDATORY INSTRUCTIONS FOR THE NEXT AI AGENT';
requireText(shared.trim().split('\n').filter(Boolean)[1] === title, 'keep the protocol immediately below the title');
let offset = shared.indexOf(title);
for (const path of files) {
  const index = shared.indexOf(path);
  requireText(index > offset, 'restore ordered reading list at ' + path);
  offset = index;
}
requireText(/before performing/i.test(shared) && /update project memory/i.test(shared) &&
  /No project session is considered properly handed over/.test(shared), 'restore read and update duties');
for (const heading of [handoff, '## SESSION START', '## SESSION END']) {
  requireText(master.split('\n').includes(heading), 'missing ' + heading);
}
for (const p of ['docs/CURSOR-HANDOFF.md', 'docs/STAGING-NEXT-STEPS.md']) {
  const guide = read(p);
  requireText(guide.includes(handoff) && guide.includes('handoff/README.md') && guide.includes('AGENTS.md'), p);
}
for (const p of ['README.md', '.github/copilot-instructions.md', 'CLAUDE.md', '.cursor/rules/matlao.mdc']) {
  const guide = read(p);
  requireText(guide.includes('AGENTS.md') && !guide.includes(title), 'use one shared policy from ' + p);
}
const rule = read('.cursor/rules/matlao.mdc');
requireText(rule.startsWith('---\n') && /^alwaysApply:\s*true\s*$/m.test(rule.split('---')[1]) &&
  rule.includes('@AGENTS.md'), 'restore the always-on Cursor rule');
requireText(/^@AGENTS\.md$/m.test(read('CLAUDE.md')), 'restore the Claude import');
requireText(status.includes('## Exact next action') && status.includes('## Evidence baseline') &&
  /## Session handoff/i.test(status), 'provide status evidence, next action and handoff');
const ids = [...decisions.matchAll(/^## (M-\d+)\b/gm)].map(match => match[1]);
requireText(ids.length > 0 && new Set(ids).size === ids.length, 'use unique decision IDs');
const base = process.argv[2];
if (base && !/^0+$/.test(base)) {
  requireText(/^[0-9a-f]{7,40}$/i.test(base), 'supply a base commit SHA');
  const log = files[2];
  if (git('ls-tree', '--name-only', base, '--', log).trim() === log) {
    const prior = git('show', base + ':' + log).replaceAll('\r\n', '\n');
    requireText(keepsHistory(prior, decisions), 'append a new decision instead of changing recorded history');
  }
  if (process.argv.includes('--pr')) {
    const changed = git('diff', '--name-only', base + '...HEAD').split('\n');
    if (changed.some(path => /^(apps|ops|scripts)\//.test(path))) {
      requireText(changed.includes(files[1]), 'update implementation status for the changes in this pull request');
    }
  }
}
console.log('Project memory structure and agent entry points passed.');
