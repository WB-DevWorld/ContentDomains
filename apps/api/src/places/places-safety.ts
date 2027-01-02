/**
 * Which changes of a place import are harmless (M-239). Harmless ones are applied by the check
 * itself; the rest waits for staff with the reason given here. When in doubt a change waits.
 */
import { createHash } from 'node:crypto';
import type { SqlClient } from '../database.js';
import { distanceMeters, PLACE_SOURCES, type Change } from './places-import.js';

/**
 * used: would rename, move, or take away a place that a post, draft, product, service, promotion or
 *   sponsorship uses, or the town it is shown with. moved: jumps far. position: a place of our own would get a position that
 *   can't be checked against its city. name: the text doesn't look like a place name. size: a place
 *   suddenly is a large city, or can't be chosen any more. undone: staff rolled this back before.
 * country: the first places of a country. many: far more changes in one country than in a normal week.
 */
export const SINGLE_REASONS = ['used', 'moved', 'position', 'name', 'size', 'undone'] as const;
export type HeldReason = typeof SINGLE_REASONS[number] | 'country' | 'many';
/** twin: the waiting half of a change whose harmless half is its own change, so it is counted once. */
export type Judged = Change & { held: HeldReason | null; twin?: true };

/** Every place something of a member or of Matlao points at. Never an empty one: a draft without a place would make every NOT IN untrue. */
export const USED_PLACES = `SELECT place_id FROM posts WHERE place_id IS NOT NULL UNION SELECT place_id FROM post_drafts WHERE place_id IS NOT NULL
  UNION SELECT place_id FROM content_offerings WHERE place_id IS NOT NULL UNION SELECT place_id FROM offering_areas WHERE place_id IS NOT NULL
  UNION SELECT place_id FROM promotion_campaigns WHERE place_id IS NOT NULL UNION SELECT place_id FROM ad_sponsorships WHERE place_id IS NOT NULL
  UNION SELECT parent_id FROM places WHERE parent_id IS NOT NULL`;

const USED_MOVE_METERS = 2_000;
const MOVE_METERS = 10_000;
/** Closer than an import's own limit: a namesake 16 km from the right place has happened (Dome, M-223). */
const OWN_PLACE_METERS = 15_000;
const LARGE_TOWN = 50_000;
/** Changes in one country in one check that still look like a normal week: at least `least`, else this share of its imported places. */
const NORMAL = { add: { least: 200, share: 0.05 }, retire: { least: 20, share: 0.01 }, rename: { least: 50, share: 0.01 }, update: { least: 500, share: 0.1 } };
/** The whole check, all countries together. */
export const normalWeek = (places: number) => Math.max(1_000, Math.floor(places * 0.05));

const oddText = (value: unknown) => typeof value !== 'string' || value.length > 100 || !/\p{L}/u.test(value)
  || /[<>{}[\]\\@|]|https?:|www\.|\p{Cc}|\d{5,}/iu.test(value);
const oddNames = (data: Record<string, unknown>, before: string[] = []) => ('name' in data && oddText(data.name)) || (data.regionName != null && oddText(data.regionName))
  || (Array.isArray(data.aliases) && data.aliases.some((alias) => !before.includes(alias as string) && oddText(alias)));

/** A real position; 0, 0 stands for a missing one. */
const onEarth = (data: Record<string, unknown>) => Math.abs(Number(data.latitude)) <= 90 && Math.abs(Number(data.longitude)) <= 180
  && (Math.abs(Number(data.latitude)) >= 0.01 || Math.abs(Number(data.longitude)) >= 0.01);

type Known = {
  id: string; name: string; country: string; aliases: string[]; latitude: number | null; longitude: number | null; population: number | null;
  city_latitude: number | null; city_longitude: number | null; used: boolean; undone: boolean;
};

/** A village that is a large town from one week to the next is more often a typing error than growth. */
const suddenlyLarge = (data: Record<string, unknown>, before: number | null) => Number(data.population ?? 0) >= LARGE_TOWN && Number(data.population) > (before ?? 0) * 10;

