import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/features/connected/NarrationRecorder.tsx", import.meta.url), "utf8");

test("in-app narration records a type the media service accepts and uploads it to the library", () => {
  for (const type of ["audio/webm", "audio/mp4", "audio/ogg"]) assert.ok(source.includes('"' + type), type);
  assert.match(source, /RECORDING_LIMIT_SECONDS = 300/);
  // The plan minimum is checked on the device; the server measures again.
  assert.ok(source.includes("const length = take ? take.seconds ?? take.recorded : null;"));
  assert.match(source, /length < minimum/);
  // A take that is only a file header is refused on the device.
  assert.match(source, /blob.size < MIN_RECORDING_BYTES \|\| recorded < 1/);
  assert.match(source, /disabled=\{short \|\| !enabled\}/);
  assert.match(source, /uploadFile\(new File\(\[take\.blob\], name, \{ type \}\)/);
  // The microphone is released when recording stops or the page closes.
  assert.match(source, /track\.stop\(\)/);
});

test("Studio offers recording and camera capture", () => {
  const studio = readFileSync(new URL("../src/features/connected/Studio.tsx", import.meta.url), "utf8");
  const library = readFileSync(new URL("../src/features/connected/Library.tsx", import.meta.url), "utf8");
  assert.match(studio, /<NarrationRecorder key=\{"voice-" \+ round\} minimum=\{minimum\} chosenId=\{narrationId\} deletedIds=\{gone\} onUploaded=\{item => arrived\(item, true\)\}/);
  assert.match(studio, /<UploadPanel key=\{"files-" \+ round\} onUploaded=\{\(item, file\) => arrived\(item, false, file\)\} camera incoming=\{shared\}/);
  assert.match(library, /capture="environment"/);
  const config = readFileSync(new URL("../next.config.ts", import.meta.url), "utf8");
  assert.match(config, /microphone=\(self\)/);
});
