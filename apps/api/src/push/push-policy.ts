/**
 * When Matlao sends a push message (M-061). Owner asked the AI to suggest the events
 * (12 December 2026); these defaults follow that suggestion and members can switch each
 * group off. Ghana keeps UTC all year, so Accra hours are UTC hours.
 */
export type PushGroup = 'comments' | 'likes' | 'follows' | 'enquiries' | 'updates';
export type PushSettings = Record<PushGroup, boolean>;
export const PUSH_GROUPS: PushGroup[] = ['comments', 'likes', 'follows', 'enquiries', 'updates'];
export const DEFAULT_PUSH_SETTINGS: PushSettings = { comments: true, likes: true, follows: true, enquiries: true, updates: true };

export const QUIET_START_HOUR = 22; // 10 PM Accra
export const QUIET_END_HOUR = 7;    // 7 AM Accra
export const DIGEST_HOUR = 19;      // 7 PM Accra: one summary of new followers and likes
export const DAILY_LIMIT = 5;
export const MAX_AGE_MS = 24 * 60 * 60 * 1000;

/**
 * Which notification kinds each switch covers (owner, 12 December 2026, 23:32 Accra): members
 * can turn off follows, likes, comments and enquiries; safety, moderation, billing and shop
 * notices are never switchable. The switches apply to the Activity list and to push alike.
 */
export const GROUP_KINDS: Record<PushGroup, string[]> = {
  comments: ['comment', 'reply'],
  likes: ['like'],
  follows: ['follow'],
  enquiries: ['enquiry', 'enquiry_reply'],
  updates: ['post_published', 'article_ready', 'featured'],
};
const DIGEST_GROUPS: PushGroup[] = ['follows', 'likes'];

/** The switch a kind belongs to, or 'always' for notices members cannot turn off. */
export function groupOf(kind: string): PushGroup | 'always' {
  for (const group of PUSH_GROUPS) if (GROUP_KINDS[group].includes(kind)) return group;
  return 'always';
}

export function isShown(kind: string, settings: PushSettings) {
  const group = groupOf(kind);
  return group === 'always' || settings[group];
}

/** Kinds a member has switched off; the Activity list and unread count leave them out. */
export function hiddenKinds(settings: PushSettings) {
  return PUSH_GROUPS.filter(group => !settings[group]).flatMap(group => GROUP_KINDS[group]);
}

// Names used before 12 December 23:40 Accra, read once so earlier choices carry over.
const OLD_NAMES: Record<string, PushGroup> = { replies: 'comments', followers: 'follows', posts: 'updates', featured: 'updates' };

export function readPushSettings(value: unknown): PushSettings {
  const record = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
  const out = { ...DEFAULT_PUSH_SETTINGS };
  for (const [key, group] of Object.entries(OLD_NAMES)) if (record[key] === false) out[group] = false;
  for (const group of PUSH_GROUPS) if (typeof record[group] === 'boolean') out[group] = record[group] as boolean;
  return out;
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

/** Splits one member's pending notifications into what to drop, send now, and summarise as new followers and likes. Anything else waits. */
export function plan(pending: Pending[], settings: PushSettings, now: Date, sentToday: number): Plan {
  const out: Plan = { skip: [], send: [], digest: [] };
  const quiet = isQuiet(now);
  for (const item of pending) {
    if (now.getTime() - item.createdAt.getTime() > MAX_AGE_MS || !isShown(item.kind, settings)) { out.skip.push(item.id); continue; }
    const group = groupOf(item.kind);
    if (group !== 'always' && DIGEST_GROUPS.includes(group)) { if (!quiet && now.getUTCHours() >= DIGEST_HOUR) out.digest.push(item); continue; }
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
  if (items.length === 1) return { title: latest.title, body: latest.body, url: latest.postId ? `/post/?id=${latest.postId}` : latest.kind.startsWith('enquiry') ? '/activity/?tab=enquiries' : '/activity/', tag: 'matlao-' + latest.id };
  return { title: `${items.length} new updates on Matlao`, body: latest.title, url: '/activity/', tag: 'matlao-updates' };
}

export function digestFor(items: Pending[]): PushMessage {
  const follows = items.filter(item => item.kind === 'follow').length;
  const likes = items.length - follows;
  const parts = [follows ? (follows === 1 ? 'a new follower' : `${follows} new followers`) : '', likes ? (likes === 1 ? 'a like' : `${likes} likes`) : ''].filter(Boolean);
  const title = parts.join(' and ');
  if (items.length === 1) return { title: title[0]!.toUpperCase() + title.slice(1), body: items[0]!.body, url: items[0]!.postId ? `/post/?id=${items[0]!.postId}` : '/activity/', tag: 'matlao-summary' };
  return { title: title[0]!.toUpperCase() + title.slice(1), body: 'See today\'s activity.', url: '/activity/', tag: 'matlao-summary' };
}
