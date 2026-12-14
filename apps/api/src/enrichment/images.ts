// AI image generation for curated accounts (M-030). Staff write a detailed prompt and
// the worker asks OpenAI's Image API for a realistic photo, which then goes through
// the ordinary media pipeline (metadata stripped, re-encoded to WebP). The key is the
// operator's OPENAI_API_KEY; the model can be changed with MATLAO_IMAGE_MODEL.
import { EnrichmentConfigurationError } from './enrichment.js';
import { OPENAI_API, openAIFailure } from './openai.js';

/** Current at 11 December 2026: OpenAI's GPT Image 2.5 for quick work; Sunburst is the slower, more precise option.
 * OpenAI's pricing page also lists GPT Image 2.6 at the same prices, so an admin can choose it in AI settings. */
export const DEFAULT_IMAGE_MODEL = 'gpt-image-2.5-flare';
export const IMAGE_MODELS = ['gpt-image-2.5-flare', 'gpt-image-2.5-sunburst', 'gpt-image-2.6-flare', 'gpt-image-2.6-sunburst'] as const;
export const IMAGE_SIZES = ['1024x1024', '1024x1536', '1536x1024'] as const;
export const IMAGE_QUALITIES = ['medium', 'high', 'xhigh'] as const;
/** OpenAI's listed rates for these models, US dollars per million tokens, checked 11 December 2026. */
export const IMAGE_PRICES = { textInputPerMillion: 5, imageOutputPerMillion: 30 };

export type ImageRequest = { prompt: string; size: typeof IMAGE_SIZES[number]; quality: typeof IMAGE_QUALITIES[number] };
export type GeneratedImage = { bytes: Uint8Array; contentType: string; model: string; inputTokens: number; outputTokens: number };
export interface ImageGenerator { generate(request: ImageRequest): Promise<GeneratedImage> }

/** Realism and safety guidance added to every staff prompt. Staff text stays first. */
export const IMAGE_GUIDANCE = 'A natural, realistic photograph of the kind a real person would post: true-to-life skin, hair texture and lighting, ordinary everyday setting, no text, no watermark, no logos, no celebrities or identifiable real people. Keep the main subject centred with some space above and below, so a 4:5 portrait crop in the feed keeps it whole.';

export function imageEstimateUsd(inputTokens: number, outputTokens: number) {
  return Number(((inputTokens * IMAGE_PRICES.textInputPerMillion + outputTokens * IMAGE_PRICES.imageOutputPerMillion) / 1_000_000).toFixed(4));
}

export function openAIImageGenerator(options: { apiKey: string; model?: string; fetch?: typeof fetch; timeoutMs?: number }): ImageGenerator {
  const request = options.fetch ?? fetch;
  const model = options.model ?? DEFAULT_IMAGE_MODEL;
  return {
    async generate(input) {
      const response = await request(OPENAI_API + '/images/generations', {
        method: 'POST',
        headers: { authorization: 'Bearer ' + options.apiKey, 'content-type': 'application/json' },
        body: JSON.stringify({ model, prompt: input.prompt + '\n\n' + IMAGE_GUIDANCE, size: input.size, quality: input.quality, n: 1, output_format: 'png' }),
        signal: AbortSignal.timeout(options.timeoutMs ?? 240_000),
      });
      if (!response.ok) throw await openAIFailure('image generation', response);
      const data = await response.json() as { data?: { b64_json?: unknown }[]; usage?: { input_tokens?: unknown; output_tokens?: unknown } };
      const encoded = data.data?.[0]?.b64_json;
      if (typeof encoded !== 'string' || !encoded) throw new Error('OpenAI returned no image.');
      const bytes = Buffer.from(encoded, 'base64');
      if (bytes.byteLength < 1000 || bytes.byteLength > 40 * 1024 * 1024) throw new Error('OpenAI returned an image of an unexpected size.');
      const tokens = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.round(value) : 0;
      return { bytes: new Uint8Array(bytes), contentType: 'image/png', model, inputTokens: tokens(data.usage?.input_tokens), outputTokens: tokens(data.usage?.output_tokens) };
    },
  };
}

/** The worker's generator, or null when the operator has not set an OpenAI key. */
export function loadImageGenerator(env: NodeJS.ProcessEnv = process.env, model?: string): ImageGenerator | null {
  const apiKey = env.OPENAI_API_KEY?.trim();
  if (!apiKey) return null;
  // An empty value (compose passes one when unset) means the default.
  const chosen = model ?? (env.MATLAO_IMAGE_MODEL?.trim() || DEFAULT_IMAGE_MODEL);
  if (!(IMAGE_MODELS as readonly string[]).includes(chosen)) throw new EnrichmentConfigurationError('MATLAO_IMAGE_MODEL must be one of ' + IMAGE_MODELS.join(', ') + '.');
  return openAIImageGenerator({ apiKey, model: chosen });
}
