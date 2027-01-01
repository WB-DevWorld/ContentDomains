/**
 * Weekly self-hosted place import (M-092). GeoNames country files (CC BY 4.0) and the
 * CountryStateCity cities export (ODbL 1.0) are downloaded by the worker, turned into
 * candidate places, compared with the catalogue and staged as one import run. Harmless changes are
 * applied at once (M-239, places-safety.ts); the rest waits until staff activate or discard it.
 * The last applied run can be rolled back. For countries
 * imported in full, the CETECH open places list (M-171, ODbL 1.0) joins them where it has a file.
 *
 * Rules (owner, 8 December 2026): a post needs a town, village, suburb or neighbourhood, never a
 * country, region or large city alone; Matlao keeps its own place IDs; staff corrections win.
 */
import { randomUUID } from 'node:crypto';
import { Gunzip, Unzip, UnzipInflate } from 'fflate';
import type { SqlClient } from '../database.js';
import { placeKey } from '../content/place-key.js';
import { judgeChanges, normalWeek, touchesUsed, USED_PLACES, usedButGone } from './places-safety.js';

export const GEONAMES_BASE = 'https://download.geonames.org/export/dump/';
export const CSC_CITIES_URL = 'https://github.com/dr5hn/countries-states-cities-database/releases/latest/download/csv-cities.csv.gz';
/** One file per country, in GeoNames' columns plus the place's GeoNames ids (20) and its review status (21). */
export const OPEN_PLACES_BASE = 'https://raw.githubusercontent.com/WB-DevWorld/cetech-open-places/main/releases/current/packs/';
export const PLACE_SOURCES = { geonames: 'geonames', csc: 'countrystatecity', open: 'cetech-open-places' } as const;
const LICENSES: Record<string, string> = { geonames: 'CC BY 4.0, GeoNames', countrystatecity: 'ODbL 1.0, Countries States Cities Database',
  'cetech-open-places': 'ODbL 1.0, CETECH open places, © OpenStreetMap contributors' };

/** GeoNames populated-place codes kept. Historical, abandoned, destroyed and religious sites are left out. */
const GEONAMES_CODES = new Set(['PPL', 'PPLA', 'PPLA2', 'PPLA3', 'PPLA4', 'PPLA5', 'PPLC', 'PPLG', 'PPLL', 'PPLS', 'PPLX', 'PPLF', 'PPLR']);
/** CountryStateCity city types kept; adm1/adm2/adm3 are administrative areas, not places. */
const CSC_TYPES = new Set(['', 'city', 'town', 'village', 'area', 'section', 'capital', 'locality', 'neighbourhood', 'neighborhood', 'suburb']);

/**
 * countries: imported in full detail (every village and neighbourhood, both sources).
 * worldwide (M-129): also GeoNames' towns of 1,000 people or more in every other country
 * (cities1000, about 150,000 places), so a member anywhere can post from their town.
 * automatic (M-239): harmless changes are applied without staff.
 */
export type PlacesSettings = { countries: string[]; broadPopulation: number; weekly: boolean; worldwide: boolean; automatic: boolean };
/** All of West Africa (owner, 25 December 2026, M-171), Kenya and South Africa (M-236) in full and towns everywhere else, unless an admin saved other settings. */
export const DEFAULT_PLACES_SETTINGS: PlacesSettings = {
  countries: ['GH', 'NG', 'BJ', 'BF', 'CV', 'CI', 'GM', 'GN', 'GW', 'LR', 'ML', 'MR', 'NE', 'SN', 'SL', 'TG', 'KE', 'ZA'],
  broadPopulation: 1_000_000, weekly: true, worldwide: true, automatic: true,
};
export const GEONAMES_WORLD = 'cities1000';

export function parsePlacesSettings(value: unknown): PlacesSettings {
  const body = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const countries = Array.isArray(body.countries) ? [...new Set(body.countries.map((c) => String(c).trim().toUpperCase()).filter((c) => /^[A-Z]{2}$/.test(c)))] : DEFAULT_PLACES_SETTINGS.countries;
  const broad = Number(body.broadPopulation ?? DEFAULT_PLACES_SETTINGS.broadPopulation);
  return {
    countries: countries.slice(0, 30),
    broadPopulation: Number.isSafeInteger(broad) && broad >= 100_000 && broad <= 50_000_000 ? broad : DEFAULT_PLACES_SETTINGS.broadPopulation,
    weekly: body.weekly === undefined ? true : body.weekly === true,
    worldwide: body.worldwide === true,
    automatic: body.automatic === undefined ? true : body.automatic === true,
  };
}

export async function loadPlacesSettings(client: SqlClient): Promise<PlacesSettings> {
  const row = await client.query<{ value: unknown }>("SELECT value FROM commercial_settings WHERE key='places'");
  return row.rows[0] ? parsePlacesSettings(row.rows[0].value) : DEFAULT_PLACES_SETTINGS;
}

export type Candidate = {
  source: string; sourceId: string; also: { source: string; sourceId: string }[];
  name: string; aliases: string[]; country: string; region: string | null; parent: string | null;
  latitude: number; longitude: number; population: number | null; kind: string; fine: boolean;
};

export type Fetcher = (url: string) => Promise<{ ok: boolean; status: number; body: ReadableStream<Uint8Array> | null; text(): Promise<string> }>;

