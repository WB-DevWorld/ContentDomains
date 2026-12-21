import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ErrorReports, MAX_PER_PAGE } from "../src/features/analytics/error-reports.ts";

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
