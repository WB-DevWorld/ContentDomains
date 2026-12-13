import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL("../src/" + path, import.meta.url), "utf8");

test("Studio shows a live camera preview, with the camera app as the fallback", () => {
  const library = read("features/connected/Library.tsx");
  assert.match(library, /\{camera && <LiveCamera disabled=\{busy \|\| !enabled\} onCapture=\{choose\} fallback=\{/);
  assert.match(library, /capture="environment"/);
  const camera = read("features/connected/LiveCamera.tsx");
  assert.match(camera, /aria-label="Live camera preview"/);
  assert.match(camera, /facingMode: \{ ideal: "environment" \}/);
  assert.match(camera, /audio: false/);
  // The camera turns off when the page is hidden, on cancel and when the panel closes.
  assert.match(camera, /visibilitychange/);
  assert.match(camera, /track\.stop\(\)/);
  assert.match(camera, /MAX_VIDEO_MS = 60_000/);
});

test("the site's Permissions-Policy lets Matlao's own pages use the camera, and no one else's", () => {
  const config = readFileSync(new URL("../next.config.ts", import.meta.url), "utf8");
  assert.match(config, /"Permissions-Policy", value: "camera=\(self\), geolocation=\(self\), microphone=\(self\)"/);
});
