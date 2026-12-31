import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanArticle, enrich, hasSpeech, loadEnrichment, registerTranscriber, registerWriter, wordCount } from '../dist/enrichment/enrichment.js';

test('automatic articles stay off unless explicitly enabled with a known provider', () => {
  assert.equal(loadEnrichment({}), null);
  assert.equal(loadEnrichment({ MATLAO_AUTO_ARTICLES: 'false' }), null);
  assert.throws(() => loadEnrichment({ MATLAO_AUTO_ARTICLES: '1' }), /true or false/);
  assert.throws(() => loadEnrichment({ MATLAO_AUTO_ARTICLES: 'true', MATLAO_TRANSCRIBE_PROVIDER: 'missing' }), /No transcription provider/);
  registerTranscriber('test-ears', () => ({ provider: 'test-ears', model: 'ears-1', transcribe: async () => 'heard' }));
  registerWriter('test-pen', (_env, model) => ({ provider: 'test-pen', model: model ?? 'pen-default', write: async () => ({ article: '', grounded: false }) }));
  assert.throws(() => loadEnrichment({ MATLAO_AUTO_ARTICLES: 'true', MATLAO_TRANSCRIBE_PROVIDER: 'test-ears', MATLAO_ARTICLE_PROVIDER: 'missing' }), /No article provider/);
  const fromEnv = loadEnrichment({ MATLAO_AUTO_ARTICLES: 'true', MATLAO_TRANSCRIBE_PROVIDER: 'test-ears', MATLAO_ARTICLE_PROVIDER: 'test-pen' });
  assert.deepEqual(fromEnv?.labels, { transcribeProvider: 'test-ears', transcribeModel: 'ears-1', writerProvider: 'test-pen', writerModel: 'pen-default' });
  // An admin's choice in settings wins over the operator's default writer.
  assert.throws(() => loadEnrichment({ MATLAO_AUTO_ARTICLES: 'true', MATLAO_TRANSCRIBE_PROVIDER: 'test-ears', MATLAO_ARTICLE_PROVIDER: 'test-pen' }, { writer: 'nobody' }), /No article provider/);
  const chosen = loadEnrichment({ MATLAO_AUTO_ARTICLES: 'true', MATLAO_TRANSCRIBE_PROVIDER: 'test-ears' }, { writer: 'test-pen', model: 'pen-2' });
  assert.equal(chosen?.labels?.writerModel, 'pen-2');
});

test('articles are plain text, and an empty transcript or a short article goes to a person', async () => {
  assert.equal(cleanArticle('<script>x</script>'), null);
  assert.equal(cleanArticle('  Plain words.  '), 'Plain words.');
  assert.equal(wordCount('Knotless braids, done in Osu.'), 5);
  const source = { caption: '', privateContext: '', collectionName: 'Braids', placeName: 'Osu, Accra', domain: 'hair' };
  const silent = { transcribe: async () => '   ', write: async () => { throw new Error('must not write'); } };
  assert.equal((await enrich(silent, new Uint8Array(), 'audio/mpeg', source)).kind, 'review');
  const short = { transcribe: async () => 'Some words.', write: async () => ({ article: 'Only a few words.', grounded: true }) };
  assert.equal((await enrich(short, new Uint8Array(), 'audio/mpeg', source)).kind, 'review');
});

test('silence and music are not taken for somebody talking, and no article is paid for them (M-221)', async () => {
  for (const text of ['', '[Music]', '(upbeat music) [Applause] *humming*', 'Thank you for watching.', '♪ ♪ ♪']) assert.equal(hasSpeech(text), false, text);
  assert.equal(hasSpeech('I did these knotless braids at home on Sunday.'), true);
  const source = { caption: 'Braids', privateContext: '', collectionName: 'Hair', placeName: 'Osu', domain: 'hair' } as any;
  const heard: string[] = [];
  const silent = await enrich({ transcribe: async () => '[Music]', write: async () => { throw new Error('must not write'); } } as any, new Uint8Array([1]), 'audio/mpeg', source, async words => { heard.push(words); });
  assert.equal(silent.kind === 'review' && silent.noSpeech, true);
  assert.equal(silent.transcript, null);
  assert.deepEqual(heard, []);
  const order: string[] = [];
  await enrich({ transcribe: async () => 'I did these knotless braids at home.', write: async () => { order.push('write'); return { article: 'short', grounded: true }; } } as any, new Uint8Array([1]), 'audio/mpeg', source, async () => { order.push('heard'); });
  assert.deepEqual(order, ['heard', 'write'], 'the words are saved before the article is written');
});
