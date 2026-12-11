import assert from 'node:assert/strict';
import test from 'node:test';
import { loadEnrichment, ProviderLimitError } from '../dist/enrichment/enrichment.js';
import '../dist/enrichment/providers.js';
import { openAITranscriber, openAIWriter, parseArticleResponse, DEFAULT_OPENAI_ARTICLE_MODEL, DEFAULT_TRANSCRIBE_MODEL } from '../dist/enrichment/openai.js';
import { claudeWriter } from '../dist/enrichment/anthropic.js';
import { openAIImageGenerator, loadImageGenerator, IMAGE_GUIDANCE, imageEstimateUsd } from '../dist/enrichment/images.js';
import { articleCost, articleEstimates, defaultArticleSettings, parseArticleSettings } from '../dist/enrichment/settings.js';

const source = { transcript: 'I braided these knotless braids in Osu.', caption: 'Knotless', privateContext: 'Client asked for no photos of her face.', collectionName: 'Braids', placeName: 'Osu, Accra', domain: 'hair' };

function completed(text: string) {
  return { status: 'completed', output: [{ type: 'reasoning' }, { type: 'message', content: [{ type: 'output_text', text }] }] };
}

test('each provider needs its own key, and Claude writes while OpenAI transcribes', () => {
  assert.throws(() => loadEnrichment({ MATLAO_AUTO_ARTICLES: 'true' }), /OPENAI_API_KEY is required/);
  const openai = loadEnrichment({ MATLAO_AUTO_ARTICLES: 'true', OPENAI_API_KEY: 'test-key' });
  assert.deepEqual(openai?.labels, { transcribeProvider: 'openai', transcribeModel: DEFAULT_TRANSCRIBE_MODEL, writerProvider: 'openai', writerModel: DEFAULT_OPENAI_ARTICLE_MODEL });
  assert.throws(() => loadEnrichment({ MATLAO_AUTO_ARTICLES: 'true', OPENAI_API_KEY: 'test-key' }, { writer: 'anthropic', model: 'claude-opus-5-5' }), /ANTHROPIC_API_KEY is required/);
  const claude = loadEnrichment({ MATLAO_AUTO_ARTICLES: 'true', OPENAI_API_KEY: 'test-key', ANTHROPIC_API_KEY: 'test-key' }, { writer: 'anthropic', model: 'claude-sonnet-5-5' });
  assert.equal(claude?.labels?.writerProvider, 'anthropic');
  assert.equal(claude?.labels?.writerModel, 'claude-sonnet-5-5');
  assert.equal(claude?.labels?.transcribeProvider, 'openai');
});

test('transcription sends the narration as a named audio file and returns its text', async () => {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const provider = openAITranscriber({ apiKey: 'test-key', language: 'en', fetch: (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify({ text: 'Hello from Osu.' }), { status: 200 });
  }) as typeof fetch });
  assert.equal(await provider.transcribe(new Uint8Array([1, 2, 3]), 'audio/mpeg'), 'Hello from Osu.');
  assert.equal(calls[0].url, 'https://api.openai.com/v1/audio/transcriptions');
  assert.equal((calls[0].init.headers as Record<string, string>).Authorization, 'Bearer test-key');
  const form = calls[0].init.body as FormData;
  assert.equal((form.get('file') as File).name, 'narration.mp3');
  assert.equal(form.get('model'), DEFAULT_TRANSCRIBE_MODEL);
  assert.equal(form.get('language'), 'en');
});

