import type { SqlClient } from '../database.js';
import { distanceMeters, PLACE_SOURCES } from '../places/places-import.js';
import { placeKey } from './place-key.js';
import { isLookWord, typedWords, type SearchWord } from './search-words.js';

// M-171: which place the words of an Explore search mean, anywhere in the world, and which places
// people use in it and around it. "braids tema" means the city in Greater Accra, not a village of
// the same name; "braids lome" means Lomé; "braids ghana" and "braids west africa" work too.
// Only places that have a public post or a service are ever returned, so the answer stays small
// however many places the catalogue holds, and no search reads every post (M-116).

/** How far "nearby" may reach, in kilometres, narrowest first. Beyond the last one nothing is nearby. */
export const NEARBY_STEPS_KM = [10, 30, 100] as const;
/** Matlao opens in Ghana, so an unknown visitor's namesakes are read as Ghanaian. */
const HOME_COUNTRY = 'GH';
const MAX_PHRASE_WORDS = 5;
const MAX_TOKENS = 12;
const MAX_NAMESAKES = 1000;
const MAX_PLACES_IN_USE = 20_000;
const REGION_NAMES_MS = 10 * 60_000;

const AREAS = new Map(Object.entries({
  'west africa': 'BJ BF CV CI GM GH GN GW LR ML MR NE NG SN SL TG',
  'east africa': 'BI KM DJ ER ET KE MG MW MU MZ RE RW SC SO SS SD TZ UG',
  'central africa': 'AO CM CF TD CG CD GQ GA ST',
  'southern africa': 'BW SZ LS NA ZA ZM ZW MZ MW',
  'north africa': 'DZ EG LY MA SD TN EH',
  africa: 'DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU YT MA MZ NA NE NG RE RW SH ST SN SC SL SO ZA SS SD TZ TG TN UG EH ZM ZW',
  caribbean: 'AG AI AW BB BL BQ BS CU CW DM DO GD GP HT JM KN KY LC MF MQ MS PR SX TC TT VC VG VI',
  'north america': 'US CA MX GL PM BM',
  'south america': 'AR BO BR CL CO EC FK GF GY PE PY SR UY VE',
  'central america': 'BZ CR GT HN NI PA SV',
  europe: 'AD AL AT AX BA BE BG BY CH CY CZ DE DK EE ES FI FO FR GB GG GI GR HR HU IE IM IS IT JE LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS RU SE SI SK SM UA VA XK',
  'middle east': 'AE BH IL IQ IR JO KW LB OM PS QA SA SY TR YE',
  asia: 'AF AM AZ BD BN BT CN GE HK ID IN JP KG KH KP KR KZ LA LK MM MN MO MV MY NP PH PK SG TH TJ TL TM TW UZ VN',
  oceania: 'AS AU CK FJ FM GU KI MH MP NC NF NR NU NZ PF PG PN PW SB TK TO TV VU WF WS',
}));
/** Everyday country names that differ from the English display name. "us" is left out: it is also a word. */
const COUNTRY_ALIASES: Record<string, string> = {
  uk: 'GB', britain: 'GB', 'great britain': 'GB', usa: 'US', america: 'US', uae: 'AE', emirates: 'AE',
  'ivory coast': 'CI', 'cote d ivoire': 'CI', drc: 'CD', 'dr congo': 'CD', congo: 'CG', korea: 'KR', holland: 'NL',
  'the netherlands': 'NL', 'the gambia': 'GM', swaziland: 'SZ', burma: 'MM', turkey: 'TR', 'czech republic': 'CZ', 'cape verde': 'CV',
};
const countryDisplay = new Intl.DisplayNames(['en'], { type: 'region' });
const COUNTRY_CODES = [...new Set([...AREAS.values()].flatMap((codes) => codes.split(' ')))];
export const countryLabel = (code: string) => { try { return countryDisplay.of(code) ?? code; } catch { return code; } };
const COUNTRIES = new Map<string, string>([
  ...COUNTRY_CODES.map((code) => [placeKey(countryLabel(code)), code] as [string, string]),
  ...Object.entries(COUNTRY_ALIASES),
]);
/** "Ghana braids" and "Ghana weaving" are names of a style, not a place. */
const STYLE_NAMES = /\bghana(?:ian)? (?:braids?|weaving|weaves?|cornrows?|twists?)\b/;