/** Lines of one file inside a zip, streamed: a US country file is several hundred megabytes. */
async function* zipLines(stream: ReadableStream<Uint8Array>, wanted: string): AsyncGenerator<string> {
  const pending: string[] = [];
  let tail = '';
  let failure: unknown = null;
  const decoder = new TextDecoder();
  const unzip = new Unzip();
  unzip.register(UnzipInflate);
  unzip.onfile = (file) => {
    if (file.name !== wanted) return;
    file.ondata = (error, chunk, final) => {
      if (error) { failure = error; return; }
      const text = tail + decoder.decode(chunk, { stream: !final });
      const lines = text.split('\n');
      tail = final ? '' : lines.pop() ?? '';
      for (const line of lines) if (line) pending.push(line);
    };
    file.start();
  };
  const reader = stream.getReader();
  for (;;) {
    const { value, done } = await reader.read();
    unzip.push(value ?? new Uint8Array(0), done);
    if (failure) throw failure;
    while (pending.length) yield pending.shift()!;
    if (done) break;
  }
}

async function* gzipLines(stream: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const pending: string[] = [];
  let tail = '';
  const decoder = new TextDecoder();
  const gunzip = new Gunzip((chunk, final) => {
    const text = tail + decoder.decode(chunk, { stream: !final });
    const lines = text.split('\n');
    tail = final ? '' : lines.pop() ?? '';
    for (const line of lines) if (line) pending.push(line);
  });
  const reader = stream.getReader();
  for (;;) {
    const { value, done } = await reader.read();
    gunzip.push(value ?? new Uint8Array(0), done);
    while (pending.length) yield pending.shift()!;
    if (done) break;
  }
}

/** One CSV record per line (the CSC export never breaks a record across lines). */
export function csvFields(line: string) {
  const out: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { out.push(field); field = ''; }
    else if (ch !== '\r') field += ch;
  }
  out.push(field);
  return out;
}

