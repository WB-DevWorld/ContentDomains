import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/features/connected/NarrationRecorder.tsx", import.meta.url), "utf8");

test("in-app narration records a type the media service accepts and uploads it to the library", () => {
  for (const type of ["audio/webm", "audio/mp4", "audio/ogg"]) assert.ok(source.includes('"' + type), type);
  assert.match(source, /RECORDING_LIMIT_SECONDS = 300/);
  // The plan minimum is checked on the device; the server measures again.
  assert.match(source, /take\.seconds < minimum/);
  assert.match(source, /disabled=\{short \|\| !enabled\}/);
  assert.match(source, /uploadFile\(new File\(\[take\.blob\], name, \{ type \}\)/);
  // The microphone is released when recording stops or the page closes.
  assert.match(source, /track\.stop\(\)/);
});

test("Studio offers recording and camera capture", () => {
  const studio = readFileSync(new URL("../src/features/connected/Studio.tsx", import.meta.url), "utf8");
  const library = readFileSync(new URL("../src/features/connected/Library.tsx", import.meta.url), "utf8");
  assert.match(studio, /<NarrationRecorder minimum=\{minimum\} onUploaded=\{item => \{ library\.reload\(\); changeNarration\(item\.id\); \}\} \/>/);
  assert.match(studio, /<UploadPanel onUploaded=\{library\.reload\} camera incoming=\{shared\} \/>/);
  assert.match(library, /capture="environment"/);
  const config = readFileSync(new URL("../next.config.ts", import.meta.url), "utf8");
  assert.match(config, /microphone=\(self\)/);
});
