import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { publicDay } from "../src/features/connected/public-day.ts";

test("a day on a public page reads the same whatever the server's and the reader's time zone", () => {
  const before = process.env.TZ;
  try {
    for (const zone of ["UTC", "Africa/Accra", "America/Los_Angeles", "Pacific/Auckland"]) {
      process.env.TZ = zone;
      assert.equal(publicDay("2026-12-28T23:30:00Z"), "28 December 2026", zone);
    }
  } finally { if (before === undefined) delete process.env.TZ; else process.env.TZ = before; }
  assert.equal(publicDay(undefined), "");
});

test("reviews and posts, which the server writes first, never use the reader's own date format", async () => {
  for (const name of ["Reviews", "Post"]) {
    const source = await readFile(new URL(`../src/features/connected/${name}.tsx`, import.meta.url), "utf8");
    assert.match(source, /publicDay\(/, name);
    assert.doesNotMatch(source, /toLocale(Date|Time)?String\((undefined|\))/, name);
  }
});
