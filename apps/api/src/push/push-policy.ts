/**
 * When Matlao sends a push message (M-061). Owner asked the AI to suggest the events
 * (12 December 2026); these defaults follow that suggestion and members can switch each
 * group off. Hours are the member's own (M-236): 22:30 is night in Nairobi and in Accra alike.
 */
import { instantOf, localTime } from '../bookings/booking-schedule.js';
import { HOME_TIME_ZONE } from '../countries/country-settings.js';
import { linkFor } from './notification-link.js';
export type PushGroup = 'comments' | 'likes' | 'follows' | 'enquiries' | 'shares' | 'updates';
export type PushSettings = Record<PushGroup, boolean>;
export const PUSH_GROUPS: PushGroup[] = ['comments', 'likes', 'follows', 'enquiries', 'shares', 'updates'];
export const DEFAULT_PUSH_SETTINGS: PushSettings = { comments: true, likes: true, follows: true, enquiries: true, shares: true, updates: true };

/**
 * Delivery rules for device notifications. Admins change them in Admin > Notifications
 * (M-086); these are the defaults from M-061. Hours are read on each member's own clock.
 */
export type PushRules = { on: boolean; quietStart: number; quietEnd: number; digestHour: number; dailyLimit: number; maxAgeHours: number };
export const DEFAULT_PUSH_RULES: PushRules = { on: true, quietStart: 22, quietEnd: 7, digestHour: 19, dailyLimit: 5, maxAgeHours: 24 };

function whole(value: unknown, name: string, min: number, max: number) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) throw new Error(`${name} must be a whole number from ${min} to ${max}.`);
  return value;
}

/** Validates an admin's rules: every field required, hours 0 to 23. Equal quiet start and end means no quiet hours. */
export function parsePushRules(value: unknown): PushRules {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Send the notification rules as an object.');
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) if (!(key in DEFAULT_PUSH_RULES)) throw new Error(`Unknown notification rule: ${key}.`);
  if (typeof record.on !== 'boolean') throw new Error('on must be true or false.');
  return {
    on: record.on,
    quietStart: whole(record.quietStart, 'Quiet hours start', 0, 23),
    quietEnd: whole(record.quietEnd, 'Quiet hours end', 0, 23),
    digestHour: whole(record.digestHour, 'Summary hour', 0, 23),
    dailyLimit: whole(record.dailyLimit, 'Daily limit', 1, 50),
    maxAgeHours: whole(record.maxAgeHours, 'Oldest notice to send', 1, 72),
  };
}

/** Stored rules are read defensively: anything malformed falls back to the defaults. */
export function readPushRules(value: unknown): PushRules {
  try { return parsePushRules({ ...DEFAULT_PUSH_RULES, ...(value && typeof value === 'object' && !Array.isArray(value) ? value : {}) }); }
  catch { return { ...DEFAULT_PUSH_RULES }; }
}

/**
 * Which notification kinds each switch covers (owner, 12 December 2026, 23:32 Accra): members
 * can turn off follows, likes, comments and enquiries; safety, moderation, billing and shop
 * notices are never switchable. The switches apply to the Activity list and to push alike.
 */
export const GROUP_KINDS: Record<PushGroup, string[]> = {
  comments: ['comment', 'reply', 'mention'],
  likes: ['like'],
  follows: ['follow'],
  enquiries: ['enquiry', 'enquiry_reply'],
  shares: ['share'],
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

/** The hour on a clock there, 0 to 23. */
const hourIn = (now: Date, timeZone: string) => Math.floor(localTime(now.getTime(), timeZone).minute / 60);

export function isQuiet(now: Date, rules: PushRules = DEFAULT_PUSH_RULES, timeZone = HOME_TIME_ZONE) {
  const hour = hourIn(now, timeZone);
  if (rules.quietStart === rules.quietEnd) return false;
  return rules.quietStart < rules.quietEnd ? hour >= rules.quietStart && hour < rules.quietEnd : hour >= rules.quietStart || hour < rules.quietEnd;
}

/** When the member's day began: the daily limit counts from there. */
export function startOfDay(now: Date, timeZone: string) {
  return new Date(instantOf(localTime(now.getTime(), timeZone).day, 0, timeZone));
}

export type Pending = { id: string; kind: string; title: string; body: string; postId: string | null; eventKey: string; createdAt: Date };
export type Plan = { skip: string[]; send: Pending[]; digest: Pending[] };

/** Splits one member's pending notifications into what to drop, send now, and summarise as new followers and likes. Anything else waits. */
export function plan(pending: Pending[], settings: PushSettings, now: Date, sentToday: number, rules: PushRules = DEFAULT_PUSH_RULES, timeZone = HOME_TIME_ZONE): Plan {
  const out: Plan = { skip: [], send: [], digest: [] };
  const quiet = isQuiet(now, rules, timeZone);
  const summary = !quiet && hourIn(now, timeZone) >= rules.digestHour;
  for (const item of pending) {
    if (!rules.on || now.getTime() - item.createdAt.getTime() > rules.maxAgeHours * 3600e3 || !isShown(item.kind, settings)) { out.skip.push(item.id); continue; }
    const group = groupOf(item.kind);
    if (group !== 'always' && DIGEST_GROUPS.includes(group)) { if (summary) out.digest.push(item); continue; }
    if (quiet) continue;
    out.send.push(item);
  }
  // Over the daily limit, messages are dropped rather than saved up; they stay in Activity.
  const room = Math.max(0, rules.dailyLimit - sentToday);
  if (room === 0) { out.skip.push(...out.send.map(item => item.id), ...out.digest.map(item => item.id)); out.send = []; out.digest = []; }
  else if (out.send.length && out.digest.length && room === 1) { out.skip.push(...out.digest.map(item => item.id)); out.digest = []; }
  return out;
}

export type PushMessage = { title: string; body: string; url: string; tag: string };

/** One message for several updates at once, so a quiet night or a busy hour does not buzz the phone repeatedly. */
export function messageFor(items: Pending[]): PushMessage {
  const latest = [...items].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0]!;
  if (items.length === 1) return { title: latest.title, body: latest.body, url: linkFor(latest)?.href ?? '/activity/', tag: 'matlao-' + latest.id };
  return { title: `${items.length} new updates on Matlao`, body: latest.title, url: '/activity/', tag: 'matlao-updates' };
}

export function digestFor(items: Pending[]): PushMessage {
  const follows = items.filter(item => item.kind === 'follow').length;
  const likes = items.length - follows;
  const parts = [follows ? (follows === 1 ? 'a new follower' : `${follows} new followers`) : '', likes ? (likes === 1 ? 'a like' : `${likes} likes`) : ''].filter(Boolean);
  const title = parts.join(' and ');
  if (items.length === 1) return { title: title[0]!.toUpperCase() + title.slice(1), body: items[0]!.body, url: linkFor(items[0]!)?.href ?? '/activity/', tag: 'matlao-summary' };
  return { title: title[0]!.toUpperCase() + title.slice(1), body: 'See today\'s activity.', url: '/activity/', tag: 'matlao-summary' };
}