type Phrase = { key: string; start: number; end: number };
type PlaceHit = {
  id: string; name: string; parent_name: string | null; region_name: string | null; country_code: string;
  kind: string; is_fine: boolean; source: string | null; latitude: number | null; longitude: number | null; population: number | null; keys: string[];
};
type Used = { id: string; parent_name: string | null; region_name: string | null; country_code: string; latitude: number | null; longitude: number | null };
type Point = { latitude: number; longitude: number };
/** What a run of words names: a place, or a whole region, country or part of the world. */
type Candidate = Phrase & { score: number; label: string } & (
  | { scope: 'place'; place: PlaceHit }
  | { scope: 'region'; regions: string[]; country: string }
  | { scope: 'countries'; codes: string[] });

export type SearchArea = {
  /** The place as people read it, with its country when that is not the visitor's own. */
  label: string;
  /** Which of the search's words name it (indexes into searchWords). */
  words: number[];
  /** Places in use that are the place itself or lie in it. */
  inside: string[];
  /**
   * Places in use around it, step by step; empty for a region, a country or a wider area. The
   * first step also holds the places of the same town, however far apart, so it names no distance.
   */
  around: { withinKm?: number; ids: string[] }[];
  /** How far from its centre was looked, or null when nothing was measured: a region, a country, a place without a map position. */
  lookedKm: number | null;
  /** Whether the words surely mean this place: "home braids" may not mean a hamlet called Home. */
  sure: boolean;
  /** The country the place or region lies in; null for a country or a wider area itself. */
  country: string | null;
};

/** The words as typed, folded, each with the search word it became (none for "in", "near", …). */
function tokensOf(q: string, words: SearchWord[]) {
  return typedWords(q).slice(0, MAX_TOKENS)
    .map((typed) => ({ key: placeKey(typed), word: words.findIndex((word) => word.typed === typed) }));
}

/** Every run of words that could be a name, longest first. A word for a style or a trade never is one alone. */
function phrasesOf(tokens: ReturnType<typeof tokensOf>, words: SearchWord[]): Phrase[] {
  const phrases: Phrase[] = [];
  for (let start = 0; start < tokens.length; start++) {
    for (let end = start + 1; end <= Math.min(tokens.length, start + MAX_PHRASE_WORDS); end++) {
      const run = tokens.slice(start, end);
      if (run.some((token) => !token.key)) break;
      if (run.every((token) => token.word < 0)) continue;
      if (run.length === 1 && isLookWord(words[run[0].word])) continue;
      phrases.push({ key: run.map((token) => token.key).join(' '), start, end });
    }
  }
  return phrases.sort((a, b) => (b.end - b.start) - (a.end - a.start));
}

const IMPORTED = new Set<string>(Object.values(PLACE_SOURCES));
const isCity = (place: PlaceHit) => !place.is_fine || (place.population ?? 0) >= 100_000;
/** People, or a fair guess: a place on Matlao's own list is better known than an unlisted hamlet. */
const UNLISTED = 200;
const people = (place: PlaceHit) => Math.max(place.population ?? 0,
  !place.is_fine ? 1_000_000 : IMPORTED.has(place.source ?? '') ? UNLISTED : 20_000);
/** How far a city reaches from its centre: 8 km for a small one, up to 40 km for the largest. */
const reachKm = (place: PlaceHit) => isCity(place) ? Math.min(40, Math.max(8, Math.sqrt(people(place) / 12_000) * 1.3)) : 0;
const aboutKm = (distance: number) => Math.ceil(distance / 10) * 10;
const same = (a: string | null, b: string | null) => Boolean(a && b) && placeKey(a!) === placeKey(b!);
const point = (row: { latitude: number | null; longitude: number | null }): Point | null =>
  row.latitude === null || row.longitude === null ? null : { latitude: row.latitude, longitude: row.longitude };
const km = (a: Point, b: Point) => distanceMeters(a.latitude, a.longitude, b.latitude, b.longitude) / 1000;
const overlaps = (a: Phrase, b: Phrase) => a.start < b.end && b.start < a.end;
/** A region's name with and without the word for what it is: "Oyo State" is also "Oyo". */
const regionKeys = (name: string) => { const key = placeKey(name); return [...new Set([key, key.replace(/ (?:state|region|province|county|district)$/, '')])]; };

/** Reads the places a search means. One per service: it keeps the names of regions for ten minutes. */
export class SearchPlaces {
  private regions: { at: number; names: Promise<Map<string, { name: string; country: string }[]>> } | null = null;

  constructor(private readonly db: Pick<SqlClient, 'query'>) {}

