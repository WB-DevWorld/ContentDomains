// This small offline catalogue is part of the prototype. IDs are stable across display-name edits.
const placeRows = [
  ["GH", "osu", "Osu", "Accra"],
  ["GH", "east-legon", "East Legon", "Accra"],
  ["GH", "spintex", "Spintex", "Greater Accra"],
  ["GH", "adabraka", "Adabraka", "Accra"],
  ["GH", "labone", "Labone", "Accra"],
  ["GH", "aburi", "Aburi", "Akuapem South"],
  ["GH", "james-town", "Jamestown", "Accra"],
  ["GH", "cantonments", "Cantonments", "Accra"],
  ["NG", "yaba", "Yaba", "Lagos"],
  ["NG", "surulere", "Surulere", "Lagos"],
  ["NG", "ikeja-gra", "Ikeja GRA", "Lagos"],
  ["NG", "wuse-2", "Wuse 2", "Abuja"],
  ["US", "harlem", "Harlem", "New York City"],
  ["US", "bed-stuy", "Bedford-Stuyvesant", "New York City"],
  ["US", "east-point", "East Point", "Fulton County"],
] as const;

function normal(value: string) {
  return value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
const aliases: Record<string, string> = {
  "bed stuy": "bedford stuyvesant",
  "james town": "jamestown",
  "wuse ii": "wuse 2",
};
const broadNames = new Set([
  "accra",
  "akra",
  "nkran",
  "accra metropolitan",
  "greater accra",
  "ghana",
  "kumasi",
  "coomassie",
  "ashanti",
  "lagos",
  "eko",
  "abuja",
  "nigeria",
  "new york",
  "new york city",
  "nyc",
  "united states",
  "usa",
  "us",
  "london",
  "england",
  "paris",
  "nairobi",
  "addis ababa",
  "johannesburg",
  "atlanta",
  "los angeles",
  "washington dc",
  "kano",
  "ibadan",
  "greater london",
  "united kingdom",
  "uk",
]);

export type Place = {
  id: string;
  name: string;
  parent: string;
  status: "catalogue" | "provisional";
};
export const fineAreas: Record<string, string[]> = {};
for (const [country, , name] of placeRows)
  (fineAreas[country] ??= []).push(name);

export function resolvePlace(
  country: string,
  locality: string,
  parent = "",
): Place | undefined {
  if (!/^[A-Z]{2}$/.test(country)) return;
  const countryName = new Intl.DisplayNames(["en"], {
    type: "region",
    fallback: "none",
  }).of(country);
  if (!countryName) return;
  const key = aliases[normal(locality)] || normal(locality);
  const known = placeRows.find(
    ([code, , name]) => code === country && normal(name) === key,
  );
  if (known)
    return {
      id: known[0] + "-" + known[1],
      name: known[2],
      parent: known[3],
      status: "catalogue",
    };
  const matches = approvedPlaces(country).filter(
    (p) =>
      normal(p.name) === key &&
      (!parent || normal(p.parent) === normal(parent)),
  );
  if (matches.length === 1) return { ...matches[0], status: "catalogue" };
  if (matches.length > 1) return;
  const parentKey = normal(parent);
  if (
    !key ||
    key.length < 2 ||
    key.length > 100 ||
    parentKey.length < 2 ||
    parentKey.length > 100 ||
    !/\p{L}/u.test(key) ||
    !/\p{L}/u.test(parentKey) ||
    key === parentKey ||
    key === normal(countryName) ||
    key === normal(country) ||
    broadNames.has(key) ||
    /\b(state|province|region|metropolitan area|country)\b/.test(key) ||
    /^\d|@|https?:|\b(road|avenue|street)\b/i.test(locality)
  )
    return;
  const id = [country, "provisional", parentKey, key]
    .map(encodeURIComponent)
    .join("/");
  if (placeDecision(id)?.approved === false) return;
  return {
    id,
    name: locality.trim(),
    parent: parent.trim(),
    status: "provisional",
  };
}
export function hasFineLocality(
  country: string,
  locality: string,
  parent = "",
) {
  return Boolean(resolvePlace(country, locality, parent));
}

export type PlaceDecision = {
  place: Place;
  country: string;
  approved: boolean;
  reason: string;
  by: string;
  at: number;
};
const decisionKey = "matlao:reviewed-places:v1:";
export function placeDecision(id: string): PlaceDecision | undefined {
  if (typeof window === "undefined") return;
  try {
    return (
      JSON.parse(window.localStorage.getItem(decisionKey + id) || "null") ??
      undefined
    );
  } catch {
    return;
  }
}
function approvedPlaces(country: string): Place[] {
  const result: Place[] = [];
  if (typeof window === "undefined") return result;
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (!key?.startsWith(decisionKey)) continue;
      const decision = placeDecision(key.slice(decisionKey.length));
      if (decision?.country === country && decision.approved)
        result.push(decision.place);
    }
  } catch {}
  return result;
}
export function listFineAreas(country: string) {
  const reviewed = approvedPlaces(country),
    counts = new Map<string, number>();
  for (const p of reviewed)
    counts.set(normal(p.name), (counts.get(normal(p.name)) ?? 0) + 1);
  return [
    ...(fineAreas[country] ?? []),
    ...reviewed
      .filter((p) => counts.get(normal(p.name)) === 1)
      .map((p) => p.name),
  ];
}
export function recordPlaceDecision(value: PlaceDecision) {
  window.localStorage.setItem(
    decisionKey + value.place.id,
    JSON.stringify(value),
  );
  window.dispatchEvent(new Event("matlao:place-review"));
}
