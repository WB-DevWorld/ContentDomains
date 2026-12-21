import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ErrorReports, MAX_PER_PAGE, reportCaughtError } from "../src/features/analytics/error-reports.ts";

// M-126: uncaught browser errors, relayed by the API to GlitchTip.
(globalThis as any).location = { pathname: "/post/abc/", origin: "https://staging.matlao.com" };

test("each message once, at most five a page, nothing from other sites or extensions", () => {
  const sent: any[] = [];
  const reports = new ErrorReports(body => sent.push(JSON.parse(body)), "https://staging.matlao.com");
  assert.equal(reports.report(new TypeError("a is undefined"), "https://staging.matlao.com/_next/static/chunks/x.js"), true);
  assert.equal(reports.report(new TypeError("a is undefined")), false, "same message");
  assert.equal(reports.report(new Error("x"), "chrome-extension://abc/inject.js"), false);
  assert.equal(reports.report(new Error("x"), "https://ads.example.com/a.js"), false);
  assert.equal(reports.report("Script error."), false);
  for (let i = 0; i < 10; i++) reports.report(new Error("e" + i));
  assert.equal(sent.length, MAX_PER_PAGE);
  assert.deepEqual(Object.keys(sent[0]).sort(), ["message", "page", "stack", "type"]);
  assert.equal(sent[0].page, "/post/abc/");
  assert.equal(sent[0].type, "TypeError");
});

test("the app shell starts the reports, without cookies", () => {
  assert.match(readFileSync(new URL("../src/features/connected/Shell.tsx", import.meta.url), "utf8"), /useEffect\(\(\) => \{ startErrorReports\(\); \}, \[\]\);/);
  assert.match(readFileSync(new URL("../src/features/analytics/error-reports.ts", import.meta.url), "utf8"), /credentials: "omit"/);
});

// EA-050: a page that fails while rendering gets a recovery screen, and the error is still reported.
test("a page's error screen reports the caught error once, with the same four fields", () => {
  const calls: { url: string; init: any }[] = [];
  const saved = { window: (globalThis as any).window, fetch: globalThis.fetch };
  (globalThis as any).window = {};
  (globalThis as any).fetch = (url: string, init: any) => { calls.push({ url, init }); return Promise.resolve(new Response(null, { status: 204 })); };
  try {
    const error = new Error("Cannot read properties of undefined");
    reportCaughtError(error);
    reportCaughtError(error);
    assert.equal(calls.length, 1, "the same error is sent once");
    assert.equal(calls[0].url, "/api/client-errors");
    assert.equal(calls[0].init.credentials, "omit");
    assert.deepEqual(Object.keys(JSON.parse(calls[0].init.body)).sort(), ["message", "page", "stack", "type"]);
  } finally {
    (globalThis as any).window = saved.window;
    (globalThis as any).fetch = saved.fetch;
  }
});

test("the page and whole-app error screens offer Try again and the feed, in Matlao's words", () => {
  for (const name of ["error.tsx", "global-error.tsx"]) {
    const source = readFileSync(new URL("../src/app/" + name, import.meta.url), "utf8");
    assert.match(source, /^"use client";/);
    assert.match(source, /reportCaughtError\(error\)/);
    assert.match(source, /Something went wrong on this page\./);
    // Next 16.3+ retry() refetches the page before clearing the boundary; reset() is the fallback.
    assert.match(source, /\{ error, reset, retry \}: \{ error: unknown; reset: \(\) => void; retry\?: \(\) => void \}/);
    assert.match(source, /className="ct-button" type="button" onClick=\{\(\) => \(retry \?\? reset\)\(\)\}>Try again</);
    assert.match(source, /className="ct-button ct-button-soft" href="\/"/);
  }
  const global = readFileSync(new URL("../src/app/global-error.tsx", import.meta.url), "utf8");
  assert.match(global, /<html lang="en-GH">/);
  assert.match(global, /<body className="ct-app">/);
});
