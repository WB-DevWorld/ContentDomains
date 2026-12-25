#!/usr/bin/env node
// M-173: runs the fifty searches of apps/api/test/fixtures/searches.json against a Matlao address and
// says how many give a useful result. The rule is in the list's own `about`. Signed out and read only.
//   node scripts/quality/search-check.mjs https://staging.matlao.com
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const { searches } = JSON.parse(readFileSync(new URL('../../apps/api/test/fixtures/searches.json', import.meta.url), 'utf8'));
const FIRST = 5;
const placeText = (place) => (place ? [place.name, place.parentName, place.regionName].filter(Boolean).join(' ') : '');

/** Why an answer is not useful, or null when it is. */
export function problem(search, answer) {
  const results = [
    ...answer.posts.slice(0, FIRST).map((post) => ({
      text: [post.title, post.caption, post.styleCategory, post.collection?.name, ...(post.hashtags ?? [])].join(' '), place: placeText(post.place),
    })),
    ...answer.services.slice(0, FIRST).map((service) => ({
      text: `${service.name} ${service.description}`, place: [service.place, ...(service.serviceAreas ?? [])].map(placeText).join(' '),
    })),
  ];
  if (!results.length) return 'nothing found';
  const look = new RegExp(search.look, 'i');
  if (!results.some((result) => look.test(result.text))) return 'the look is not in the first results';
  const place = search.place && new RegExp(search.place, 'i');
  if (place && !answer.nearby && !results.some((result) => look.test(result.text) && place.test(result.place))) return 'not in the place asked for';
  // A price or a visit must be used, or the answer must say that it was left out.
  if (search.max && answer.filters?.maxPrice !== search.max && !answer.note?.leftOut) return 'the price was not used';
  if (search.home && !answer.filters?.homeVisits && !answer.note?.leftOut) return 'the home visit was not used';
  return null;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const origin = new URL(process.argv[2] ?? 'https://staging.matlao.com').origin;
  let useful = 0;
  for (const search of searches) {
    const response = await fetch(`${origin}/api/search?q=${encodeURIComponent(search.q)}`);
    const why = response.ok ? problem(search, await response.json()) : `answer ${response.status}`;
    if (!why) useful += 1;
    console.log(`${why ? '✗' : '✓'} ${search.q}${why ? `: ${why}` : ''}`);
  }
  console.log(`${useful} of ${searches.length} useful (${Math.round((useful / searches.length) * 100)}%)`);
}
