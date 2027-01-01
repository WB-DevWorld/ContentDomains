#!/usr/bin/env node
/**
 * Builds the place catalogue rows (M-088) from apps/api/data/places/*.json and prints
 * one SQL statement that inserts them. Paste the output into a NEW migration: an applied
 * migration must never change. Ids are derived from each row's source id, so running the
 * script again gives the same ids and ON CONFLICT keeps re-runs harmless.
 *
 *   node apps/api/scripts/build-places-seed.mjs > /tmp/places.sql
 *   node apps/api/scripts/build-places-seed.mjs --count       # rows per country
 */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const VERSION = '2026-12-13';

/** Letters folded to plain a-z. Keep in step with src/content/place-key.ts and the 0055 trigger. */
export const FOLD_FROM = 'ÀÁÂÃÄÅàáâãäåĀāĂăĄąÇçĆćĈĉĊċČčĎďĐđÈÉÊËèéêëĒēĔĕĖėĘęĚěĜĝĞğĠġĢģĤĥĦħÌÍÎÏìíîïĨĩĪīĬĭĮįİıĴĵĶķĹĺĻļĽľĿŀŁłÑñŃńŅņŇňŊŋÒÓÔÕÖØòóôõöøŌōŎŏŐőƆɔŔŕŖŗŘřŚśŜŝŞşŠšȘșŢţȚțŤťŦŧÙÚÛÜùúûüŨũŪūŬŭŮůŰűŲųŴŵÝýÿŶŷŸŹźŻżŽžƐɛƊɗƁɓƘƙẸẹỌọṢṣ';
export const FOLD_TO = 'AAAAAAaaaaaaAaAaAaCcCcCcCcCcDdDdEEEEeeeeEeEeEeEeEeGgGgGgGgHhHhIIIIiiiiIiIiIiIiIiJjKkLlLlLlLlLlNnNnNnNnNnOOOOOOooooooOoOoOoOoRrRrRrSsSsSsSsSsTtTtTtTtUUUUuuuuUuUuUuUuUuUuWwYyyYyYZzZzZzEeDdBbKkEeOoSs';
export const FOLD_DROP = Array.from({ length: 0x70 }, (_, index) => String.fromCharCode(0x300 + index)).join('');
if ([...FOLD_FROM].length !== [...FOLD_TO].length) throw new Error('Fold map lengths differ');

