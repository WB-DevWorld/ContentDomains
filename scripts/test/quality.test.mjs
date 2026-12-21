// Quality standard tooling (M-136): the experience checks and the pull request quality gate.
// Run: node --test scripts/test/   (needs `pnpm install` for apps/web's TypeScript).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanTsx, scanCss, compare, countByRule } from '../quality/check-experience.mjs';
import { checkBody, touchesProduct } from '../quality/check-pr-gate.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ts = createRequire(join(root, 'apps', 'web', 'package.json'))('typescript');
const rules = source => scanTsx(ts, source).map(f => f.rule);

test('flags images without alt, buttons without type and clickable divs', () => {
  assert.deepEqual(rules('export const A = () => <div><img src="a.png" /><button onClick={go}>Go</button></div>;'), ['img-alt', 'button-type']);
  assert.deepEqual(rules('export const A = () => <div onClick={go}>Open</div>;'), ['click-needs-keyboard']);
  assert.deepEqual(rules('export const A = () => <div role="button" tabIndex={0} onKeyDown={k} onClick={go}>Open</div>;'), []);
  assert.deepEqual(rules('export const A = () => <><img src="a" alt="" /><button type="button" onClick={go}>Go</button></>;'), []);
});

test('fields need a label, and native dialogs and positive tabindex are refused', () => {
  assert.deepEqual(rules('export const A = () => <input value={v} />;'), ['field-label']);
  assert.deepEqual(rules('export const A = () => <label>Name <input value={v} /></label>;'), []);
  assert.deepEqual(rules('export const A = () => <><label htmlFor="n">Name</label><input id="n" /></>;'), []);
  assert.deepEqual(rules('export const A = () => <input type="hidden" name="x" />;'), []);
  assert.deepEqual(rules('export function f() { if (window.confirm("Sure?")) alert("Done"); }'), ['native-dialog', 'native-dialog']);
  assert.deepEqual(rules('export const A = () => <a href="/" tabIndex={2}>Home</a>;'), ['positive-tabindex']);
});

test('a written experience-ok reason accepts a finding', () => {
  assert.deepEqual(rules('export const A = () => {\n  // experience-ok: pointer shortcut; the link inside opens it\n  return <div onClick={go}><a href="/p">Open</a></div>;\n};'), []);
  assert.deepEqual(rules('export const A = () => {\n  // experience-ok:\n  return <div onClick={go}>x</div>;\n};'), ['click-needs-keyboard']);
});

test('stylesheets: hidden focus, raw colours outside tokens and text under 12px', () => {
  const css = '.a { outline: none; color: #fff; }\n.b { font-size: 0.7rem; }\n.c { font-size: 0.75rem; color: var(--ink); }\n.d { outline: 0; } /* experience-ok: wrapper draws the ring */\n:root { --ink: #222; }';
  assert.deepEqual(scanCss(css).map(f => f.rule + ':' + f.line), ['css-outline-none:1', 'css-raw-colour:1', 'css-tiny-text:2']);
  assert.deepEqual(scanCss('.x { color: #000 }', true), []);
});

test('the ratchet refuses a file that gets worse and reports one that improves', () => {
  const before = countByRule({ 'a.tsx': [{ rule: 'button-type', line: 1 }, { rule: 'button-type', line: 2 }] });
  const now = countByRule({ 'a.tsx': [{ rule: 'button-type', line: 1 }], 'b.tsx': [{ rule: 'img-alt', line: 3 }] });
  const { worse, better } = compare(now, before);
  assert.deepEqual(worse.map(w => w.file + ':' + w.rule), ['b.tsx:img-alt']);
  assert.deepEqual(better.map(b => b.file + ':' + b.was + '->' + b.now), ['a.tsx:2->1']);
});

test('the pull request gate: template answered, N/A with a reason, evidence required', () => {
  const template = readFileSync(join(root, '.github', 'pull_request_template.md'), 'utf8');
  assert.equal(checkBody(template).ok, false, 'the empty template is not an answer');
  const answered = template.replace(/- \[ \] (\*\*(Need|Fit|Journey|States|Works|Accessible|Responsive|Trust|Evidence)\.)/g, '- [x] $1')
    .replace('- [ ] **Fast and reliable.**', '- [ ] **Fast and reliable.** N/A: wording change only, no requests')
    .replace(/Evidence: <!--.*?-->/, 'Evidence: screenshots at 390/834/1440 in the PR comments');
  assert.deepEqual(checkBody(answered), { ok: true, problems: [] });
  assert.equal(checkBody('## Change\nNothing').ok, false);
  assert.equal(checkBody(answered.replace('N/A: wording change only, no requests', '')).ok, false);
});

test('the gate applies to product files only', () => {
  assert.equal(touchesProduct(['docs/a.md', 'apps/web/tests/x.test.ts']), false);
  assert.equal(touchesProduct(['apps/api/src/x.ts']), true);
});
