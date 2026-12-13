import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";

// A page that exists must never be rewritten to /unavailable/. In the 12 December staging
// release the old "admin" entry hid every /admin page behind a 404.
test("no built page is shadowed by an unavailable rewrite", () => {
  const config = readFileSync(new URL("../next.config.ts", import.meta.url), "utf8");
  const listed = [...(config.match(/\.\.\.\[([^\]]*)\]\.map\(path => \(\{ source: `\/\$\{path\}\/:path\*`, destination: "\/unavailable\/"/)?.[1] ?? "").matchAll(/"([^"]+)"/g)].map(match => match[1]);
  const single = [...config.matchAll(/source: "\/([^/"]+)\/:path\*", destination: "\/unavailable\/"/g)].map(match => match[1]);
  const blocked = new Set([...listed, ...single]);
  // Since Promote went live (M-058) no page is rewritten; any future entry is still checked.
  assert.ok(blocked.size > 0 || !config.includes('destination: "/unavailable/"'), "the rewrite list was found");
  const app = new URL("../src/app/", import.meta.url);
  const routes = readdirSync(app).filter(name => statSync(new URL(name, app)).isDirectory());
  assert.ok(routes.includes("admin"));
  for (const route of routes) assert.ok(!blocked.has(route), `/${route}/ is a real page but is rewritten to /unavailable/`);
});
