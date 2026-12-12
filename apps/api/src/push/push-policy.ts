/**
 * When Matlao sends a push message (M-061). Owner asked the AI to suggest the events
 * (12 December 2026); these defaults follow that suggestion and members can switch each
 * group off. Ghana keeps UTC all year, so Accra hours are UTC hours.
 */
export type PushGroup = 'replies' | 'posts' | 'featured' | 'followers';
export type PushSettings = Record<PushGroup, boolean>;
export const PUSH_GROUPS: PushGroup[] = ['replies', 'posts', 'featured', 'followers'];
export const DEFAULT_PUSH_SETTINGS: PushSettings = { replies: true, posts: true, featured: true, followers: true };

export const QUIET_START_HOUR = 22; // 10 PM Accra
export const QUIET_END_HOUR = 7;    // 7 AM Accra
export const DIGEST_HOUR = 19;      // 7 PM Accra: one summary of new followers
export const DAILY_LIMIT = 5;
export const MAX_AGE_MS = 24 * 60 * 60 * 1000;

export function groupOf(kind: string): PushGroup {
  if (kind === 'comment' || kind === 'reply') return 'replies';
  if (kind === 'featured') return 'featured';
  if (kind === 'follow') return 'followers';
  return 'posts';
}

export function readPushSettings(value: unknown): PushSettings {
  const record = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
  return Object.fromEntries(PUSH_GROUPS.map(group => [group, typeof record[group] === 'boolean' ? record[group] : DEFAULT_PUSH_SETTINGS[group]])) as PushSettings;
}

export function parsePushSettings(value: unknown): PushSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Send the notification settings as an object.');
  for (const [key, item] of Object.entries(value)) {
    if (!PUSH_GROUPS.includes(key as PushGroup)) throw new Error(`Unknown notification group: ${key}.`);
    if (typeof item !== 'boolean') throw new Error(`${key} must be true or false.`);
  }
  return readPushSettings(value);
}

export function isQuiet(now: Date) {
  const hour = now.getUTCHours();
  return hour >= QUIET_START_HOUR || hour < QUIET_END_HOUR;
}

export function startOfAccraDay(now: Date) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

export type Pending = { id: string; kind: string; title: string; body: string; postId: string | null; createdAt: Date };
export type Plan = { skip: string[]; send: Pending[]; digest: Pending[] };

/** Splits one member's pending notifications into what to drop, send now, and summarise as new followers. Anything else waits. */
export function plan(pending: Pending[], settings: PushSettings, now: Date, sentToday: number): Plan {
  const out: Plan = { skip: [], send: [], digest: [] };
  const quiet = isQuiet(now);
  for (const item of pending) {
    if (now.getTime() - item.createdAt.getTime() > MAX_AGE_MS || !settings[groupOf(item.kind)]) { out.skip.push(item.id); continue; }
    if (groupOf(item.kind) === 'followers') { if (!quiet && now.getUTCHours() >= DIGEST_HOUR) out.digest.push(item); continue; }
    if (quiet) continue;
    out.send.push(item);
  }
  // Over the daily limit, messages are dropped rather than saved up; they stay in Activity.
  const room = Math.max(0, DAILY_LIMIT - sentToday);
  if (room === 0) { out.skip.push(...out.send.map(item => item.id), ...out.digest.map(item => item.id)); out.send = []; out.digest = []; }
  else if (out.send.length && out.digest.length && room === 1) { out.skip.push(...out.digest.map(item => item.id)); out.digest = []; }
  return out;
}

export type PushMessage = { title: string; body: string; url: string; tag: string };

/** One message for several updates at once, so a quiet night or a busy hour does not buzz the phone repeatedly. */
export function messageFor(items: Pending[]): PushMessage {
  const latest = [...items].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0]!;
  if (items.length === 1) return { title: latest.title, body: latest.body, url: latest.postId ? `/post/?id=${latest.postId}` : '/activity/', tag: 'matlao-' + latest.id };
  return { title: `${items.length} new updates on Matlao`, body: latest.title, url: '/activity/', tag: 'matlao-updates' };
}

export function digestFor(items: Pending[]): PushMessage {
  return { title: items.length === 1 ? 'A new follower' : `${items.length} new followers`, body: items.length === 1 ? items[0]!.body : 'See who followed you today.', url: '/activity/', tag: 'matlao-followers' };
}
