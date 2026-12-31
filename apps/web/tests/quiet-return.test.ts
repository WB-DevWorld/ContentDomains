import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { quietReturnPath } from "../src/features/connected/mode.ts";

test("M-051: a quiet return keeps the page and refuses open redirects", () => {
  assert.equal(quietReturnPath("/saved/?view=boards#top"), "/api/auth/login?quiet=1&returnTo=%2Fsaved%2F%3Fview%3Dboards%23top");
  assert.equal(quietReturnPath("/account/?tab=plan&two_step=on"), "/api/auth/login?quiet=1&returnTo=%2Faccount%2F%3Ftab%3Dplan%26two_step%3Don");
  assert.equal(quietReturnPath("/api/auth/logout"), "/api/auth/login?quiet=1&returnTo=%2F");
  assert.equal(quietReturnPath("//evil.example/"), "/api/auth/login?quiet=1&returnTo=%2F");
});

test("M-051: only the first check of a newly opened page may leave for a quiet return", () => {
  const source = readFileSync(new URL("../src/features/connected/session.tsx", import.meta.url), "utf8");
  assert.match(source, /const first = firstLoad\.current;\s*firstLoad\.current = false;/);
  assert.match(source, /first && error instanceof ApiError && error\.code === "session_resumable"/);
  assert.match(source, /location\.replace\(quietReturnPath\(routeReturnTo\(location\.pathname, location\.search, location\.hash, true\)\)/);
});
