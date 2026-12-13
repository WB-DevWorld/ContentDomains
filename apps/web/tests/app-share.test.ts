import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { sharedParam, takeSharedFiles } from "../src/features/connected/shared-files.ts";

const read = (path: string) => readFileSync(new URL("../" + path, import.meta.url), "utf8");

// A small stand-in for the browser's Cache Storage, shared by the worker and Studio.
function fakeCaches() {
  const stores = new Map<string, Map<string, Response>>();
  const open = async (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const store = stores.get(name)!;
    const key = (request: Request | string) => new URL(typeof request === "string" ? request : request.url, "https://matlao.com").href;
    return {
      keys: async () => [...store.keys()].map(url => new Request(url)),
      match: async (request: Request | string) => store.get(key(request))?.clone(),
      put: async (request: Request | string, response: Response) => { store.set(key(request), response); },
      delete: async (request: Request | string) => store.delete(key(request)),
    };
  };
  return { stores, api: { open, keys: async () => [...stores.keys()], delete: async (name: string) => stores.delete(name) } };
}

function worker(caches: unknown) {
  const handlers: Record<string, (event: unknown) => void> = {};
  const self = { location: { origin: "https://matlao.com" }, addEventListener: (name: string, handler: (event: unknown) => void) => { handlers[name] = handler; }, skipWaiting: () => {} };
  class AbsoluteRequest extends Request { constructor(input: string, init?: RequestInit) { super(new URL(input, "https://matlao.com"), init); } }
  vm.runInNewContext(read("public/app-sw.js"), { self, caches, fetch, URL, Response, Request: AbsoluteRequest, Date, Number, String, encodeURIComponent });
  return handlers;
}

async function share(caches: ReturnType<typeof fakeCaches>, files: File[]) {
  const handlers = worker(caches.api);
  const form = new FormData();
  for (const file of files) form.append("media", file);
  form.append("text", "Look at this");
  let answer: Promise<Response> | undefined;
  handlers.fetch({ request: new Request("https://matlao.com/share/", { method: "POST", body: form }), respondWith: (value: Promise<Response>) => { answer = value; } });
  return (await answer)!;
}

test("photos shared from another app reach Studio once, then the handoff is empty", async () => {
  const store = fakeCaches();
  const response = await share(store, [new File(["photo-bytes"], "braids.jpg", { type: "image/jpeg" }), new File(["clip"], "twist.mp4", { type: "video/mp4" }), new File(["x"], "notes.pdf", { type: "application/pdf" })]);
  assert.equal(response.status, 303);
  const stamp = sharedParam(new URL(response.headers.get("location")!, "https://matlao.com").search);
  assert.ok(stamp && stamp !== "none");
  (globalThis as { caches?: unknown }).caches = store.api;
  const files = await takeSharedFiles(stamp);
  assert.deepEqual(files.map(file => [file.name, file.type]), [["braids.jpg", "image/jpeg"], ["twist.mp4", "video/mp4"]]);
  assert.equal(await files[0]!.text(), "photo-bytes");
  assert.equal((await takeSharedFiles(stamp)).length, 0, "taken files are removed");
  assert.equal(store.stores.get("matlao-share-v1")!.size, 0);
});

test("a share with no photo, clip or audio opens Studio with a note", async () => {
  const response = await share(fakeCaches(), [new File(["x"], "notes.pdf", { type: "application/pdf" })]);
  assert.match(response.headers.get("location")!, /\/studio\/\?shared=none$/);
  assert.equal(sharedParam("?shared=none"), "none");
  assert.equal(sharedParam("?shared=../../x"), null);
});

test("the manifest offers Share to Matlao for photos, clips and audio", () => {
  const manifest = JSON.parse(read("public/manifest.webmanifest"));
  assert.equal(manifest.share_target.action, "/share/");
  assert.equal(manifest.share_target.method, "POST");
  assert.equal(manifest.share_target.enctype, "multipart/form-data");
  assert.deepEqual(manifest.share_target.params.files[0].accept.slice(0, 3), ["image/*", "video/*", "audio/*"]);
  assert.match(read("src/app/share/route.ts"), /shared=none/);
});