/** Why each field of an update has to wait; harmless fields are missing. doubtful: names of towns that are suddenly large, so nothing nearby is shown as part of them yet. */
function heldFields(data: Record<string, unknown>, place: Known, doubtful: Set<string>): Map<string, HeldReason> {
  const held = new Map<string, HeldReason>();
  const fields = Object.keys(data).filter((key) => key !== 'mappings');
  if (place.undone) return new Map(fields.map((field) => [field, 'undone']));
  if (oddNames(data, place.aliases)) for (const field of ['name', 'aliases', 'regionName']) if (field in data) held.set(field, 'name');
  if (place.used) for (const field of ['name', 'parentName', 'regionName']) if (field in data && !held.has(field)) held.set(field, 'used');
  if (doubtful.has(`${place.country}|${String(data.parentName)}`) && !held.has('parentName')) held.set('parentName', 'size');
  if (data.isFine === false || suddenlyLarge(data, place.population))
    for (const field of ['isFine', 'population', 'kind']) if (field in data) held.set(field, 'size');
  if ('latitude' in data) {
    const at = [Number(data.latitude), Number(data.longitude)] as const;
    let reason: HeldReason | null = null;
    if (place.latitude !== null && place.longitude !== null) {
      const meters = distanceMeters(place.latitude, place.longitude, ...at);
      if (meters > MOVE_METERS || (place.used && meters > USED_MOVE_METERS)) reason = 'moved';
    } else if (place.city_latitude === null || place.city_longitude === null || distanceMeters(place.city_latitude, place.city_longitude, ...at) > OWN_PLACE_METERS) reason = 'position';
    if (!onEarth(data)) reason = 'position';
    // A doubtful first position means that this may be another place of that name: then nothing of the record is taken.
    if (reason === 'position') return new Map(Object.keys(data).map((field) => [field, 'position']));
    if (reason) { held.set('latitude', reason); held.set('longitude', reason); }
  }
  return held;
}

const pick = (from: Record<string, unknown> | null, keys: string[]) => Object.fromEntries(keys.filter((key) => from && key in from).map((key) => [key, from![key]]));

/** Judges the changes of whole countries. An update that is partly harmless becomes two changes. */
export async function judgeChanges(client: SqlClient, changes: Change[]): Promise<Judged[]> {
  const ids = [...new Set(changes.filter((change) => change.action !== 'add').map((change) => change.placeId))];
  const known = new Map((await client.query<Known>(
    `WITH used AS (${USED_PLACES}), town AS (
       SELECT DISTINCT country_code,parent_name FROM places WHERE parent_name IS NOT NULL AND id IN (SELECT place_id FROM used)), last AS (
       SELECT DISTINCT ON (c.place_id) c.place_id,r.status FROM place_import_changes c JOIN place_import_runs r ON r.id=c.run_id
       WHERE c.place_id=ANY($1::uuid[]) AND r.status IN ('active','rolled_back') AND c.data-'mappings'<>'{}'::jsonb ORDER BY c.place_id,r.decided_at DESC NULLS LAST)
     SELECT p.id,p.name,trim(p.country_code) AS country,p.aliases,p.latitude,p.longitude,p.population,city.latitude AS city_latitude,city.longitude AS city_longitude,
       (p.id IN (SELECT place_id FROM used) OR (p.country_code,p.name) IN (SELECT country_code,parent_name FROM town)) AS used,coalesce(last.status='rolled_back',false) AS undone
     FROM places p LEFT JOIN places city ON city.id=p.parent_id AND city.kind IN ('city','town') LEFT JOIN last ON last.place_id=p.id
     WHERE p.id=ANY($1::uuid[])`, [ids])).rows.map((row) => [row.id, row]));
  const countryOf = (change: Change) => change.action === 'add' ? String(change.data.country) : known.get(change.placeId)?.country ?? '';
  const imported = new Map((await client.query<{ country: string; n: number }>(
    `SELECT trim(country_code) AS country,count(*)::int AS n FROM places WHERE status='approved' AND source=ANY($1::text[]) AND country_code=ANY($2::text[]) GROUP BY 1`,
    [Object.values(PLACE_SOURCES), [...new Set(changes.map(countryOf))]])).rows.map((row) => [row.country, Number(row.n)]));

  const doubtful = new Set<string>();
  for (const change of changes) {
    const place = known.get(change.placeId);
    if (change.action !== 'retire' && suddenlyLarge(change.data, place?.population ?? null)) doubtful.add(`${countryOf(change)}|${String(change.data.name ?? place?.name)}`);
  }
  const judged: Judged[] = [];
  for (const change of changes) {
    if (change.action === 'add') {
      const held = oddNames(change.data) ? 'name' : !onEarth(change.data) ? 'position' : !imported.get(countryOf(change)) ? 'country'
        : suddenlyLarge(change.data, null) || doubtful.has(`${countryOf(change)}|${String(change.data.parentName)}`) ? 'size' : null;
      judged.push({ ...change, held });
      continue;
    }
    const place = known.get(change.placeId);
    if (change.action === 'retire') {
      judged.push({ ...change, before: pick(change.before, ['status']), held: !place || place.used ? 'used' : place.undone ? 'undone' : null });
      continue;
    }
    const held = place ? heldFields(change.data, place, doubtful) : new Map<string, HeldReason>();
    const waiting = [...held.keys()];
    const harmless = Object.keys(change.data).filter((key) => !held.has(key) && (key !== 'mappings' || (change.data.mappings as unknown[]).length > 0));
    // Only what a change replaced is kept to undo it, so undoing one never touches what another or a person changed since.
    if (harmless.length || !waiting.length) judged.push({ ...change, data: pick(change.data, harmless), before: pick(change.before, harmless), held: null });
    if (waiting.length) judged.push({ ...change, data: pick(change.data, waiting), before: pick(change.before, waiting), held: [...held.values()][0]!, ...(harmless.length ? { twin: true as const } : {}) });
  }

  // A second record that was matched through such a doubtful position waits with the first.
  const doubted = new Set(judged.filter((change) => change.action === 'update' && change.held === 'position').map((change) => change.placeId));
  for (const change of judged) if (!change.held && doubted.has(change.placeId)) change.held = 'position';

  const groups: Record<keyof typeof NORMAL, (change: Judged) => boolean> = {
    add: (change) => change.action === 'add', retire: (change) => change.action === 'retire',
    rename: (change) => change.action === 'update' && ['name', 'parentName', 'regionName'].some((key) => key in change.data),
    update: (change) => change.action === 'update',
  };
  for (const [group, belongs] of Object.entries(groups) as [keyof typeof NORMAL, (change: Judged) => boolean][]) {
    const perCountry = new Map<string, Judged[]>();
    for (const change of judged) if (!change.held && belongs(change)) {
      const country = countryOf(change);
      const list = perCountry.get(country);
      if (list) list.push(change); else perCountry.set(country, [change]);
    }
    for (const [country, list] of perCountry) {
      const limit = Math.max(NORMAL[group].least, Math.floor((imported.get(country) ?? 0) * NORMAL[group].share));
      if (list.length > limit) for (const change of list) change.held = 'many';
    }
  }
  return withoutDeclined(client, judged);
}

