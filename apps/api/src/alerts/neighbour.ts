import type { AlertFetch } from '../observability.js';

/**
 * matlao.com and staging look at each other every minute (M-172 addendum, TD-80). Matlao's own
 * watch stops with its server, and GitHub starts the check from outside far too seldom, so the
 * server that still runs is the one that can tell. It reads the two public health addresses only.
 */
export type Neighbour = { signal: string; origin: string };
const LIVE = 'https://matlao.com', STAGING = 'https://staging.matlao.com';

/** The site this one looks at. Any other address (a computer, a test, a practice copy) looks at none. */
export function neighbourOf(origin = process.env.APP_ORIGIN): Neighbour | null {
  const own = (origin ?? '').replace(/\/$/, '');
  if (own === STAGING) return { signal: 'site:live', origin: LIVE };
  if (own === LIVE) return { signal: 'site:staging', origin: STAGING };
  return null;
}

async function read(fetcher: AlertFetch, url: string, timeoutMs: number): Promise<{ status: number; body: Record<string, unknown> | null }> {
  try {
    const answer = await fetcher(url, { signal: AbortSignal.timeout(timeoutMs), headers: { 'user-agent': 'matlao-watch' } }) as Response;
    return { status: answer.status, body: await answer.json().catch(() => null) as Record<string, unknown> | null };
  } catch { return { status: 0, body: null }; }
}

/** What is wrong over there, in words that stay the same while it lasts. Null means all is well. */
export async function lookAt(neighbour: Neighbour, fetcher: AlertFetch, timeoutMs = 10_000): Promise<string | null> {
  const [ready, watch] = await Promise.all(['/api/health/ready', '/api/health/watch'].map((path) => read(fetcher, neighbour.origin + path, timeoutMs)));
  if (ready.status === 0) return 'it does not answer';
  if (ready.status === 403 || ready.status === 429) return `something in front of it refuses this look (${ready.status}), so it may be up`;
  if (ready.status !== 200 || ready.body?.status !== 'ready') return `it is not ready (${ready.status})`;
  // The rest only means something while the site is up.
  if (watch.status === 404) return null;
  if (watch.status !== 200) return 'its own watch cannot be read';
  if (watch.body?.status === 'not_watching') return 'its own watch has stopped';
  if (watch.body?.unheard === true) return 'something is wrong there and its alert reached nobody';
  return null;
}
