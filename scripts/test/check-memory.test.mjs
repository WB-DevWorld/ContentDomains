// Decision history rule (docs/handoff/history-rule.mjs): append-only, except lines redacted
// for public-repository safety with the M-141 marker. Run: node --test scripts/test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keepsHistory, REDACTION_MARKER } from '../../docs/handoff/history-rule.mjs';

const prior = '# Log\n\n## M-1 · one\nsaid at C:\\private\\path\n\n## M-2 · two\nkept\n';

test('appending keeps history', () => {
  assert.equal(keepsHistory(prior, prior), true);
  assert.equal(keepsHistory(prior, prior + '\n## M-3 · three\nnew\n'), true);
});

test('changing, adding or removing a recorded line breaks history', () => {
  assert.equal(keepsHistory(prior, prior.replace('kept', 'changed')), false);
  assert.equal(keepsHistory(prior, prior.replace('kept\n', '')), false);
  assert.equal(keepsHistory(prior, prior.replace('one\n', 'one\ninserted\n')), false);
  assert.equal(keepsHistory(prior, ''), false);
});

test('a line may change only when the new line carries the redaction marker', () => {
  const redacted = prior.replace('C:\\private\\path', `a private path ${REDACTION_MARKER}`);
  assert.equal(keepsHistory(prior, redacted), true);
  assert.equal(keepsHistory(prior, redacted + '## M-3 · three\n'), true);
  assert.equal(keepsHistory(prior, redacted.replace('kept', 'changed')), false);
  assert.equal(keepsHistory(prior, prior.replace('C:\\private\\path', 'elsewhere')), false);
});

test('a redaction may not merge or split recorded lines', () => {
  const merged = prior.replace('said at C:\\private\\path\n\n', `said ${REDACTION_MARKER}\n`);
  assert.equal(keepsHistory(prior, merged), false);
});

test('a line already redacted must stay identical', () => {
  const once = prior.replace('C:\\private\\path', `a private path ${REDACTION_MARKER}`);
  assert.equal(keepsHistory(once, once + '## M-3 · three\n'), true);
  assert.equal(keepsHistory(once, once.replace('a private path', 'a folder')), false);
  assert.equal(keepsHistory(once, once.replace('said at a private path', 'never said')), false);
});

test('a redaction may not make a line longer', () => {
  const rewritten = prior.replace('kept', `not kept, the opposite was decided ${REDACTION_MARKER}`);
  assert.equal(keepsHistory(prior, rewritten), false);
  const sameLength = prior.replace('C:\\private\\path', `${'x'.repeat('C:\\private\\path'.length)} ${REDACTION_MARKER}`);
  assert.equal(keepsHistory(prior, sameLength), true);
});
