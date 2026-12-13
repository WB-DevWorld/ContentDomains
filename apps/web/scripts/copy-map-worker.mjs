// MapLibre draws maps in a web worker. Its worker file is copied from the installed package
// into public/maplibre/ (not committed) so it is served from our own origin under the CSP.
// The file name carries the package version, so a library upgrade never meets a stale cache.
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const packageDir = dirname(require.resolve("maplibre-gl/package.json"));
const { version } = JSON.parse(readFileSync(join(packageDir, "package.json"), "utf8"));
const target = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "maplibre");
mkdirSync(target, { recursive: true });
for (const name of readdirSync(target)) if (name.startsWith("maplibre-gl-worker")) rmSync(join(target, name));
copyFileSync(join(packageDir, "dist", "maplibre-gl-worker.mjs"), join(target, `maplibre-gl-worker-${version}.js`));