/** The same change, in words that stay the same from week to week. */
function signature(change: { action: string; placeId: string; data: Record<string, unknown>; held: string | null }) {
  const data: Record<string, unknown> = change.action === 'add' ? { name: change.data.name }
    : Object.fromEntries(Object.entries(change.data).filter(([key]) => key !== 'mappings').sort(([a], [b]) => a < b ? -1 : 1));
  // For a doubtful match the record itself is the question; each mapping also carries the day it was read.
  if (change.held === 'position' && change.action !== 'add')
    data.records = ((change.data.mappings ?? []) as { source: string; sourceId: string }[]).map((m) => `${m.source}|${m.sourceId}`).sort();
  return {
    key: change.action === 'add' ? `${String(change.data.source)}|${String(change.data.sourceId)}` : change.placeId,
    fingerprint: createHash('sha256').update(`${change.action} ${JSON.stringify(data)}`).digest('hex'),
  };
}
const single = (held: string | null) => (SINGLE_REASONS as readonly string[]).includes(held ?? '');

async function withoutDeclined(client: SqlClient, changes: Judged[]) {
  const asked = changes.filter((change) => single(change.held));
  if (!asked.length) return changes;
  const declined = new Set((await client.query<{ change_key: string; fingerprint: string }>(
    'SELECT change_key,fingerprint FROM place_import_declines WHERE change_key=ANY($1::text[])', [asked.map((change) => signature(change).key)]))
    .rows.map((row) => `${row.change_key} ${row.fingerprint}`));
  if (!declined.size) return changes;
  return changes.filter((change) => { if (!single(change.held)) return true; const s = signature(change); return !declined.has(`${s.key} ${s.fingerprint}`); });
}

/** Staff said no to these: each is asked again only when the source says something else. */
export async function rememberDeclined(client: SqlClient, runId: string, by: string) {
  const rows = await client.query<{ action: string; place_id: string; data: Record<string, unknown>; held: string }>(
    'SELECT action,place_id,data,held FROM place_import_changes WHERE run_id=$1 AND held=ANY($2::text[])', [runId, [...SINGLE_REASONS]]);
  const signatures = rows.rows.map((row) => signature({ action: row.action, placeId: row.place_id, data: row.data, held: row.held }));
  await client.query(`INSERT INTO place_import_declines(change_key,fingerprint,declined_by)
    SELECT x.key,x.fingerprint,$2 FROM jsonb_to_recordset($1::jsonb) AS x(key text,fingerprint text) ON CONFLICT DO NOTHING`, [JSON.stringify(signatures), by]);
}

/** Places in use that can't be chosen: an automatic update must never raise this number. */
export async function usedButGone(client: SqlClient) {
  const row = await client.query<{ n: number }>(`SELECT count(*)::int AS n FROM places p WHERE (p.status IN ('retired','merged') OR (p.status='approved' AND NOT p.is_fine)) AND p.id IN (${USED_PLACES})`);
  return Number(row.rows[0]?.n ?? 0);
}
/** Changes of a run that touch the name or the place in the list of something in use, for example because somebody posted there a moment ago. */
export async function touchesUsed(client: SqlClient, runId: string) {
  const row = await client.query<{ n: number }>(`SELECT count(*)::int AS n FROM place_import_changes c WHERE c.run_id=$1 AND c.action<>'add'
    AND (c.action='retire' OR c.data ?| ARRAY['name','parentName','regionName'] OR c.data->>'isFine'='false') AND c.place_id IN (${USED_PLACES})`, [runId]);
  return Number(row.rows[0]?.n ?? 0);
}
