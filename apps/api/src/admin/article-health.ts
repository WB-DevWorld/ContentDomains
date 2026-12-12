/**
 * Plain-language suggestions for the admin article health panel (M-027). Pure and
 * content-free: it reads counts and worker status only, never keys or post text.
 */
export type WorkerStatus = { autoArticles: boolean; transcription: boolean; writers: { openai: boolean; anthropic: boolean }; reportedAt: string;
  sources?: { openai: 'matlao' | 'server' | 'none'; anthropic: 'matlao' | 'server' | 'none'; autoArticles: 'matlao' | 'server' };
  server?: { openai: boolean; anthropic: boolean; autoArticles: boolean }; unreadable?: ('openai' | 'anthropic')[]; settingsKey?: boolean } | null;
export type ProviderLimit = { provider: string; reason: 'rate_limit' | 'credit' | 'overloaded'; message?: string; since?: string; lastSeen?: string } | null;
export type HealthCounts = { blocked: number; failed: number; pendingOldestMinutes: number | null; articlesWriting: number; articlesNeedingStaff: number };
export type Suggestion = { level: 'action' | 'info'; text: string; link?: string };

const PROVIDER: Record<string, string> = { openai: 'OpenAI', anthropic: 'Anthropic' };

export function articleSuggestions(input: { now: Date; worker: WorkerStatus; writer: 'openai' | 'anthropic'; limit: ProviderLimit; counts: HealthCounts }): Suggestion[] {
  const { now, worker, writer, limit, counts } = input;
  const out: Suggestion[] = [];
  if (!worker) {
    out.push({ level: 'action', text: 'The worker has never reported. Ask the operator to start the Matlao worker so posts and articles are processed.' });
    return out;
  }
  if (now.getTime() - new Date(worker.reportedAt).getTime() > 5 * 60_000) {
    out.push({ level: 'action', text: 'The worker has not checked in for over five minutes. Ask the operator to check that it is running and restart it if needed.' });
  }
  if (!worker.autoArticles) {
    out.push({ level: 'info', text: 'Automatic articles are off. Posts still go live; an admin can turn the AI writer on in Keys and automatic articles.', link: '/admin/settings/keys/' });
  } else {
    if (!worker.transcription) out.push({ level: 'action', text: 'Narrations cannot be transcribed because no OpenAI key is set. An admin can add one in Keys and automatic articles.', link: '/admin/settings/keys/' });
    if (!worker.writers[writer]) out.push({ level: 'action', text: `The chosen writer (${PROVIDER[writer]}) has no key. An admin can add one in Keys and automatic articles, or choose a writer whose key is set.`, link: '/admin/settings/keys/' });
  }
  if (limit) {
    const who = PROVIDER[limit.provider] ?? limit.provider;
    const text = limit.reason === 'credit'
      ? `${who} has run out of credit or quota. Add credit or raise the limit in the ${who} account. Paused articles resume by themselves once it is restored.`
      : limit.reason === 'rate_limit'
        ? `${who} is limiting how fast Matlao can send requests. Nothing is needed unless this lasts; paused articles resume by themselves. If it keeps happening, raise the rate limit in the ${who} account.`
        : `${who} is overloaded. Nothing is needed; paused articles resume by themselves when it recovers.`;
    out.push({ level: limit.reason === 'credit' ? 'action' : 'info', text });
  }
  if (counts.blocked > 0) out.push({ level: 'action', text: `${counts.blocked} job${counts.blocked === 1 ? ' is' : 's are'} waiting for a server setting. They are retried every few minutes and resume once the setting is fixed.` });
  if (counts.failed > 0) out.push({ level: 'info', text: `${counts.failed} job${counts.failed === 1 ? '' : 's'} failed in the last 24 hours. Their posts are live; check the articles list for posts without an article.`, link: '/admin/articles/' });
  if (counts.pendingOldestMinutes !== null && counts.pendingOldestMinutes > 30 && !limit) out.push({ level: 'action', text: `The oldest waiting job has waited ${Math.round(counts.pendingOldestMinutes)} minutes. Ask the operator to check the worker.` });
  if (counts.articlesNeedingStaff > 0) out.push({ level: 'info', text: `${counts.articlesNeedingStaff} live post${counts.articlesNeedingStaff === 1 ? ' has' : 's have'} no article yet. Generate them with the AI writer or write them by hand.`, link: '/admin/articles/' });
  if (!out.length) out.push({ level: 'info', text: 'Everything looks healthy. Nothing needs doing.' });
  return out;
}
