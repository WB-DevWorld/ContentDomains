import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAiControls, defaultAiControls, imageCostUsd, AiControlsError } from '../dist/enrichment/ai-controls.js';
import { markdownRows, dollars, openAIModelPrice, openAIImagePrice, openAIPerMinute, anthropicModelPrice, comparePrices, applyPrices, checkPrices, refreshCheck } from '../dist/enrichment/price-check.js';
import { defaultArticleSettings } from '../dist/enrichment/settings.js';

// Shaped like the providers' public Markdown pricing pages on 11 December 2026.
const openAIPage = `# Pricing
## Text tokens
Prices per 1M tokens.
| Model | Input | Output | Cached input |
| --- | --- | --- | --- |
| \`gpt-6.2-astra\` | $8.00 | $40.00 | $0.40 |
| gpt-6.2-sol | $2.50 | $10.00 | $0.10 |
| gpt-6.1-terra | $1.00 | $5.00 | $0.05 |
| gpt-6-luna | $0.10 | $0.50 | $0.01 |
## Batch
| Model | Input | Output |
| --- | --- | --- |
| gpt-6.2-sol | $1.25 | $5.00 |
## Images
| Model | Modality | Input | Output | Cached input |
| --- | --- | --- | --- | --- |
| gpt-image-2.5-flare | Image | $8.00 | $30.00 | $2.00 |
| gpt-image-2.5-flare | Text | $5.00 | - | $1.25 |
| gpt-image-2.5-sunburst | Image | $8.00 | $120.00 | $2.00 |
| gpt-image-2.5-sunburst | Text | $5.00 | - | $1.25 |
## Transcription
| Model | Use case | Input | Output | Estimated cost |
| --- | --- | --- | --- | --- |
| gpt-transcribe | Transcription | - | - | $0.0045 per minute |
`;
const anthropicPage = `| Model | Base input tokens | 5m cache writes | 1h cache writes | Cache hits and refreshes | Output tokens |
| :---- | :---- | :---- | :---- | :---- | :---- |
| Claude Opus 5.5 | $4 / MTok | $5 / MTok | $8 / MTok | $0.20 / MTok<sup>2</sup> | $20 / MTok |
| Claude Opus 5 | $5 / MTok | $6.25 / MTok | $10 / MTok | $0.50 / MTok | $25 / MTok |
| Claude Sonnet 5.5 | $2 / MTok | $2.50 / MTok | $4 / MTok | $0.10 / MTok<sup>2</sup> | $10 / MTok |
| Claude Haiku 5.5 (for prompts up to 100,000 tokens) | $0.10 / MTok | $0.125 / MTok | $0.20 / MTok | $0.01 / MTok | $0.50 / MTok |
| Claude Haiku 5.5 (for prompts over 100,000 tokens) | $0.50 / MTok | $0.625 / MTok | $1 / MTok | $0.05 / MTok | $2.50 / MTok |
`;

test('AI settings: every feature can be turned off, with a budget and editable image prices (M-032)', () => {
  const defaults = defaultAiControls();
  assert.deepEqual(defaults.features, { articles: true, rewrites: true, images: true });
  assert.equal(defaults.monthlyBudgetUsd, null);
  const parsed = parseAiControls({ features: { images: false }, monthlyBudgetUsd: 25.5, imagePrices: { 'gpt-image-2.5-flare': { textInputPerMillion: 5, imageOutputPerMillion: 32 } }, autoUpdatePrices: true });
  assert.deepEqual(parsed.features, { articles: true, rewrites: true, images: false });
  assert.equal(parsed.monthlyBudgetUsd, 25.5);
  assert.equal(parsed.imagePrices['gpt-image-2.5-flare'].imageOutputPerMillion, 32);
  assert.throws(() => parseAiControls({ features: { images: 'no' } }), AiControlsError);
  assert.throws(() => parseAiControls({ imageModel: 'dall-e' }), /listed image model/);
  assert.throws(() => parseAiControls({ monthlyBudgetUsd: -1 }), /monthly budget/);
  assert.equal(imageCostUsd({ textInputPerMillion: 5, imageOutputPerMillion: 30 }, 100, 6000), 0.1805);
});

