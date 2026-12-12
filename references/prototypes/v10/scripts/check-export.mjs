import assert from "node:assert/strict";
import { stat, readFile, readdir } from "node:fs/promises";
import { join, relative } from "node:path";

const out = "out";
const rootURL = new URL("https://matlao.invalid/");
const checked = new Set();
const htmlFiles = [];
async function collect(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) await collect(full);
    else if (entry.name === "index.html") htmlFiles.push(full);
  }
}
await collect(out);
for (const file of htmlFiles) {
  const html = await readFile(file, "utf8");
  const base = new URL(relative(out, file), rootURL);
  for (const group of html.matchAll(/\b(?:src|href)="([^"\s]+)"/g)) {
    const url = new URL(group[1].replaceAll("&amp;", "&"), base);
    if (url.origin !== rootURL.origin || checked.has(url.pathname)) continue;
    checked.add(url.pathname);
    const target = join(
      out,
      decodeURIComponent(url.pathname),
      url.pathname.endsWith("/") ? "index.html" : "",
    );
    assert.ok(
      (await stat(target).catch(() => null))?.isFile(),
      "Missing output " + url.pathname + " linked by " + relative(out, file),
    );
  }
}
const narrations = JSON.parse(
  await readFile("src/data/narrations.json", "utf8"),
);
for (const [slug, voice] of Object.entries(narrations)) {
  const page = await readFile(join(out, "look", slug, "index.html"), "utf8");
  assert.ok(
    page.includes(voice.transcript.slice(0, 28)),
    "Missing public transcript in " + slug,
  );
  assert.ok(
    (await stat(join(out, voice.audio))).size > 0,
    "Missing public audio for " + slug,
  );
}
const home = await readFile(join(out, "index.html"), "utf8");
assert.match(home, /Filter by person or account/);
assert.match(home, /Open a profile or create a post/);
assert.match(home, /Conversations/);
assert.doesNotMatch(home, /sf-stylist|sf-post-options|sf-angles/);
assert.doesNotMatch(home, /class="sf-creator-strip"/);
for (const html of [
  home,
  await readFile(join(out, "look/soft-knotless-braids/index.html"), "utf8"),
]) {
  assert.match(html, /Browse photos/);
  assert.match(html, /Next photo/);
  assert.doesNotMatch(
    html,
    /Show my stylist|Find a stylist|Choose a photo angle|>Front<|>Parting<|>Back</,
  );
  assert.match(html, /#5d2748/i);
  assert.match(html, /AI concept/);
}
const sampleAudio = Array.from(
  home.matchAll(/<audio\b[^>]*>/g),
  (match) => match[0],
);
assert.equal(sampleAudio.length, Object.keys(narrations).length);
for (const audio of sampleAudio) {
  assert.match(audio, /preload="none"/);
  assert.doesNotMatch(audio, /autoplay/i);
}
assert.doesNotMatch(
  home,
  /<img[^>]+braid-process-[23](-sm)?\.webp/,
  "Only render the current photograph",
);
for (const slug of Object.keys(narrations)) {
  const name = slug.replaceAll("-", " ");
  assert.ok(
    home.includes("Read transcript for " + name),
    "Missing transcript control for " + name,
  );
  assert.ok(
    home.includes("Play narration for " + name),
    "Missing play control for " + name,
  );
}
const manifest = JSON.parse(
  await readFile(join(out, "manifest.webmanifest"), "utf8"),
);
assert.equal(manifest.display, "standalone");
for (const icon of manifest.icons) await stat(join(out, icon.src));
await stat(join(out, "sw.js"));
console.log(
  `${htmlFiles.length} HTML entry points, ${checked.size} linked local paths and ${Object.keys(narrations).length} public recorded examples verified.`,
);