test('article writing asks for strict JSON, sends private context only as material, and never stores', async () => {
  let body: any;
  const provider = openAIWriter({ apiKey: 'test-key', fetch: (async (_url: string, init: RequestInit) => {
    body = JSON.parse(String(init.body));
    return new Response(JSON.stringify({ ...completed(JSON.stringify({ article: 'Words.', grounded: true, reason: '' })), usage: { input_tokens: 900, output_tokens: 2100 } }), { status: 200 });
  }) as typeof fetch });
  assert.deepEqual(await provider.write(source), { article: 'Words.', grounded: true, reason: undefined, keywords: [], usage: { inputTokens: 900, outputTokens: 2100 } });
  assert.equal(body.model, DEFAULT_OPENAI_ARTICLE_MODEL);
  assert.equal(body.store, false);
  assert.equal(body.text.format.type, 'json_schema');
  assert.equal(body.text.format.strict, true);
  assert.match(body.input[0].content, /never quote it/);
  assert.match(body.input[1].content, /private_context/);
});

test('errors never carry the key, refusals go to review, and truncation retries', async () => {
  const failing = openAITranscriber({ apiKey: 'secret-key-value', fetch: (async () => new Response('{"error":"rate"}', { status: 429 })) as typeof fetch });
  await assert.rejects(failing.transcribe(new Uint8Array(), 'audio/mpeg'), (error: any) => error instanceof ProviderLimitError && error.reason === 'rate_limit' && !error.message.includes('secret-key-value'));
  const empty = openAITranscriber({ apiKey: 'secret-key-value', fetch: (async () => new Response('{"error":{"code":"insufficient_quota"}}', { status: 429 })) as typeof fetch });
  await assert.rejects(empty.transcribe(new Uint8Array(), 'audio/mpeg'), (error: any) => error instanceof ProviderLimitError && error.reason === 'credit');
  const down = openAITranscriber({ apiKey: 'secret-key-value', fetch: (async () => new Response('{}', { status: 500 })) as typeof fetch });
  await assert.rejects(down.transcribe(new Uint8Array(), 'audio/mpeg'), (error: Error) => /HTTP 500/.test(error.message) && !(error instanceof ProviderLimitError) && !error.message.includes('secret-key-value'));
  assert.deepEqual(parseArticleResponse({ status: 'completed', output: [{ type: 'message', content: [{ type: 'refusal', refusal: 'No.' }] }] }), { article: '', grounded: false, reason: 'refusal', usage: { inputTokens: 0, outputTokens: 0 } });
  assert.equal(parseArticleResponse({ status: 'incomplete', incomplete_details: { reason: 'content_filter' } }).grounded, false);
  assert.throws(() => parseArticleResponse({ status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' } }), /before it was complete/);
  assert.throws(() => parseArticleResponse(completed('not json')), /not valid JSON/);
  assert.throws(() => parseArticleResponse(completed('{"article":3,"grounded":true}')), /wrong shape/);
});

test('Claude writes from the same brief with strict JSON, and a refusal goes to review', async () => {
  let params: any;
  const reply = (stop_reason: string, text: string) => ({ stream: (value: any) => { params = value; return { finalMessage: async () => ({ stop_reason, content: [{ type: 'text', text }], usage: { input_tokens: 800, output_tokens: 1900 } }) }; } });
  const writer = claudeWriter({ apiKey: 'test-key', model: 'claude-opus-5-5', messages: reply('end_turn', JSON.stringify({ article: 'Words.', grounded: true, reason: '' })) });
  assert.deepEqual(await writer.write(source), { article: 'Words.', grounded: true, reason: undefined, keywords: [], usage: { inputTokens: 800, outputTokens: 1900 } });
  assert.equal(params.model, 'claude-opus-5-5');
  assert.equal(params.output_config.format.type, 'json_schema');
  assert.match(params.system, /never quote it/);
  assert.equal(params.fallbacks, 'default');
  assert.equal(params.thinking, undefined);
  const haiku = claudeWriter({ apiKey: 'test-key', model: 'claude-haiku-5-5', messages: reply('refusal', '') });
  assert.equal((await haiku.write(source)).grounded, false);
  assert.equal(params.fallbacks, undefined);
  await assert.rejects(claudeWriter({ apiKey: 'k', messages: reply('max_tokens', '{') }).write(source), /before it was complete/);
  const throwing = (status: number, message: string) => ({ stream: () => ({ finalMessage: async () => { throw Object.assign(new Error(message), { status }); } }) });
  for (const [status, message, reason] of [[429, 'rate', 'rate_limit'], [529, 'overloaded', 'overloaded'], [400, 'Your credit balance is too low', 'credit']] as const) {
    await assert.rejects(claudeWriter({ apiKey: 'k', messages: throwing(status, message) as any }).write(source), (error: any) => error instanceof ProviderLimitError && error.reason === reason);
  }
  await assert.rejects(claudeWriter({ apiKey: 'k', messages: throwing(400, 'bad request') as any }).write(source), (error: any) => !(error instanceof ProviderLimitError));
});

test('admin settings accept only listed models and sane prices, and estimate each option', () => {
  const defaults = defaultArticleSettings();
  assert.throws(() => parseArticleSettings({ writer: 'gemini' }), /ChatGPT or Claude/);
  assert.throws(() => parseArticleSettings({ writer: 'anthropic', models: { anthropic: 'claude-made-up' } }), /listed/);
  assert.throws(() => parseArticleSettings({ writer: 'openai', prices: { 'gpt-6.2-sol': { inputPerMillion: -1, outputPerMillion: 1 } } }), /price/);
  const chosen = parseArticleSettings({ writer: 'anthropic', models: { anthropic: 'claude-sonnet-5-5' }, prices: { 'claude-sonnet-5-5': { inputPerMillion: 3, outputPerMillion: 12 } } });
  assert.equal(chosen.models.anthropic, 'claude-sonnet-5-5');
  assert.equal(chosen.models.openai, defaults.models.openai);
  // Two minutes of audio at $0.0045 a minute, plus one million input tokens at $3.
  assert.equal(articleCost(chosen, 'claude-sonnet-5-5', { audioSeconds: 120, inputTokens: 1000000, outputTokens: 0 }), 3.009);
  const options = articleEstimates(chosen);
  assert.deepEqual(options.map(option => option.provider), ['openai', 'anthropic']);
  assert.ok(options.every(option => option.models.every(model => model.estimatePerArticle > 0)));
});

test('AI photos for curated accounts: one OpenAI image request, realism guidance, limits pause (M-030)', async () => {
  let sent: any, url = '';
  const png = Buffer.alloc(4000, 7).toString('base64');
  const generator = openAIImageGenerator({ apiKey: 'secret-key-value', fetch: (async (target: string, init: any) => { url = target; sent = JSON.parse(init.body); return new Response(JSON.stringify({ data: [{ b64_json: png }], usage: { input_tokens: 120, output_tokens: 6000 } })); }) as any });
  const image = await generator.generate({ prompt: 'A woman in Accra with shoulder-length knotless braids, smiling in a salon chair, warm afternoon light.', size: '1024x1536', quality: 'high' });
  assert.match(url, /\/images\/generations$/);
  assert.equal(sent.model, 'gpt-image-2.5-flare');
  assert.equal(sent.size, '1024x1536');
  assert.ok(sent.prompt.startsWith('A woman in Accra') && sent.prompt.endsWith(IMAGE_GUIDANCE));
  assert.deepEqual([image.bytes.byteLength, image.inputTokens, image.outputTokens, image.contentType], [4000, 120, 6000, 'image/png']);
  assert.equal(imageEstimateUsd(0, 1_000_000), 30);
  const empty = openAIImageGenerator({ apiKey: 'secret-key-value', fetch: (async () => new Response('{"error":{"code":"insufficient_quota"}}', { status: 429 })) as any });
  await assert.rejects(empty.generate({ prompt: 'x'.repeat(30), size: '1024x1024', quality: 'medium' }), (error: any) => error instanceof ProviderLimitError && error.reason === 'credit' && !error.message.includes('secret-key-value'));
  assert.equal(loadImageGenerator({}), null);
  assert.throws(() => loadImageGenerator({ OPENAI_API_KEY: 'k', MATLAO_IMAGE_MODEL: 'made-up' }), /MATLAO_IMAGE_MODEL/);
});
