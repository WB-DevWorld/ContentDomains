import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { styleCategories } from "../src/features/connected/domains.ts";

const read = (path: string) => readFileSync(new URL("../src/features/connected/" + path, import.meta.url), "utf8");

test("Studio offers v10's optional title, style, credit, transcript and photo descriptions to every member (M-105)", () => {
  const studio = read("Studio.tsx");
  for (const label of ["Post title", "Style category", "Content domain", "Name to credit", "Describe your photos and clips"]) assert.match(studio, new RegExp(label));
  assert.match(studio, /<TranscriptCheck key=\{narration\.id\}/);
  assert.match(studio, /styleCategories\.map/);
  assert.deepEqual([...styleCategories], ["Braids", "Natural", "Cuts", "Locs", "Silk press", "Colour", "Wigs", "Hair care"]);
  // Descriptions are no longer limited to curated accounts.
  assert.doesNotMatch(studio, /descriptions=\{descriptions\} setDescriptions/);
  assert.match(studio, /title: fields\.details\.title/);
});

test("posts show the title, credit, style and photo descriptions; the feed card bolds only the name", () => {
  assert.match(read("PostActions.tsx"), /return post\.title\?\.trim\(\) \|\| post\.caption\.trim\(\)/);
  const post = read("Post.tsx");
  assert.match(post, /<dt>Style<\/dt>/);
  assert.match(post, /<dt>Credit<\/dt>/);
  assert.match(read("PostMedia.tsx"), /item\.description\?\.trim\(\) \|\| label/);
  assert.match(read("connected.css"), /\.sf-caption a\.ct-caption-open \{ font-weight: inherit; \}/);
});
