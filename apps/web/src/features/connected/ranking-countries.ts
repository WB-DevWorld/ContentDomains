// Country helpers for Rankings when many countries have lists (the 120-country case):
// names, regions for grouping, forgiving search and the order the page picks a
// visitor's country in. Pure functions, so tests can run them without a browser.

export const countryName = (code: string) => { try { return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code; } catch { return code; } };

// UN geoscheme regions, with the Caribbean and the Middle East split out because
// that is how members think about hair trends. Unknown codes fall under "Other".
const REGIONS: [string, string][] = [
  ["Africa", "DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU YT MA MZ NA NE NG RE RW SH ST SN SC SL SO ZA SS SD TZ TG TN UG EH ZM ZW"],
  ["Caribbean", "AG AI AW BB BL BQ BS CU CW DM DO GD GP HT JM KN KY LC MF MQ MS PR SX TC TT VC VG VI"],
  ["North America", "US CA MX GL PM BM"],
  ["Central and South America", "AR BO BR BZ CL CO CR EC FK GF GT GY HN NI PA PE PY SR SV UY VE"],
  ["Europe", "AD AL AT AX BA BE BG BY CH CY CZ DE DK EE ES FI FO FR GB GG GI GR HR HU IE IM IS IT JE LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS RU SE SI SK SM UA VA XK"],
  ["Middle East", "AE BH IL IQ IR JO KW LB OM PS QA SA SY TR YE"],
  ["Asia", "AF AM AZ BD BN BT CN GE HK ID IN JP KG KH KP KR KZ LA LK MM MN MO MV MY NP PH PK SG TH TJ TL TM TW UZ VN"],
  ["Oceania", "AS AU CK FJ FM GU KI MH MP NC NF NR NU NZ PF PG PN PW SB TK TO TV VU WF WS"],
];
const REGION_OF = new Map<string, string>(REGIONS.flatMap(([region, codes]) => codes.split(" ").map(code => [code, region] as [string, string])));
export const REGION_ORDER = [...REGIONS.map(([region]) => region), "Other"];
export const regionOf = (code: string) => REGION_OF.get(code) ?? "Other";

// Everyday names people type that differ from the English display name.
const ALIASES: Record<string, string> = { GB: "uk britain england scotland wales", US: "usa america united states", AE: "uae emirates dubai", CI: "ivory coast cote d'ivoire", CD: "drc congo kinshasa", CG: "congo brazzaville", KR: "korea", NL: "holland", CZ: "czechia", SZ: "swaziland", MM: "burma", TR: "turkey turkiye" };
const fold = (value: string) => value.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[’']/g, "'").trim();

/** Codes that match what was typed: name start, word start, alias or exact code, best first. */
export function searchCountries(codes: string[], query: string) {
  const q = fold(query);
  if (!q) return codes;
  const scored = codes.map(code => {
    const name = fold(countryName(code));
    const alias = ALIASES[code] ?? "";
    const score = code.toLowerCase() === q ? 0 : name.startsWith(q) ? 1 : name.split(/[\s\-(]+/).some(word => word.startsWith(q)) ? 2 : alias.split(" ").some(word => word.startsWith(q)) || alias.includes(q) ? 3 : name.includes(q) ? 4 : -1;
    return { code, score, name };
  }).filter(item => item.score >= 0);
  return scored.sort((a, b) => a.score - b.score || a.name.localeCompare(b.name)).map(item => item.code);
}

/** Codes grouped by region, the given region first, then the fixed order; names A–Z inside. */
export function groupByRegion(codes: string[], firstRegion?: string) {
  const order = firstRegion ? [firstRegion, ...REGION_ORDER.filter(region => region !== firstRegion)] : REGION_ORDER;
  return order.map(region => ({ region, codes: codes.filter(code => regionOf(code) === region).sort((a, b) => countryName(a).localeCompare(countryName(b))) })).filter(group => group.codes.length);
}

/**
 * The country Rankings opens on when the link names none. First that has rankings wins:
 * the visitor's last choice here, their shopping country if they set one, the edge
 * country from the server, the region of the browser language, Ghana, then the country
 * with the most lists.
 */
export function preferredCountry(available: { countryCode: string; lists: number }[], hints: (string | null | undefined)[]) {
  const has = new Set(available.map(item => item.countryCode));
  for (const hint of [...hints, "GH"]) { const code = (hint ?? "").toUpperCase(); if (has.has(code)) return code; }
  return [...available].sort((a, b) => b.lists - a.lists || a.countryCode.localeCompare(b.countryCode))[0]?.countryCode ?? "";
}

/** "en-GH" → "GH"; null when the language carries no region. */
export function localeRegion(locale: string | undefined) {
  const match = /[-_]([A-Za-z]{2})(?:$|[-_])/.exec(locale ?? "");
  return match ? match[1].toUpperCase() : null;
}

export const RANKINGS_COUNTRY_KEY = "matlao:rankings-country";
export const RANKINGS_RECENT_KEY = "matlao:rankings-recent";
/** Most recent first, no repeats, at most five. */
export function pushRecent(recent: string[], code: string) { return [code, ...recent.filter(item => item !== code)].slice(0, 5); }
