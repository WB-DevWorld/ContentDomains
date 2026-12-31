import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import { api } from "../src/features/connected/api.ts";
import { EARLY_READ_MS, earlyReadsScript, takeEarlyRead, whileWanted } from "../src/features/connected/early-reads.ts";

const realFetch = globalThis.fetch;
const scope = globalThis as unknown as { window?: unknown; location?: unknown };
afterEach(() => { globalThis.fetch = realFetch; delete scope.window; delete scope.location; });

/** Opens a page whose script asks for `paths`; every request from then on is noted. */
function open(paths: string[], { search = "", answer = () => Response.json({ from: "early" }) as Response | Promise<Response>, options = {} } = {}) {
  const asked: string[] = [];
  scope.window = { dispatchEvent: () => true }; scope.location = { search };
  globalThis.fetch = (async (path: string) => { asked.push(String(path)); return answer(); }) as typeof fetch;
  (0, eval)(earlyReadsScript(paths, options));
  return asked;
}

test("the page's own request takes the answer that is already on its way, once", async () => {
  const asked = open(["/api/posts/1/page"]);
  assert.deepEqual(asked, ["/api/posts/1/page"]);
  assert.deepEqual(await api("/api/posts/1/page"), { from: "early" });
  assert.equal(asked.length, 1, "nothing was asked twice");
  await api("/api/posts/1/page");
  assert.equal(asked.length, 2, "a reload asks afresh");
  await api("/api/posts/2/page");
  assert.equal(asked.length, 3, "another address is never answered with it");
});

test("a change to something is never answered with an early read", async () => {
  const asked = open(["/api/shop/bag"]);
  await api("/api/shop/bag", { method: "POST", csrfToken: "t", body: {} });
  assert.equal(asked.length, 2);
});

test("an early request that got lost is asked again; a refusal is an answer", async () => {
  let first = true;
  const lost = open(["/api/x"], { answer: () => { if (first) { first = false; return Promise.reject(new TypeError("lost")); } return Response.json({ ok: 1 }); } });
  assert.deepEqual(await api("/api/x"), { ok: 1 });
  assert.equal(lost.length, 2);
  const refused = open(["/api/y"], { answer: () => Response.json({ message: "Gone" }, { status: 404 }) });
  await assert.rejects(api("/api/y"), { status: 404 });
  assert.equal(refused.length, 1);
});

test("an old answer is not used, and an address with a choice in it asks for nothing early", () => {
  open(["/api/x"]);
  assert.equal(takeEarlyRead("/api/x", Date.now() + EARLY_READ_MS), null);
  assert.deepEqual(open(["/api/x"], { search: "?q=braids", options: { plainAddress: true } }), []);
  assert.equal(open(["/api/x"], { options: { plainAddress: true } }).length, 1);
});

test("nobody waits for an early answer they no longer want", async () => {
  const controller = new AbortController();
  const waiting = whileWanted(new Promise(() => {}), controller.signal);
  controller.abort();
  await assert.rejects(waiting, { name: "AbortError" });
});

test("an address cannot end the script", () => {
  assert.ok(!earlyReadsScript(["/api/</script>"]).includes("</script>"));
});