  /** The place the words name in full, or null. */
  async named(q: string, words: SearchWord[], home?: string | null): Promise<SearchArea | null> {
    const tokens = tokensOf(q, words);
    const phrases = phrasesOf(tokens, words);
    if (!phrases.length) return null;
    const [hits, regions] = await Promise.all([this.placesCalled(phrases.map((phrase) => phrase.key), home ?? HOME_COUNTRY), this.regionNames()]);
    const candidates = this.candidates(phrases, hits, regions, home ?? HOME_COUNTRY, STYLE_NAMES.test(tokens.map((token) => token.key).join(' ')));
    if (!candidates.length) return null;
    // "madina accra": Madina is the place and Accra says which one. The more of the other words
    // a candidate explains, the better; then the better known place.
    const best = candidates.map((candidate) => {
      const context = candidates.filter((other) => !overlaps(candidate, other) && contains(other, candidate));
      const explained = phrases.filter((phrase) => !overlaps(candidate, phrase) && candidate.scope === 'place'
        && (regionKeys(candidate.place.region_name ?? '').includes(phrase.key) || placeKey(candidate.place.parent_name) === phrase.key));
      const covered = new Set<number>();
      for (const phrase of [candidate, ...context, ...explained]) for (let i = phrase.start; i < phrase.end; i++) if (tokens[i].word >= 0) covered.add(tokens[i].word);
      return { candidate, covered };
    }).sort((a, b) => b.covered.size - a.covered.size || b.candidate.score - a.candidate.score)[0];
    const { candidate, covered } = best;
    if (candidate.scope === 'place' && !point(candidate.place)) {
      // The same place from another source may know where it is.
      const twins = hits.filter((hit) => point(hit) && hit.country_code === candidate.place.country_code && hit.keys.includes(candidate.key) && !isCity(hit));
      const twin = twins.find((hit) => same(hit.region_name, candidate.place.region_name)) ?? (twins.length === 1 ? twins[0] : undefined);
      if (twin && !isCity(candidate.place)) candidate.place = { ...candidate.place, latitude: twin.latitude, longitude: twin.longitude };
    }
    const area = await this.area(candidate, [...covered], home ?? HOME_COUNTRY);
    // A name of one or two letters before a word nothing explains may be the start of another name: "da nang" is not Da.
    const next = tokens[candidate.end]?.word ?? -1;
    const half = candidate.key.length <= 2 && next >= 0 && !covered.has(next) && !isLookWord(words[next]);
    return { ...area, sure: !half && (candidate.scope !== 'place' || people(candidate.place) > UNLISTED || covered.size > 1) };
  }

  /** The area of one known place, for a name typed only in part. */
  async of(placeId: string, words: number[], home?: string | null): Promise<SearchArea | null> {
    const place = (await this.db.query<PlaceHit>(`SELECT ${PLACE_COLUMNS} FROM places WHERE id=$1`, [placeId])).rows[0];
    return place ? this.area({ scope: 'place', place: tidy(place), key: '', start: 0, end: 0, score: 0, label: place.name }, words, home ?? HOME_COUNTRY) : null;
  }

  private async placesCalled(keys: string[], home: string) {
    // Reads the index of migration 0131: every name and alias, without accents, whole.
    const rows = await this.db.query<PlaceHit>(
      `SELECT ${PLACE_COLUMNS} FROM places
       WHERE status='approved' AND string_to_array(btrim(name_keys,'|'),'|') && $1::text[]
       ORDER BY is_fine, (country_code = $2) DESC, population DESC NULLS LAST, id LIMIT ${MAX_NAMESAKES}`, [keys, home]);
    return rows.rows.map(tidy);
  }

  private regionNames() {
    if (!this.regions || Date.now() - this.regions.at > REGION_NAMES_MS) {
      const names = this.db.query<{ region_name: string; country_code: string }>(
        "SELECT DISTINCT region_name, country_code FROM places WHERE status='approved' AND region_name IS NOT NULL").then(({ rows }) => {
        const found = new Map<string, { name: string; country: string }[]>();
        for (const row of rows) for (const key of regionKeys(row.region_name)) if (key) found.set(key, [...(found.get(key) ?? []), { name: row.region_name, country: row.country_code.trim() }]);
        return found;
      });
      this.regions = { at: Date.now(), names };
      // A failed read is not kept.
      names.catch(() => { this.regions = null; });
    }
    return this.regions.names;
  }