/** The same key as placeKey() in src/content/place-key.ts and the places_search_keys trigger. */
export function placeKey(value) {
  const to = [...FOLD_TO];
  const map = new Map([...[...FOLD_FROM].map((ch, i) => [ch, to[i]]), ...[...FOLD_DROP].map(mark => [mark, ''])]);
  return [...String(value ?? '')].map(ch => map.get(ch) ?? ch).join('').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function uuidFor(sourceId) {
  const h = createHash('sha1').update('matlao-place:' + sourceId).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${((parseInt(h[16], 16) & 3) | 8).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
/** Places whose name was corrected later keep the source id, and so the place id, of their first name. */
const FIRST_IDS = {
  'GH/area/accra/ashaley-botwe': 'GH/area/accra/ashale-botwe', // M-223, migration 0172
  'GH/area/accra/la-bawaleshie': 'GH/area/accra/bawaleshie', // M-223, migration 0181
};
const slug = value => placeKey(value).replace(/ /g, '-');
const split = entry => { const [name, ...aliases] = entry.split('|').map(s => s.trim()); return { name, aliases }; };

export function buildRows() {
  const dataDir = new URL('../data/places/', import.meta.url);
  const curated = JSON.parse(readFileSync(new URL('curated.json', dataDir), 'utf8'));
  const geonames = JSON.parse(readFileSync(new URL('geonames-gh-ng.json', dataDir), 'utf8'));
  const rows = [];
  const add = row => { const sourceId = FIRST_IDS[row.sourceId] ?? row.sourceId; rows.push({ ...row, sourceId, id: uuidFor(sourceId) }); return rows.at(-1); };

  for (const [country, data] of Object.entries(curated)) {
    if (country.startsWith('_')) continue;
    const countryName = new Intl.DisplayNames(['en'], { type: 'region' }).of(country);
    const seen = new Map(); // key -> row, for de-duplication within a country
    const remember = (row) => { for (const k of [row.name, ...row.aliases].map(placeKey)) if (!seen.has(k)) seen.set(k, row); };
    const regions = new Map();
    const region = (name) => {
      if (!name) return null;
      if (!regions.has(name)) {
        const row = add({ sourceId: `${country}/region/${slug(name)}`, name, aliases: [], parent: countryName, region: null, country, kind: 'region', fine: false, license: 'Matlao reviewed list' });
        regions.set(name, row); remember(row);
      }
      return regions.get(name);
    };
    for (const name of data.regions) region(name);
    const broad = new Map();
    for (const item of data.broad) {
      if (placeKey(item.name) === placeKey(countryName) || item.region === '') {
        const row = add({ sourceId: `${country}/country`, name: item.name, aliases: item.aliases, parent: null, region: null, country, kind: 'country', fine: false, license: 'Matlao reviewed list' });
        remember(row); continue;
      }
      const parent = region(item.region);
      const row = add({ sourceId: `${country}/city/${slug(item.name)}`, name: item.name, aliases: item.aliases, parent: item.region, parentId: parent?.id, region: item.region, country, kind: 'city', fine: false, license: 'Matlao reviewed list' });
      broad.set(item.name, row); remember(row);
    }
    const towns = new Map();
    for (const group of data.towns) {
      const parent = region(group.region);
      for (const entry of group.names) {
        const { name, aliases } = split(entry);
        if (seen.has(placeKey(name))) throw new Error(`Duplicate ${country} town ${name}`);
        const row = add({ sourceId: `${country}/town/${slug(name)}`, name, aliases, parent: group.region, parentId: parent?.id, region: group.region, country, kind: 'town', fine: true, license: 'Matlao reviewed list' });
        towns.set(name, row); remember(row);
      }
    }
    for (const group of data.areas) {
      const city = broad.get(group.parent) ?? towns.get(group.parent);
      if (!city) throw new Error(`Unknown parent ${group.parent}`);
      for (const entry of group.names) {
        const { name, aliases } = split(entry);
        const existing = seen.get(placeKey(name));
        // A town listed again as an area of its city (Sekondi, Tafo) stays one place.
        if (existing && existing.fine) continue;
        add({ sourceId: `${country}/area/${slug(group.parent)}/${slug(name)}`, name, aliases, parent: group.parent, parentId: city.id, region: group.region, country, kind: group.kind, fine: true, license: 'Matlao reviewed list' });
        remember(rows.at(-1));
      }
    }
    for (const [c, name, regionName] of geonames.rows) {
      if (c !== country || seen.has(placeKey(name))) continue;
      const parent = region(regionName);
      remember(add({ sourceId: `${country}/geonames/${slug(regionName)}/${slug(name)}`, name, aliases: [], parent: regionName || null, parentId: parent?.id, region: regionName || null, country, kind: 'town', fine: true, license: 'CC BY 4.0, GeoNames' }));
    }
  }
  return rows;
}

const main = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
const rows = main ? buildRows() : [];
if (!main) {
  // Imported by a test: export only.
} else if (process.argv.includes('--count')) {
  const by = {};
  for (const r of rows) { const k = `${r.country} ${r.fine ? 'fine' : 'broad'}`; by[k] = (by[k] ?? 0) + 1; }
  process.stdout.write(JSON.stringify(by, null, 1) + '\n');
} else {
  const json = JSON.stringify(rows.map(r => ({ id: r.id, s: r.sourceId, n: r.name, a: r.aliases, p: r.parent, r: r.region, c: r.country, k: r.kind, f: r.fine, pid: r.parentId ?? null, l: r.license })))
    .replace(/\},\{/g, '},\n{');
  if (json.includes('$places$')) throw new Error('Data contains the SQL quote marker');
  process.stdout.write(`INSERT INTO places(id,name,aliases,parent_name,region_name,country_code,kind,is_fine,status,parent_id,source,source_id,source_license,source_version)
SELECT x.id, x.n, ARRAY(SELECT jsonb_array_elements_text(x.a)), x.p, x.r, x.c, x.k, x.f, 'approved', x.pid, 'matlao-catalogue', x.s, x.l, '${VERSION}'
FROM jsonb_to_recordset($places$${json}$places$::jsonb)
  AS x(id uuid, s text, n text, a jsonb, p text, r text, c text, k text, f boolean, pid uuid, l text)
ON CONFLICT DO NOTHING;
`);
}
