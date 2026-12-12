import assert from 'node:assert/strict';
import test from 'node:test';
import { articleSuggestions } from '../dist/admin/article-health.js';

const now = new Date('2026-12-11T12:00:00Z');
const counts = { blocked: 0, failed: 0, pendingOldestMinutes: null, articlesWriting: 0, articlesNeedingStaff: 0 };
const worker = { autoArticles: true, transcription: true, writers: { openai: true, anthropic: true }, reportedAt: '2026-12-11T11:59:00Z' };

test('health suggestions say what to do, in plain words, without keys or content (M-027)', () => {
  assert.deepEqual(articleSuggestions({ now, worker, writer: 'anthropic', limit: null, counts }).map(item => item.text), ['Everything looks healthy. Nothing needs doing.']);
  assert.match(articleSuggestions({ now, worker: null, writer: 'openai', limit: null, counts })[0].text, /never reported/);
  const stale = articleSuggestions({ now, worker: { ...worker, reportedAt: '2026-12-11T11:00:00Z' }, writer: 'openai', limit: null, counts });
  assert.ok(stale.some(item => /restart/.test(item.text) && item.level === 'action'));
  const keyless = articleSuggestions({ now, worker: { ...worker, writers: { openai: true, anthropic: false } }, writer: 'anthropic', limit: null, counts });
  assert.ok(keyless.some(item => /Anthropic/.test(item.text) && /has no key/.test(item.text) && item.link === '/admin/settings/keys/'));
  const credit = articleSuggestions({ now, worker, writer: 'openai', limit: { provider: 'openai', reason: 'credit' }, counts: { ...counts, pendingOldestMinutes: 90 } });
  assert.ok(credit.some(item => /Add credit/.test(item.text) && /resume by themselves/.test(item.text)));
  assert.ok(!credit.some(item => /oldest waiting job/.test(item.text)), 'a known limit explains the wait');
  const backlog = articleSuggestions({ now, worker, writer: 'openai', limit: null, counts: { ...counts, blocked: 2, articlesNeedingStaff: 3 } });
  assert.ok(backlog.some(item => /2 jobs are waiting/.test(item.text)));
  assert.ok(backlog.some(item => /3 live posts have no article/.test(item.text) && item.link === '/admin/articles/'));
  const off = articleSuggestions({ now, worker: { ...worker, autoArticles: false, writers: { openai: false, anthropic: false } }, writer: 'openai', limit: null, counts });
  assert.ok(off.some(item => /Posts still go live/.test(item.text)));
  assert.ok(!off.some(item => /OPENAI_API_KEY/.test(item.text)));
});