  private candidates(phrases: Phrase[], hits: PlaceHit[], regions: Map<string, { name: string; country: string }[]>, home: string, styleName: boolean): Candidate[] {
    const found: Candidate[] = [];
    // A longer name wins over the shorter ones inside it: "new york" is not York.
    const inLonger = (phrase: Phrase) => found.some((other) => other.end - other.start > phrase.end - phrase.start && other.start <= phrase.start && other.end >= phrase.end);
    const near = (country: string) => country === home ? 50 : country === HOME_COUNTRY ? 10 : 1;
    for (const phrase of phrases) {
      if (inLonger(phrase)) continue;
      const codes = AREAS.get(phrase.key)?.split(' ');
      const country = COUNTRIES.get(phrase.key);
      if (codes) found.push({ ...phrase, scope: 'countries', codes, label: titled(phrase.key), score: 1e9 });
      else if (country && !(styleName && country === 'GH')) found.push({ ...phrase, scope: 'countries', codes: [country], label: countryLabel(country), score: 2e7 });
      else if (country) continue;
      // Below any city, above a village: "lagos" is the city, "ashanti" the region.
      // In the visitor's own country it is above a country of that name: Georgia, for someone in the US.
      const named = regions.get(phrase.key) ?? [];
      for (const code of new Set(named.map((region) => region.country))) {
        const spellings = named.filter((region) => region.country === code).map((region) => region.name);
        found.push({ ...phrase, scope: 'region', regions: spellings, country: code, label: spellings[0], score: country && code === home ? 3e7 : 90_000 * near(code) });
      }
      for (const place of hits) {
        // Regions and countries on the list are read as the areas above.
        if (place.kind === 'region' || place.kind === 'country' || !place.keys.includes(phrase.key)) continue;
        // A name of one or two letters counts only as the place's own (Ho, Wa), not as another spelling ("no").
        if (phrase.key.length <= 2 && place.keys[0] !== phrase.key) continue;
        found.push({ ...phrase, scope: 'place', place, label: place.name, score: people(place) * near(place.country_code) });
      }
    }
    return found;
  }

  private async area(meant: Candidate, words: number[], home: string): Promise<SearchArea> {
    const country = meant.scope === 'place' ? meant.place.country_code : meant.scope === 'region' ? meant.country : null;
    const label = country && country !== home ? `${meant.label}, ${countryLabel(country)}` : meant.label;
    if (meant.scope !== 'place') {
      const used = await this.placesInUse(meant.scope === 'countries' ? meant.codes : [meant.country], meant.scope === 'region' ? meant.regions : null, null, null);
      return { label, words, inside: used.map((row) => row.id), around: [], lookedKm: null, sure: false, country };
    }
    const { place } = meant;
    const centre = point(place) ?? await this.centreOf(place);
    const reach = reachKm(place);
    const used = await this.placesInUse([place.country_code], null, place, centre ? { centre, km: reach + NEARBY_STEPS_KM[NEARBY_STEPS_KM.length - 1] } : null);
    const away = new Map(used.map((row) => { const at = point(row); return [row.id, centre && at ? km(centre, at) : Infinity]; }));
    // A town's own areas name it as their parent, in the same region; a city also holds what lies within its reach.
    const partOf = (row: Used) => row.id === place.id || (row.country_code === place.country_code && same(row.parent_name, place.name)
      && (!row.region_name || !place.region_name || same(row.region_name, place.region_name)));
    const inside = used.filter((row) => partOf(row) || (reach > 0 && away.get(row.id)! <= reach)).map((row) => row.id);
    // Two areas of one town are neighbours even where a map position is missing. A parent that is
    // itself the region ("Volta") is far too wide for that.
    const sameTown = (row: Used) => same(row.parent_name, place.parent_name) && same(row.region_name, place.region_name)
      && row.country_code === place.country_code && !same(place.parent_name, place.region_name);
    const around = NEARBY_STEPS_KM.map((step, index) => ({
      ...(index > 0 ? { withinKm: aboutKm(reach + step) } : {}),
      ids: used.filter((row) => partOf(row) || sameTown(row) || away.get(row.id)! <= reach + step).map((row) => row.id),
    })).filter((step, index, all) => step.ids.length > 0 && (index === 0 || step.ids.length > all[index - 1].ids.length));
    return { label, words, inside, around, lookedKm: centre ? aboutKm(reach + NEARBY_STEPS_KM[NEARBY_STEPS_KM.length - 1]) : null, sure: false, country };
  }

