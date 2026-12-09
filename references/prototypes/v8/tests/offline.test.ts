import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

const buildScript = fileURLToPath(
  new URL("../scripts/build-offline.mjs", import.meta.url),
);

test("export keeps private routes out, rejects login shells, and reopens a known public page offline", async () => {
  const fixture = await mkdtemp(path.join(tmpdir(), "mane-worker-test-"));
  try {
    const files = {
      "/index.html": "Lookbook",
      "/offline.html": "This page needs a connection.",
      "/look/example/index.html": "Known public look",
      "/maker/example/index.html": "Known public maker",
      "/account/index.html": "Private account",
    };
    for (const [name, contents] of Object.entries(files)) {
      const destination = path.join(fixture, "out", name);
      await mkdir(path.dirname(destination), { recursive: true });
      await writeFile(destination, contents);
    }
    execFileSync(process.execPath, [buildScript], { cwd: fixture });
    const worker = await readFile(path.join(fixture, "out/sw.js"), "utf8");
    assert.ok(!worker.includes('"/account/"'));

    type WorkerEvent = {
      request: { method: string; url: string; mode: string; headers: Headers };
      respondWith(result: Promise<Response>): void;
    };
    let fetchEvent: ((event: WorkerEvent) => void) | undefined;
    let online = true;
    const stored = new Map<string, Response>();
    const cache = {
      match: (key: string) => stored.get(key)?.clone(),
      put: (key: string, value: Response) => stored.set(key, value.clone()),
      delete: (key: string) => stored.delete(key),
    };
    const origin = "https://example.test";
    runInNewContext(worker, {
      crypto,
      URL,
      Response,
      Uint8Array,
      caches: { open: async () => cache },
      self: {
        location: { origin },
        addEventListener: (type: string, handler: typeof fetchEvent) => {
          if (type === "fetch") fetchEvent = handler;
        },
      },
      fetch: async ({ url }: { url: string }) => {
        if (!online) throw new Error("offline");
        return new Response(
          url.endsWith("/look/example/")
            ? "Known public look"
            : "Sign in to continue",
        );
      },
    });

    function navigate(pathname: string, method = "GET") {
      assert.ok(fetchEvent);
      let reply: Promise<Response> | undefined;
      fetchEvent({
        request: {
          url: origin + pathname,
          method,
          mode: "navigate",
          headers: new Headers(),
        },
        respondWith: (result) => {
          reply = result;
        },
      });
      return reply;
    }
    assert.equal(navigate("/account/"), undefined);
    assert.equal(navigate("/look/example/", "POST"), undefined);
    assert.equal(
      await (await navigate("/look/example/"))?.text(),
      "Known public look",
    );
    assert.equal(
      await (await navigate("/maker/example/"))?.text(),
      "Sign in to continue",
    );
    assert.equal(stored.has("/maker/example/"), false);
    online = false;
    assert.equal(
      await (await navigate("/look/example/"))?.text(),
      "Known public look",
    );
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});