const LATIN = /^[\p{Script=Latin}\p{N}\s'’.,()\-/&]+$/u;
function cleanAliases(name: string, values: string[]) {
  const nameKey = placeKey(name);
  const seen = new Set([nameKey]);
  const out: string[] = [];
  for (const raw of values) {
    const value = raw.trim();
    const key = placeKey(value);
    if (!value || value.length > 80 || !key || seen.has(key) || !LATIN.test(value)) continue;
    seen.add(key);
    out.push(value);
    if (out.length >= 8) break;
  }
  return out;
}

export function distanceMeters(aLat: number, aLng: number, bLat: number, bLng: number) {
  const rad = Math.PI / 180;
  const dLat = (bLat - aLat) * rad;
  const dLng = (bLng - aLng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** GeoNames counts Madina, a part of Accra, as a town. What lies near it is shown as Accra (owner, 31 December 2026, M-223). */
const MADINA = new Set(['Medina Estates', 'Madina']);
/** A place's parent: the nearest larger town (50,000 people or more) within 30 km, else none. */
export function assignParents(list: Candidate[]) {
  const towns = list.filter((c) => (c.population ?? 0) >= 50_000).sort((a, b) => (b.population ?? 0) - (a.population ?? 0));
  for (const c of list) {
    let best: Candidate | null = null;
    let bestDistance = 30_000;
    for (const town of towns) {
      if (town === c || (town.population ?? 0) <= (c.population ?? 0)) continue;
      if (Math.abs(town.latitude - c.latitude) > 0.3 || Math.abs(town.longitude - c.longitude) > 0.3) continue;
      const d = distanceMeters(c.latitude, c.longitude, town.latitude, town.longitude);
      if (d < bestDistance) { best = town; bestDistance = d; }
    }
    c.parent = best && best.country === 'GH' && best.region === 'Greater Accra' && MADINA.has(best.name) ? 'Accra' : best?.name ?? c.region;
  }
}

/** missing: the source has no file for this country, or it could not be read this time. */
export type SourceReport = { url: string; rows: number; missing?: boolean };
const openPlacesReport = (country: string) => `${PLACE_SOURCES.open}:${country}`;

/** One GeoNames row as a candidate, or null for anything that is not a populated place. */
export function geonamesCandidate(line: string, admin1: Map<string, string>, broadPopulation: number): Candidate | null {
  const f = line.split('\t');
  if (f[6] !== 'P' || !GEONAMES_CODES.has(f[7] ?? '')) return null;
  const country = (f[8] ?? '').trim();
  const latitude = Number(f[4]);
  const longitude = Number(f[5]);
  const name = (f[1] ?? '').trim();
  if (!/^[A-Z]{2}$/.test(country) || !name || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  const population = Number(f[14]) || null;
  return {
    source: PLACE_SOURCES.geonames, sourceId: f[0]!, also: [], name,
    aliases: cleanAliases(name, [f[2] ?? '', ...(f[3] ?? '').split(',')]),
    country, region: admin1.get(`${country}.${f[10]}`) ?? null, parent: null,
    latitude, longitude, population,
    kind: f[7] === 'PPLX' ? 'neighbourhood' : (population ?? 0) >= 100_000 ? 'city' : (population ?? 0) >= 5_000 ? 'town' : 'village',
    fine: (population ?? 0) < broadPopulation,
  };
}

/**
 * Adds the CETECH open places list of one country (M-171). A record that names a GeoNames record we
 * have, or has its name close by, joins it and brings its other spellings. The rest are new places,
 * except those the list itself still questions. Most countries have no file yet: that is not a
 * failure, and a file that cannot be read this week leaves what it gave before as it is.
 */
async function addOpenPlaces(fetcher: Fetcher, country: string, list: Candidate[], keys: Map<string, Candidate[]>, report: Record<string, SourceReport>) {
  const url = `${OPEN_PLACES_BASE}${country}.zip`;
  // Read whole before anything is used, so a file that breaks off half way counts as missing.
  const lines: string[] = [];
  try {
    const response = await fetcher(url);
    if (response.ok && response.body) for await (const line of zipLines(response.body, `${country}.txt`)) lines.push(line);
  } catch { lines.length = 0; }
  const byGeonames = new Map(list.filter((c) => c.source === PLACE_SOURCES.geonames).map((c) => [c.sourceId, c]));
  const regions = new Map<string, string>();
  let rows = 0;
  for (const line of lines) {
    const f = line.split('\t');
    const name = (f[1] ?? '').trim();
    if (f[7] === 'ADM1') regions.set(f[10] ?? '', name);
    const latitude = Number(f[4]);
    const longitude = Number(f[5]);
    if (f[6] !== 'P' || f[8] !== country || !f[0] || !name || !f[4] || !f[5] || !Number.isFinite(latitude) || !Number.isFinite(longitude)) continue;
    rows++;
    const names = [name, ...(f[3] ?? '').split(',')];
    const twin = (f[19] ?? '').split(',').map((id) => byGeonames.get(id)).find(Boolean)
      ?? (keys.get(placeKey(name)) ?? []).find((c) => distanceMeters(c.latitude, c.longitude, latitude, longitude) < 8_000);
    if (twin) {
      twin.also.push({ source: PLACE_SOURCES.open, sourceId: f[0] });
      twin.aliases = cleanAliases(twin.name, [...twin.aliases, ...names]);
      continue;
    }
    if (f[20] === 'needs_check') continue;
    const population = Number(f[14]) || null;
    const added: Candidate = {
      source: PLACE_SOURCES.open, sourceId: f[0], also: [], name, aliases: cleanAliases(name, names),
      country, region: regions.get(f[10] ?? '') ?? null, parent: null, latitude, longitude, population,
      kind: f[7] === 'PPLX' ? 'neighbourhood' : 'town', fine: true,
    };
    list.push(added);
    keys.set(placeKey(name), [...(keys.get(placeKey(name)) ?? []), added]);
  }
  report[openPlacesReport(country)] = rows ? { url, rows } : { url, rows, missing: true };
}

/** Every country a run covers: the detailed ones plus, when worldwide, each country it found. */
export function importScope(settings: PlacesSettings, candidates: Candidate[]): string[] {
  return [...new Set([...settings.countries, ...candidates.map((c) => c.country)])].sort();
}

/** Candidates for the chosen countries from both sources, merged where they name the same place. */
export async function buildCandidates(fetcher: Fetcher, settings: PlacesSettings, report: Record<string, SourceReport> = {}) {
  const admin1 = new Map<string, string>();
  const adminResponse = await fetcher(GEONAMES_BASE + 'admin1CodesASCII.txt');
  if (!adminResponse.ok) throw new Error(`GeoNames regions could not be downloaded (HTTP ${adminResponse.status}).`);
  for (const line of (await adminResponse.text()).split('\n')) {
    const [code, name] = line.split('\t');
    if (code && name) admin1.set(code, name);
  }
  const byCountry = new Map<string, Candidate[]>();
  const keyIndex = new Map<string, Map<string, Candidate[]>>();
  for (const country of settings.countries) {
    const url = `${GEONAMES_BASE}${country}.zip`;
    const response = await fetcher(url);
    if (!response.ok || !response.body) throw new Error(`GeoNames ${country} could not be downloaded (HTTP ${response.status}).`);
    const list: Candidate[] = [];
    for await (const line of zipLines(response.body, `${country}.txt`)) {
      const candidate = geonamesCandidate(line, admin1, settings.broadPopulation);
      if (candidate && candidate.country === country) list.push(candidate);
    }
    report[`geonames:${country}`] = { url, rows: list.length };
    byCountry.set(country, list);
    const keys = new Map<string, Candidate[]>();
    for (const c of list) for (const key of new Set([c.name, ...c.aliases].map(placeKey))) keys.set(key, [...(keys.get(key) ?? []), c]);
    keyIndex.set(country, keys);
  }
  const csc = await fetcher(CSC_CITIES_URL);
  if (!csc.ok || !csc.body) throw new Error(`CountryStateCity could not be downloaded (HTTP ${csc.status}).`);
  let header: string[] | null = null;
  let cscRows = 0;
  for await (const line of gzipLines(csc.body)) {
    const fields = csvFields(line);
    if (!header) { header = fields; continue; }
    const row = Object.fromEntries(header.map((h, i) => [h, fields[i] ?? '']));
    const country = row.country_code ?? '';
    const list = byCountry.get(country);
    if (!list || !CSC_TYPES.has((row.type ?? '').toLowerCase())) continue;
    const latitude = Number(row.latitude);
    const longitude = Number(row.longitude);
    const name = (row.name ?? '').trim();
    if (!name || !Number.isFinite(latitude) || !Number.isFinite(longitude)) continue;
    cscRows++;
    const key = placeKey(name);
    const twin = (keyIndex.get(country)?.get(key) ?? []).find((c) => distanceMeters(c.latitude, c.longitude, latitude, longitude) < 8_000);
    if (twin) { twin.also.push({ source: PLACE_SOURCES.csc, sourceId: row.id! }); continue; }
    const population = Number(row.population) || null;
    list.push({
      source: PLACE_SOURCES.csc, sourceId: row.id!, also: [], name, aliases: cleanAliases(name, [row.native ?? '']),
      country, region: row.state_name || null, parent: null, latitude, longitude, population,
      kind: (row.type ?? '').toLowerCase() === 'section' || (row.type ?? '').toLowerCase() === 'area' ? 'neighbourhood' : 'town',
      fine: (population ?? 0) < settings.broadPopulation,
    });
  }
  report.countrystatecity = { url: CSC_CITIES_URL, rows: cscRows };
  for (const country of settings.countries) await addOpenPlaces(fetcher, country, byCountry.get(country)!, keyIndex.get(country)!, report);
  if (settings.worldwide) {
    // M-129: towns of 1,000+ people in every country not imported in full above.
    const url = `${GEONAMES_BASE}${GEONAMES_WORLD}.zip`;
    const response = await fetcher(url);
    if (!response.ok || !response.body) throw new Error(`GeoNames worldwide towns could not be downloaded (HTTP ${response.status}).`);
    let rows = 0;
    for await (const line of zipLines(response.body, `${GEONAMES_WORLD}.txt`)) {
      const candidate = geonamesCandidate(line, admin1, settings.broadPopulation);
      if (!candidate || settings.countries.includes(candidate.country)) continue;
      let list = byCountry.get(candidate.country);
      if (!list) { list = []; byCountry.set(candidate.country, list); }
      list.push(candidate);
      rows++;
    }
    report[`geonames:${GEONAMES_WORLD}`] = { url, rows };
  }
  const all: Candidate[] = [];
  for (const list of byCountry.values()) { assignParents(list); all.push(...list); }
  return all;
}

type PlaceRow = {
  id: string; name: string; aliases: string[]; parent_name: string | null; region_name: string | null; country_code: string;
  kind: string; is_fine: boolean; status: string; source: string | null; staff_locked: boolean;
  latitude: number | null; longitude: number | null; population: number | null; name_keys: string;
  parent_latitude: number | null; parent_longitude: number | null;
};
export type Change = { action: 'add' | 'update' | 'retire'; placeId: string; data: Record<string, unknown>; before: Record<string, unknown> | null };
const SNAPSHOT = (p: PlaceRow) => ({ name: p.name, aliases: p.aliases, parentName: p.parent_name, regionName: p.region_name, kind: p.kind, isFine: p.is_fine, status: p.status, latitude: p.latitude, longitude: p.longitude, population: p.population });
/** Rows Matlao reviewed itself: an import only fills in missing coordinates and adds names. */
const REVIEWED = new Set(['matlao-catalogue', 'staff_review', 'member_request', 'matlao-test-data']);

/** An area of a city whose position is known lies near that city: Newlands in Johannesburg is not the one in Pretoria (M-236). */
const CITY_REACH_METERS = 45_000;
const withinReach = (p: PlaceRow, c: Candidate) => p.parent_latitude === null || p.parent_longitude === null
  || distanceMeters(p.parent_latitude, p.parent_longitude, c.latitude, c.longitude) <= CITY_REACH_METERS;

/** An open places file that was not there says nothing about the places it gave before. */
const unreadBy = (report: Record<string, SourceReport>) => (m: { source: string; country_code: string }) => {
  const read = report[openPlacesReport(m.country_code.trim())];
  return m.source === PLACE_SOURCES.open && (!read || read.missing === true);
};

/** A source that shrank by half is refused before anything is staged. */
async function refuseShrunkenSource(client: SqlClient, countries: string[], candidates: Candidate[], report: Record<string, SourceReport>) {
  const mapped = await client.query<{ source: string; country_code: string; n: number }>(
    `SELECT s.source,p.country_code,count(*)::int AS n FROM place_sources s JOIN places p ON p.id=s.place_id
     WHERE s.source=ANY($1::text[]) AND p.country_code=ANY($2::text[]) GROUP BY 1,2`, [Object.values(PLACE_SOURCES), countries]);
  const unread = unreadBy(report);
  const share = (source: string, rows: { n: number }[], list: Candidate[], where = '') => {
    const before = rows.reduce((total, m) => total + m.n, 0);
    const now = list.filter((c) => c.source === source || c.also.some((a) => a.source === source)).length;
    if (before >= 100 && now < before / 2) throw new Error(`${source}${where} returned ${now} places, under half of the ${before} already imported. Nothing was staged.`);
  };
  for (const source of [PLACE_SOURCES.geonames, PLACE_SOURCES.csc]) share(source, mapped.rows.filter((m) => m.source === source), candidates);
  // One file per country: each is judged on its own.
  for (const row of mapped.rows.filter((m) => m.source === PLACE_SOURCES.open && !unread(m))) {
    const country = row.country_code.trim();
    share(row.source, [row], candidates.filter((c) => c.country === country), ` ${country}`);
  }
}

/** Countries in portions of about this many records, so a worldwide run never holds every change at once (M-171). */
const PORTION = 25_000;
function portions(countries: string[], candidates: Candidate[]) {
  const byCountry = new Map<string, Candidate[]>(countries.map((country) => [country, []]));
  for (const candidate of candidates) byCountry.get(candidate.country)?.push(candidate);
  const out: { countries: string[]; candidates: Candidate[] }[] = [];
  for (const [country, list] of byCountry) {
    const last = out.at(-1);
    if (last && last.candidates.length + list.length <= PORTION) { last.countries.push(country); last.candidates.push(...list); }
    else out.push({ countries: [country], candidates: list });
  }
  return out;
}

const sourceIds = (candidates: Candidate[]) => candidates.flatMap((c) => [{ source: c.source, sourceId: c.sourceId }, ...c.also]);
/**
 * Compares candidates with the catalogue of the countries given. everySource holds the source ids of
 * the whole run: a record that moved to a country in another portion is not one the source dropped.
 */
export async function diffCandidates(client: SqlClient, settings: PlacesSettings, candidates: Candidate[], report: Record<string, SourceReport> = {},
  everySource = new Set(sourceIds(candidates).map((id) => `${id.source}|${id.sourceId}`))) {
  // Also what these records were matched to before, even when that place is in another country now.
  const mapped = await client.query<{ source: string; source_id: string; place_id: string; country_code: string }>(
    `SELECT s.source,s.source_id,s.place_id,p.country_code FROM place_sources s JOIN places p ON p.id=s.place_id
     WHERE s.source=ANY($1::text[]) AND (p.country_code=ANY($2::text[]) OR s.source_id=ANY($3::text[]))`,
    [Object.values(PLACE_SOURCES), settings.countries, sourceIds(candidates).map((id) => id.sourceId)]);
  const places = await client.query<PlaceRow>(
    `SELECT p.id,p.name,p.aliases,p.parent_name,p.region_name,p.country_code,p.kind,p.is_fine,p.status,p.source,p.staff_locked,p.latitude,p.longitude,p.population,p.name_keys,
            city.latitude AS parent_latitude,city.longitude AS parent_longitude
     FROM places p LEFT JOIN places city ON city.id=p.parent_id AND city.kind IN ('city','town')
     WHERE (p.country_code=ANY($1::text[]) OR p.id=ANY($2::uuid[])) AND p.status IN ('approved','retired')`,
    [settings.countries, mapped.rows.filter((m) => !settings.countries.includes(m.country_code.trim())).map((m) => m.place_id)]);
  const byId = new Map(places.rows.map((p) => [p.id, { ...p, country_code: p.country_code.trim() }]));
  const byKey = new Map<string, PlaceRow[]>();
  for (const p of byId.values()) {
    for (const key of p.name_keys.split('|').filter(Boolean)) {
      const k = `${p.country_code}|${key}`;
      byKey.set(k, [...(byKey.get(k) ?? []), p]);
    }
  }
  const mapping = new Map(mapped.rows.map((m) => [`${m.source}|${m.source_id}`, m.place_id]));
  const unread = unreadBy(report);
  const changes: Change[] = [];
  const claimed = new Set<string>();
  // Where each place is once this run is applied: a place without a position takes the position of
  // the first record matched to it, so a second record of the same place nearby joins it too (M-102).
  const located = new Map<string, { latitude: number; longitude: number }>();
  const position = (p: PlaceRow) => p.latitude !== null && p.longitude !== null ? { latitude: p.latitude, longitude: p.longitude } : located.get(p.id) ?? null;
  const added = new Map<string, { latitude: number; longitude: number; change: Change }[]>();
  for (const c of candidates) {
    const ids = [{ source: c.source, sourceId: c.sourceId }, ...c.also];
    const mappings = ids.map((id) => ({ source: id.source, sourceId: id.sourceId, version: new Date().toISOString().slice(0, 10) }));
    let placeId = ids.map((id) => mapping.get(`${id.source}|${id.sourceId}`)).find(Boolean) ?? null;
    if (!placeId) {
      // An existing place with the same name nearby (or, without coordinates, in the same region) is the same place.
      const key = placeKey(c.name);
      // A place another record already matched still takes this one when it is close (both records
      // describe the same place); only an unplaced match is limited to one record.
      const options = byKey.get(`${c.country}|${key}`) ?? [];
      const near = options.find((p) => { const at = position(p); return at !== null && distanceMeters(at.latitude, at.longitude, c.latitude, c.longitude) < 8_000; })
        ?? options.find((p) => !claimed.has(p.id) && position(p) === null && withinReach(p, c) && (placeKey(p.region_name) === placeKey(c.region) || placeKey(p.parent_name) === placeKey(c.parent) || !p.region_name));
      placeId = near?.id ?? null;
    }
    if (!placeId) {
      // Another record of a place this run adds, close by: it joins that new place.
      const addedKey = `${c.country}|${placeKey(c.name)}`;
      const sibling = (added.get(addedKey) ?? []).find((a) => distanceMeters(a.latitude, a.longitude, c.latitude, c.longitude) < 8_000);
      if (sibling) { (sibling.change.data.mappings as typeof mappings).push(...mappings); continue; }
      const change: Change = { action: 'add', placeId: randomUUID(), before: null, data: { ...fields(c), status: 'approved', source: c.source, sourceId: c.sourceId, license: LICENSES[c.source], mappings } };
      changes.push(change);
      added.set(addedKey, [...(added.get(addedKey) ?? []), { latitude: c.latitude, longitude: c.longitude, change }]);
      continue;
    }
    if (claimed.has(placeId)) {
      // A second record of a place this run already handled: remember its ids so later runs match it.
      const extra = mappings.filter((m) => mapping.get(`${m.source}|${m.sourceId}`) !== placeId);
      const place = byId.get(placeId);
      if (extra.length && place) changes.push({ action: 'update', placeId, before: SNAPSHOT(place), data: { mappings: extra } });
      continue;
    }
    claimed.add(placeId);
    const place = byId.get(placeId);
    if (!place) continue;
    const knownMappings = mappings.filter((m) => mapping.get(`${m.source}|${m.sourceId}`) !== placeId);
    if (place.staff_locked) {
      if (knownMappings.length) changes.push({ action: 'update', placeId, before: SNAPSHOT(place), data: { mappings: knownMappings } });
      continue;
    }
    const next: Record<string, unknown> = {};
    if (place.latitude === null || place.longitude === null) { next.latitude = c.latitude; next.longitude = c.longitude; located.set(placeId, { latitude: c.latitude, longitude: c.longitude }); }
    const newAliases = cleanAliases(place.name, [...place.aliases, ...c.aliases, c.name]);
    if (newAliases.length !== place.aliases.length || newAliases.some((a, i) => a !== place.aliases[i])) next.aliases = newAliases;
    if (!REVIEWED.has(place.source ?? '')) {
      const f = fields(c);
      if (place.name !== f.name) next.name = f.name;
      if ((place.parent_name ?? null) !== f.parentName) next.parentName = f.parentName;
      if ((place.region_name ?? null) !== f.regionName) next.regionName = f.regionName;
      if (place.is_fine !== f.isFine) next.isFine = f.isFine;
      if (place.kind !== f.kind) next.kind = f.kind;
      if (place.population !== f.population) next.population = f.population;
      if (place.latitude !== null && place.longitude !== null && distanceMeters(place.latitude, place.longitude, c.latitude, c.longitude) > 50) { next.latitude = c.latitude; next.longitude = c.longitude; }
      if (place.status === 'retired') next.status = 'approved';
    }
    if (Object.keys(next).length || knownMappings.length) changes.push({ action: 'update', placeId, before: SNAPSHOT(place), data: { ...next, mappings: knownMappings } });
  }
  // Records a source no longer has: retire the places that came only from it.
  // A place any source of this run still names stays, also when that record is in another portion.
  const stillNamed = new Set(mapped.rows.filter((m) => everySource.has(`${m.source}|${m.source_id}`)).map((m) => m.place_id));
  for (const m of mapped.rows) {
    if (stillNamed.has(m.place_id) || unread(m) || !settings.countries.includes(m.country_code.trim())) continue;
    const place = byId.get(m.place_id);
    if (!place || place.status !== 'approved' || place.staff_locked || place.source !== m.source || claimed.has(place.id)) continue;
    claimed.add(place.id);
    changes.push({ action: 'retire', placeId: place.id, before: SNAPSHOT(place), data: { status: 'retired' } });
  }
  return changes;
}

function fields(c: Candidate) {
  return { name: c.name, aliases: c.aliases, parentName: c.parent ?? null, regionName: c.region ?? null, country: c.country, kind: c.kind, isFine: c.fine, latitude: c.latitude, longitude: c.longitude, population: c.population };
}

/** Builds, compares and stages one run. Called by the worker's 'places-import' job. */
export async function stagePlacesImport(db: { query: SqlClient['query']; transaction<T>(fn: (client: SqlClient) => Promise<T>): Promise<T> }, fetcher: Fetcher, runId: string) {
  const settings = await loadPlacesSettings(db as SqlClient);
  await db.query("UPDATE place_import_runs SET countries=$2 WHERE id=$1 AND status='running'", [runId, settings.countries]);
  const report: Record<string, SourceReport> = {};
  try {
    const candidates = await buildCandidates(fetcher, settings, report);
    await db.transaction(async (client) => {
      const run = await client.query<{ status: string }>('SELECT status FROM place_import_runs WHERE id=$1 FOR UPDATE', [runId]);
      if (run.rows[0]?.status !== 'running') return;
      // Nobody decides an import while this one compares. One that waits is compared again here, so this replaces it.
      await client.query("SELECT id FROM place_import_runs WHERE status IN ('ready','active') ORDER BY id FOR UPDATE");
      const replaced = await client.query<{ run_id: string; last: number }>(
        "SELECT run_id,max(position) AS last FROM place_import_changes WHERE run_id IN (SELECT id FROM place_import_runs WHERE status='ready') GROUP BY run_id");
      for (const old of replaced.rows) for (let start = 0; start <= old.last; start += 20_000)
        await client.query('DELETE FROM place_import_changes WHERE run_id=$1 AND position>=$2 AND position<$3', [old.run_id, start, start + 20_000]);
      await client.query(`UPDATE place_import_runs SET status='discarded',decided_at=now(),reasons='{"replaced":true}'::jsonb WHERE status='ready'`);
      // The comparison covers every country this run found, so worldwide towns are matched, not re-added.
      const scope = importScope(settings, candidates);
      await client.query('UPDATE place_import_runs SET countries=$2 WHERE id=$1', [runId, scope]);
      await refuseShrunkenSource(client, scope, candidates, report);
      const counts: Record<string, number> = { add: 0, update: 0, retire: 0, candidates: candidates.length };
      const held: Record<string, number> = {};
      let harmless = 0;
      let position = 0;
      const everySource = new Set(sourceIds(candidates).map((id) => `${id.source}|${id.sourceId}`));
      for (const portion of portions(scope, candidates)) {
        const changes = await judgeChanges(client, await diffCandidates(client, { ...settings, countries: portion.countries }, portion.candidates, report, everySource));
        for (let start = 0; start < changes.length; start += 2000) {
          const batch = changes.slice(start, start + 2000).map((change) => ({ p: position++, a: change.action, id: change.placeId, d: change.data, b: change.before, h: change.held }));
          await client.query(
            `INSERT INTO place_import_changes(run_id,position,action,place_id,data,before,held)
             SELECT $1, x.p, x.a, x.id, x.d, x.b, x.h FROM jsonb_to_recordset($2::jsonb) AS x(p int, a text, id uuid, d jsonb, b jsonb, h text)`,
            [runId, JSON.stringify(batch)],
          );
        }
        for (const change of changes) {
          if (!change.twin) counts[change.action]!++;
          if (change.held) held[change.held] = (held[change.held] ?? 0) + 1; else harmless++;
        }
      }
      await client.query("UPDATE place_import_runs SET status='ready',sources=$2::jsonb,counts=$3::jsonb,finished_at=now() WHERE id=$1",
        [runId, JSON.stringify(report), JSON.stringify(counts)]);
      const activated = await client.query("SELECT 1 FROM place_import_runs WHERE status='active' LIMIT 1");
      const listed = await client.query<{ n: number }>("SELECT count(*)::int AS n FROM places WHERE status='approved'");
      // So much at once, new countries aside, says that a source is broken; then its harmless part isn't trusted either.
      const unusual = harmless + Object.entries(held).reduce((total, [reason, n]) => reason === 'country' ? total : total + n, 0);
      const whole = !settings.automatic ? 'off' : !activated.rows.length ? 'first' : unusual > normalWeek(Number(listed.rows[0]?.n ?? 0)) ? 'large' : null;
      await client.query('UPDATE place_import_runs SET reasons=$2::jsonb WHERE id=$1', [runId, JSON.stringify({ ...(whole ? { whole } : {}), held })]);
      if (!whole) await applyHarmless(client, runId, harmless, held, counts, position);
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'The import failed.';
    await db.query("UPDATE place_import_runs SET status='failed',error=$2,sources=$3::jsonb,finished_at=now() WHERE id=$1 AND status='running'", [runId, message.slice(0, 500), JSON.stringify(report)]);
    throw error;
  }
}

/**
 * Applies the harmless changes of a run without staff (M-239). What waits becomes its own run. If a
 * post or service would lose its place after all, or anything fails, nothing is applied and the whole run waits.
 */
async function applyHarmless(client: SqlClient, runId: string, harmless: number, held: Record<string, number>, counts: Record<string, number>, end: number) {
  const waiting = Object.values(held).reduce((total, n) => total + n, 0);
  if (!harmless && waiting) return;
  await client.query('SAVEPOINT harmless');
  try {
    const gone = await usedButGone(client);
    if (waiting) {
      const rest = randomUUID();
      await client.query(`INSERT INTO place_import_runs(id,status,countries,sources,requested_by,finished_at,reasons)
        SELECT $2,'ready',countries,sources,requested_by,now(),$3::jsonb FROM place_import_runs WHERE id=$1`, [runId, rest, JSON.stringify({ held, rest: true })]);
      for (let start = 0; start < end; start += 20_000)
        await client.query('UPDATE place_import_changes SET run_id=$2 WHERE run_id=$1 AND held IS NOT NULL AND position>=$3 AND position<$4', [runId, rest, start, start + 20_000]);
      for (const id of [runId, rest]) await client.query(`UPDATE place_import_runs SET counts=$2::jsonb || (SELECT jsonb_build_object(
        'add',count(*) FILTER (WHERE action='add'),'update',count(*) FILTER (WHERE action='update'),'retire',count(*) FILTER (WHERE action='retire'))
        FROM place_import_changes WHERE run_id=$1) WHERE id=$1`, [id, JSON.stringify({ candidates: counts.candidates })]);
    }
    await activateRun(client, runId, null);
    // Read after the changes hold their rows: somebody may have posted in one of these places meanwhile.
    if (await touchesUsed(client, runId) || await usedButGone(client) > gone) throw new Error('A place in use would have changed.');
    await client.query("UPDATE place_import_runs SET automatic=true,reasons='{}'::jsonb WHERE id=$1", [runId]);
    await client.query(`INSERT INTO audit_events(id,action,resource_id,metadata) SELECT $2,'places.import_applied',$1::text,counts || jsonb_build_object('waiting',$3::int) FROM place_import_runs WHERE id=$1::uuid`, [runId, randomUUID(), waiting]);
    await client.query('RELEASE SAVEPOINT harmless');
  } catch (error) {
    await client.query('ROLLBACK TO SAVEPOINT harmless');
    await client.query('UPDATE place_import_runs SET reasons=$2::jsonb WHERE id=$1', [runId, JSON.stringify({ whole: 'check', held, detail: (error instanceof Error ? error.message : 'Unknown error').slice(0, 200) })]);
  }
}

/** Applies every staged change of a ready run in one transaction. */
export async function activateRun(client: SqlClient, runId: string, by: string | null) {
  // In portions, copied inside the database: a worldwide run is far more than the API should hold.
  const last = (await client.query<{ last: number | null }>('SELECT max(position) AS last FROM place_import_changes WHERE run_id=$1', [runId])).rows[0]?.last ?? -1;
  const version = new Date().toISOString().slice(0, 10);
  for (let start = 0; start <= last; start += 5000) {
    const portion = [runId, start, start + 5000];
    await client.query(
      `INSERT INTO places(id,name,aliases,parent_name,region_name,country_code,kind,is_fine,status,source,source_id,source_license,source_version,latitude,longitude,population)
       SELECT c.place_id, x.name, ARRAY(SELECT jsonb_array_elements_text(x.aliases)), x."parentName", x."regionName", x.country, x.kind, x."isFine", 'approved',
         x.source, x."sourceId", x.license, $4, x.latitude, x.longitude, x.population
       FROM place_import_changes c, jsonb_to_record(c.data) AS x(name text, aliases jsonb, "parentName" text, "regionName" text, country text, kind text, "isFine" boolean,
         source text, "sourceId" text, license text, latitude double precision, longitude double precision, population integer)
       WHERE c.run_id=$1 AND c.position>=$2 AND c.position<$3 AND c.action='add'
       ON CONFLICT DO NOTHING`, [...portion, version]);
  }
  for (let start = 0; start <= last; start += 5000) {
    const portion = [runId, start, start + 5000];
    await client.query(
      `INSERT INTO place_sources(source,source_id,place_id,source_version)
       SELECT DISTINCT ON (x.source, x."sourceId") x.source, x."sourceId", CASE WHEN p.status='merged' THEN coalesce(p.replaced_by_id, p.id) ELSE p.id END, x.version
       FROM place_import_changes c JOIN places p ON p.id=c.place_id, jsonb_to_recordset(coalesce(c.data->'mappings','[]'::jsonb)) AS x(source text, "sourceId" text, version text)
       WHERE c.run_id=$1 AND c.position>=$2 AND c.position<$3
       ORDER BY x.source, x."sourceId", c.position DESC
       ON CONFLICT (source,source_id) DO UPDATE SET place_id=excluded.place_id,source_version=excluded.source_version,updated_at=now()`, portion);
    const rest = await client.query<{ place_id: string; data: Record<string, unknown> }>(
      "SELECT place_id,data FROM place_import_changes WHERE run_id=$1 AND position>=$2 AND position<$3 AND action<>'add' ORDER BY position", portion);
    for (const change of rest.rows) await applyFields(client, change.place_id, change.data);
  }
  await client.query("UPDATE place_import_runs SET status='active',decided_by=$2,decided_at=now() WHERE id=$1", [runId, by]);
}

/**
 * Puts back what the last activated run changed. Places it added are retired, never deleted, and a
 * place that a post or service uses by now stays as it can be chosen (M-239).
 */
export async function rollbackRun(client: SqlClient, runId: string, by: string) {
  const last = (await client.query<{ last: number | null }>('SELECT max(position) AS last FROM place_import_changes WHERE run_id=$1', [runId])).rows[0]?.last ?? -1;
  for (let end = last + 1; end > 0; end -= 5000) {
    const portion = [runId, end - 5000, end];
    await client.query(
      `UPDATE places p SET status='retired',updated_at=now() FROM place_import_changes c
       WHERE c.run_id=$1 AND c.position>=$2 AND c.position<$3 AND c.action='add' AND p.id=c.place_id AND p.status='approved'
         AND p.id NOT IN (${USED_PLACES})`, portion);
    const rest = await client.query<{ place_id: string; before: Record<string, unknown> }>(
      "SELECT place_id,before FROM place_import_changes WHERE run_id=$1 AND position>=$2 AND position<$3 AND action<>'add' AND before IS NOT NULL ORDER BY position DESC", portion);
    const gone = rest.rows.filter((change) => change.before.status === 'retired' || change.before.isFine === false).map((change) => change.place_id);
    const used = new Set(gone.length ? (await client.query<{ place_id: string }>(`SELECT place_id FROM (${USED_PLACES}) used WHERE place_id=ANY($1::uuid[])`, [gone])).rows.map((row) => row.place_id) : []);
    for (const change of rest.rows) {
      const before = { ...change.before };
      if (used.has(change.place_id)) { if (before.status === 'retired') delete before.status; if (before.isFine === false) delete before.isFine; }
      await applyFields(client, change.place_id, before);
    }
  }
  await client.query("UPDATE place_import_runs SET status='rolled_back',decided_by=$2,decided_at=now() WHERE id=$1", [runId, by]);
}

const COLUMNS: Record<string, string> = { name: 'name', aliases: 'aliases', parentName: 'parent_name', regionName: 'region_name', kind: 'kind', isFine: 'is_fine', status: 'status', latitude: 'latitude', longitude: 'longitude', population: 'population' };
async function applyFields(client: SqlClient, placeId: string, data: Record<string, unknown>) {
  const sets: string[] = [];
  const values: unknown[] = [placeId];
  for (const [field, column] of Object.entries(COLUMNS)) {
    if (!(field in data)) continue;
    values.push(data[field]);
    sets.push(`${column}=$${values.length}${column === 'aliases' ? '::text[]' : ''}`);
  }
  if (!sets.length) return;
  // Staff corrections made after staging win over the import, and a place merged since then stays merged,
  // also when an earlier import is rolled back (M-223).
  await client.query(`UPDATE places SET ${sets.join(',')},updated_at=now() WHERE id=$1 AND NOT staff_locked AND status<>'merged'`, values);
}