  /** The middle of the places that belong to a place without a map position, or of its town. */
  private async centreOf(place: PlaceHit): Promise<Point | null> {
    for (const parent of [place.name, same(place.parent_name, place.region_name) ? null : place.parent_name]) {
      if (!parent) continue;
      const row = (await this.db.query<{ latitude: number | null; longitude: number | null }>(
        `SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY latitude) AS latitude, percentile_cont(0.5) WITHIN GROUP (ORDER BY longitude) AS longitude
         FROM places WHERE to_tsvector('simple'::regconfig, name || ' ' || coalesce(parent_name, '')) @@ plainto_tsquery('simple', $1)
           AND lower(parent_name)=lower($1) AND country_code=$2 AND status='approved' AND latitude IS NOT NULL
           AND ($3::text IS NULL OR region_name IS NULL OR region_name=$3)`, [parent, place.country_code, place.region_name])).rows[0];
      if (row && row.latitude !== null) return { latitude: row.latitude, longitude: row.longitude! };
    }
    return null;
  }

  /**
   * Places with a public post or an active service, in these countries (and region, or belonging to
   * one place), or close to a point. The places of posts are read by stepping through the
   * place index of migration 0067, one step per place in use, never post by post.
   */
  private async placesInUse(countries: string[], regions: string[] | null, place: PlaceHit | null, circle: { centre: Point; km: number } | null): Promise<Used[]> {
    const span = circle ? circle.km / 110.5 : 0;
    const wide = circle ? span / Math.max(0.05, Math.cos((circle.centre.latitude * Math.PI) / 180)) : 0;
    const rows = await this.db.query<Used>(
      `WITH RECURSIVE posted(id) AS (
         (SELECT p.place_id FROM posts p WHERE p.status='published' AND p.visibility='public' ORDER BY p.place_id LIMIT 1)
         UNION ALL
         SELECT (SELECT p.place_id FROM posts p WHERE p.status='published' AND p.visibility='public' AND p.place_id > posted.id ORDER BY p.place_id LIMIT 1)
         FROM posted WHERE posted.id IS NOT NULL),
       used AS (
         SELECT id FROM posted WHERE id IS NOT NULL
         UNION SELECT place_id FROM content_offerings WHERE kind='service' AND status='active' AND place_id IS NOT NULL
         UNION SELECT place_id FROM offering_areas)
       SELECT l.id, l.parent_name, l.region_name, l.country_code, l.latitude, l.longitude FROM used JOIN places l ON l.id=used.id
       WHERE (l.country_code = ANY($1::text[]) AND ($2::text[] IS NULL OR l.region_name=ANY($2::text[]))
              AND ($3::uuid IS NULL OR l.id=$3 OR lower(l.parent_name) = ANY($8::text[])))
          OR ($4::float8 IS NOT NULL AND abs(l.latitude-$4::float8) <= $6::float8
              -- Either way round the world: Fiji lies on both sides of the date line.
              AND least(abs(l.longitude-$5::float8), 360-abs(l.longitude-$5::float8)) <= $7::float8)
       LIMIT ${MAX_PLACES_IN_USE}`,
      [countries, regions, place?.id ?? null, circle?.centre.latitude ?? null, circle?.centre.longitude ?? null, span, wide,
        place ? [place.name, place.parent_name ?? ''].filter(Boolean).map((name) => name.toLowerCase()) : null]);
    return rows.rows.map((row) => ({ ...row, country_code: row.country_code.trim() }));
  }
}

const PLACE_COLUMNS = `id,name,parent_name,region_name,country_code,kind,is_fine,source,latitude,longitude,population,string_to_array(btrim(name_keys,'|'),'|') AS keys`;
const tidy = (row: PlaceHit): PlaceHit => ({ ...row, country_code: row.country_code.trim() });
const titled = (key: string) => key.replace(/\b[a-z]/g, (letter) => letter.toUpperCase());

/** Whether one named thing holds another: "ghana" holds Osu, "accra" holds Madina, never the other way round. */
function contains(outer: Candidate, inner: Candidate): boolean {
  if (outer.scope === 'countries') return inner.scope === 'place' ? outer.codes.includes(inner.place.country_code)
    : inner.scope === 'region' ? outer.codes.includes(inner.country) : outer.codes.length > inner.codes.length && inner.codes.every((code) => outer.codes.includes(code));
  if (inner.scope !== 'place') return false;
  if (outer.scope === 'region') return outer.country === inner.place.country_code && outer.regions.some((region) => same(region, inner.place.region_name));
  const [big, small] = [outer.place, inner.place];
  if (big.country_code !== small.country_code || people(big) <= people(small)) return false;
  if (same(small.parent_name, big.name)) return true;
  const [a, b] = [point(big), point(small)];
  return Boolean(a && b) && isCity(big) && km(a!, b!) <= reachKm(big) + NEARBY_STEPS_KM[0];
}
