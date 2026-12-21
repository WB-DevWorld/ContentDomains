#!/usr/bin/env node
// Matlao experience checks (M-136): automatable parts of the Product Experience and Quality
// Standard (docs/quality/README.md). It parses every .tsx file in apps/web/src with the
// TypeScript compiler and scans every stylesheet, then compares the findings with a
// ratchet baseline (scripts/quality/experience-baseline.json):
//   - a file may never gain findings for a rule; a new file must have none;
//   - when a file improves, run with --update so the baseline drops and the gain is kept.
// Usage: node scripts/quality/check-experience.mjs [--update] [--list] [--json]
//   --list  prints every finding with its line (use it to fix things).
// This is one part of the quality gate, not all of it: docs/quality/QUALITY-GATE.md.
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const baselinePath = join(root, 'scripts', 'quality', 'experience-baseline.json');

export const RULES = {
  'img-alt': 'Every <img> needs alt text (alt="" only for decoration). Standard: accessibility.',
  'button-type': 'Every <button> states type="button" or type="submit", so a button never submits a form by accident. Standard: reliability.',
  'click-needs-keyboard': 'A <div>, <span>, <li> or other non-control with onClick needs a role, tabIndex and a key handler, or should be a <button>. Standard: accessibility.',
  'native-dialog': 'No window.alert, confirm or prompt: use Matlao confirmation patterns that explain what happens next and can be undone. Standard: consistency, trust.',
  'field-label': 'Every input, select and textarea needs a label (a wrapping <label>, a matching htmlFor, aria-label or aria-labelledby). Standard: accessibility.',
  'positive-tabindex': 'tabIndex above 0 breaks the reading order. Use 0 or -1. Standard: accessibility.',
  'css-outline-none': 'outline: none or 0 hides keyboard focus. Keep the focus ring (design system section 12) or replace it in the same rule. Standard: accessibility.',
  'css-raw-colour': 'Colours come from tokens (apps/web/src/app/tokens.css), not hex or rgb literals. Standard: consistency.',
  'css-tiny-text': 'Text smaller than 0.75rem (12px) is below Matlao\'s legibility floor (M-043). Standard: accessibility.'
};

const webSrc = join(root, 'apps', 'web', 'src');

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else out.push(path);
  }
  return out;
}

const rel = path => relative(root, path).split(sep).join('/');

function loadTypeScript() {
  const require = createRequire(join(root, 'apps', 'web', 'package.json'));
  return require('typescript');
}

export function scanTsx(ts, source, fileName = 'file.tsx') {
  const findings = [];
  const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const rawLines = source.split('\n');
  const add = (rule, node) => {
    const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
    if (allowed(rawLines, line)) return;
    findings.push({ rule, line });
  };
  const labelTargets = new Set();
  (function collect(node) {
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && node.tagName.getText(sf) === 'label') {
      const value = attr(node, 'htmlFor');
      if (value && value.initializer && ts.isStringLiteral(value.initializer)) labelTargets.add(value.initializer.text);
    }
    ts.forEachChild(node, collect);
  })(sf);

  function attr(el, name) {
    return el.attributes.properties.find(p => ts.isJsxAttribute(p) && p.name.getText(sf) === name);
  }
  function hasSpread(el) {
    return el.attributes.properties.some(p => ts.isJsxSpreadAttribute(p));
  }
  function literal(a) {
    if (!a || !a.initializer) return undefined;
    if (ts.isStringLiteral(a.initializer)) return a.initializer.text;
    if (ts.isJsxExpression(a.initializer) && a.initializer.expression) {
      const e = a.initializer.expression;
      if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) return e.text;
      if (ts.isNumericLiteral(e)) return e.text;
      if (ts.isPrefixUnaryExpression(e) && ts.isNumericLiteral(e.operand)) return '-' + e.operand.text;
    }
    return undefined;
  }
  function insideLabel(node) {
    for (let p = node.parent; p; p = p.parent) {
      if (ts.isJsxElement(p) && p.openingElement.tagName.getText(sf) === 'label') return true;
    }
    return false;
  }
  const passive = new Set(['div', 'span', 'li', 'section', 'article', 'p', 'img', 'td', 'tr', 'ul', 'header', 'footer', 'figure']);

  (function visit(node) {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(sf);
      const spread = hasSpread(node);
      if (tag === 'img' && !attr(node, 'alt') && !spread) add('img-alt', node);
      if (tag === 'button' && !attr(node, 'type') && !spread) add('button-type', node);
      if (passive.has(tag) && attr(node, 'onClick') && !(attr(node, 'role') && attr(node, 'onKeyDown') && attr(node, 'tabIndex'))) {
        add('click-needs-keyboard', node);
      }
      if (tag === 'input' || tag === 'select' || tag === 'textarea') {
        const type = literal(attr(node, 'type'));
        const exempt = type && ['hidden', 'submit', 'button', 'reset', 'image'].includes(type);
        const id = attr(node, 'id');
        const idText = literal(id);
        const labelled = attr(node, 'aria-label') || attr(node, 'aria-labelledby') || insideLabel(node) || spread ||
          (id && (idText === undefined || labelTargets.has(idText)));
        if (!exempt && !labelled) add('field-label', node);
      }
      const tab = literal(attr(node, 'tabIndex'));
      if (tab !== undefined && Number(tab) > 0) add('positive-tabindex', node);
    }
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      const name = ts.isIdentifier(callee) ? callee.text :
        ts.isPropertyAccessExpression(callee) && ['window', 'globalThis', 'self'].includes(callee.expression.getText(sf)) ? callee.name.text : '';
      if (['alert', 'confirm', 'prompt'].includes(name)) add('native-dialog', node);
    }
    ts.forEachChild(node, visit);
  })(sf);
  return findings;
}

