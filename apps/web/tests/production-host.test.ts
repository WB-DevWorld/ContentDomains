import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { blockedOnProduction, isProductionHost } from "../src/production-host.ts";

test("the /views/ preview harness is refused on matlao.com and www.matlao.com", () => {
  for (const host of ["matlao.com", "www.matlao.com", "MATLAO.COM", "matlao.com:443", "www.matlao.com."]) {
    for (const path of ["/views", "/views/", "/views/index.html", "/views/a/b.css"]) {
      assert.equal(blockedOnProduction(path, host), true, `${host}${path}`);
    }
  }
  // A forwarded production host counts too, whatever the Host header says.
  assert.equal(blockedOnProduction("/views/", "web:3000", "matlao.com"), true);
});

test("staging, local and other paths are not affected", () => {
  for (const host of ["staging.matlao.com", "localhost:3000", "web:3000", "matlao.com.example.org", "notmatlao.com", "", null, undefined]) {
    assert.equal(blockedOnProduction("/views/", host), false, String(host));
  }
  for (const path of ["/", "/viewsx/", "/explore/", "/post/views/", "/api/views"]) {
    assert.equal(blockedOnProduction(path, "matlao.com"), false, path);
  }
  assert.equal(isProductionHost("staging.matlao.com", "www.matlao.com"), true);
});

test("the proxy is wired to /views/ and decides per request, not at build time", () => {
  const proxy = readFileSync(new URL("../src/proxy.ts", import.meta.url), "utf8");
  assert.match(proxy, /export async function proxy\(/);
  assert.match(proxy, /matcher: \["\/views", "\/views\/:path\*", "\/\(\[sS\]\[hH\]\[oO\]\[pP\]\)", "\/\(\[sS\]\[hH\]\[oO\]\[pP\]\)\/:path\*"\]/);
  assert.match(proxy, /status: 404/);
  assert.deepEqual(proxy.match(/process\.env\.\w+/g), ["process.env.INTERNAL_API_ORIGIN"], "the preview harness follows the address asked for, not a build setting");
});
