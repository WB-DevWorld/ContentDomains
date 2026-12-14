import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("Studio offers Use my location and an optional pin on a free map (M-092)", () => {
  const studio = read("src/features/connected/Studio.tsx");
  assert.match(studio, />\{check\.state === "checking" \? "Finding places near you…" : "Use my location"\}</);
  // Coordinates go in a POST body, never in an address.
  assert.match(studio, /api<\{ items: Place\[\]; countryCode: string \| null \}>\("\/api\/places\/nearby", \{ method: "POST"/);
  assert.match(studio, /Your exact location is not saved\./);
  assert.match(studio, /\.\.\.\(pin \? \{ pin \} : \{\}\)/);
  assert.match(studio, /Mark it on a map \(optional\)/);
  // The map library loads only when a map is opened.
  assert.match(studio, /dynamic\(\(\) => import\("\.\/LocationMap"\), \{ ssr: false/);
  const map = read("src/features/connected/LocationMap.tsx");
  assert.match(map, /https:\/\/tiles\.openfreemap\.org\/styles\/liberty/);
  assert.match(map, /setWorkerUrl\(`\/maplibre\/maplibre-gl-worker-\$\{maplibregl\.getVersion\(\)\}\.js`\)/);
  assert.match(map, /The map could not load on this device/);
});

test("the site lets its own pages ask for location and load the free map tiles", () => {
  const config = read("next.config.ts");
  assert.match(config, /geolocation=\(self\)/);
  assert.match(config, /"img-src [^"]*https:\/\/tiles\.openfreemap\.org"/);
  assert.match(config, /"connect-src [^"]*https:\/\/tiles\.openfreemap\.org"/);
  assert.match(config, /"worker-src 'self' blob:"/);
  assert.match(read("scripts/build.mjs"), /copy-map-worker\.mjs/);
});

test("Admin › Places lists possible duplicates and lets staff keep one (M-102)", () => {
  const page = read("src/features/connected/PlacesAdmin.tsx");
  assert.match(page, /<h2>Possible duplicates<\/h2>/);
  assert.match(page, /`\/api\/admin\/places\/\$\{other\.id\}\/merge`, \{ intoPlaceId: place\.id \}/);
  assert.match(page, /These are different places/);
});

test("Admin › Places can merge every imported copy of our own places in one click (M-102)", () => {
  const page = read("src/features/connected/PlacesAdmin.tsx");
  assert.match(page, /"\/api\/admin\/places\/duplicates\/merge-imported", \{ countryCode: country \}/);
  assert.match(page, /Merge every imported copy of our own places/);
});