// A finding is accepted only with a written reason on its own line or the line above:
// "experience-ok: <why this is fine>". Reviewers check the reason in the pull request.
export function allowed(rawLines, line) {
  return /experience-ok:\s*\S/.test(rawLines[line - 1] || '') || /experience-ok:\s*\S/.test(rawLines[line - 2] || '');
}

export function scanCss(source, isTokens = false) {
  const findings = [];
  const rawLines = source.split('\n');
  const text = source.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '));
  const lines = text.split('\n');
  lines.forEach((line, i) => {
    const decl = line.replace(/url\([^)]*\)/g, '');
    if (/\boutline\s*:\s*(none|0)\b/.test(decl) && !allowed(rawLines, i + 1)) findings.push({ rule: 'css-outline-none', line: i + 1 });
    if (!isTokens) {
      // Custom property definitions are the token layer; their uses are fine.
      const value = decl.replace(/--[\w-]+\s*:[^;}]*/g, '');
      const colours = value.match(/#[0-9a-fA-F]{3,8}\b|\brgba?\(\s*\d/g);
      if (colours) for (let n = 0; n < colours.length; n++) findings.push({ rule: 'css-raw-colour', line: i + 1 });
    }
    const size = decl.match(/\bfont(?:-size)?\s*:[^;]*?(\d*\.?\d+)(px|rem|em)\b/);
    if (size) {
      const px = size[2] === 'px' ? Number(size[1]) : Number(size[1]) * 16;
      if (px > 0 && px < 12) findings.push({ rule: 'css-tiny-text', line: i + 1 });
    }
  });
  return findings;
}

export function scanAll() {
  const ts = loadTypeScript();
  const results = {};
  for (const path of walk(webSrc)) {
    let found = [];
    if (path.endsWith('.tsx')) found = scanTsx(ts, readFileSync(path, 'utf8'), path);
    else if (path.endsWith('.css')) found = scanCss(readFileSync(path, 'utf8'), path.endsWith('tokens.css'));
    else continue;
    if (found.length) results[rel(path)] = found;
  }
  return results;
}

export function countByRule(results) {
  const counts = {};
  for (const rule of Object.keys(RULES)) counts[rule] = {};
  for (const [file, found] of Object.entries(results)) {
    for (const f of found) counts[f.rule][file] = (counts[f.rule][file] || 0) + 1;
  }
  for (const rule of Object.keys(counts)) {
    counts[rule] = Object.fromEntries(Object.entries(counts[rule]).sort(([a], [b]) => a.localeCompare(b)));
  }
  return counts;
}

export function compare(current, baseline) {
  const worse = [];
  const better = [];
  for (const rule of Object.keys(RULES)) {
    const now = current[rule] || {};
    const before = (baseline && baseline[rule]) || {};
    for (const [file, n] of Object.entries(now)) {
      const was = before[file] || 0;
      if (n > was) worse.push({ rule, file, was, now: n });
    }
    for (const [file, was] of Object.entries(before)) {
      const n = now[file] || 0;
      if (n < was) better.push({ rule, file, was, now: n });
    }
  }
  return { worse, better };
}

function main() {
  const args = process.argv.slice(2);
  const results = scanAll();
  const current = countByRule(results);
  const total = rule => Object.values(current[rule]).reduce((a, b) => a + b, 0);
  if (args.includes('--json')) {
    process.stdout.write(JSON.stringify(results, null, 2) + '\n');
    return;
  }
  if (args.includes('--list')) {
    for (const [file, found] of Object.entries(results)) {
      for (const f of found) console.log(`${file}:${f.line}  ${f.rule}`);
    }
  }
  if (args.includes('--update')) {
    writeFileSync(baselinePath, JSON.stringify({ note: 'Ratchet baseline for scripts/quality/check-experience.mjs (M-136). Counts may only go down. Lower them with --update after fixing.', ...current }, null, 2) + '\n');
    console.log('Experience baseline written.');
    return;
  }
  const baseline = existsSync(baselinePath) ? JSON.parse(readFileSync(baselinePath, 'utf8')) : {};
  const { worse, better } = compare(current, baseline);
  console.log('Matlao experience checks (M-136). Findings now, by rule:');
  for (const rule of Object.keys(RULES)) console.log(`  ${rule}: ${total(rule)}`);
  if (better.length) {
    console.log(`\n${better.length} file(s) improved. Run "node scripts/quality/check-experience.mjs --update" so the baseline keeps the gain:`);
    for (const b of better) console.log(`  ${b.rule}  ${b.file}  ${b.was} -> ${b.now}`);
  }
  if (worse.length) {
    console.error('\nThe standard does not allow new experience problems. Fix these (run with --list for line numbers):');
    for (const w of worse) console.error(`  ${w.rule}  ${w.file}  ${w.was} -> ${w.now}\n    ${RULES[w.rule]}`);
    process.exitCode = 1;
  } else {
    console.log('\nNo file got worse. Pass.');
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