test('published prices are read from the providers’ Markdown pages, never guessed', () => {
  const rows = markdownRows(openAIPage);
  assert.equal(dollars('$0.20 / MTok<sup>2</sup>'), 0.2);
  assert.equal(dollars('-'), null);
  // The first row for a model is the Standard tier, not Batch.
  assert.deepEqual(openAIModelPrice(rows, 'gpt-6.2-sol'), { inputPerMillion: 2.5, outputPerMillion: 10 });
  assert.deepEqual(openAIModelPrice(rows, 'gpt-6.2-astra'), { inputPerMillion: 8, outputPerMillion: 40 });
  assert.deepEqual(openAIImagePrice(rows, 'gpt-image-2.5-flare'), { textInputPerMillion: 5, imageOutputPerMillion: 30 });
  assert.deepEqual(openAIPerMinute(rows, 'gpt-transcribe'), { perMinute: 0.0045 });
  assert.equal(openAIModelPrice(rows, 'gpt-unknown'), null);
  const claude = markdownRows(anthropicPage);
  // "Claude Opus 5" must not match "Claude Opus 5.5", and Haiku uses its standard-length row.
  assert.deepEqual(anthropicModelPrice(claude, 'Claude Opus 5.5'), { inputPerMillion: 4, outputPerMillion: 20 });
  assert.deepEqual(anthropicModelPrice(claude, 'Claude Haiku 5.5'), { inputPerMillion: 0.1, outputPerMillion: 0.5 });
});

test('a price check shows what changed; small changes apply automatically, big ones wait for an admin', async () => {
  const articles = defaultArticleSettings();
  const controls = defaultAiControls();
  const check = comparePrices({ openai: openAIPage, anthropic: anthropicPage }, articles, controls);
  const sol = check.items.find(item => item.key === 'writer:gpt-6.2-sol')!;
  assert.deepEqual([sol.changed, sol.published], [true, { inputPerMillion: 2.5, outputPerMillion: 10 }]);
  assert.equal(check.items.find(item => item.key === 'writer:claude-opus-5-5')!.changed, false);
  assert.equal(check.items.find(item => item.key === 'image:gpt-image-2.6-flare')!.published, null);
  const sunburst = check.items.find(item => item.key === 'image:gpt-image-2.5-sunburst')!;
  assert.equal(sunburst.changed, true);
  const automatic = applyPrices(check, articles, controls, { automatic: true });
  assert.deepEqual(automatic.applied, ['writer:gpt-6.2-sol']);
  // Output 30 -> 120 is four times the stored price: held for review.
  assert.deepEqual(automatic.held, ['image:gpt-image-2.5-sunburst']);
  assert.equal(automatic.articles.prices['gpt-6.2-sol'].inputPerMillion, 2.5);
  assert.equal(articles.prices['gpt-6.2-sol'].inputPerMillion, 2, 'the input settings are not changed in place');
  const manual = applyPrices(check, articles, controls, { automatic: false, keys: ['image:gpt-image-2.5-sunburst'] });
  assert.deepEqual(manual.applied, ['image:gpt-image-2.5-sunburst']);
  assert.equal(manual.controls.imagePrices['gpt-image-2.5-sunburst'].imageOutputPerMillion, 120);
  assert.equal(refreshCheck(check, automatic.articles, controls).items.find(item => item.key === 'writer:gpt-6.2-sol')!.changed, false);
});

test('an unreachable price page is reported and changes nothing', async () => {
  const fetcher = (async (url: string) => {
    if (url.includes('openai')) throw new Error('network down');
    return new Response(anthropicPage, { status: 200 });
  }) as unknown as typeof fetch;
  const check = await checkPrices(defaultArticleSettings(), defaultAiControls(), fetcher);
  assert.deepEqual(check.sources.map(source => [source.provider, source.ok]), [['openai', false], ['anthropic', true]]);
  assert.ok(check.items.filter(item => item.provider === 'openai').every(item => item.published === null && !item.changed));
  assert.ok(check.items.find(item => item.key === 'writer:claude-sonnet-5-5')!.published);
});
