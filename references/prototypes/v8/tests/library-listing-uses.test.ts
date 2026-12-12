import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { setSession } from "../src/features/account/actor.ts";
import {
  saveListing,
  readProfileListing,
  type ProfileListing,
} from "../src/features/listings/storage.ts";
import {
  addLibraryItem,
  readLibraryBlob,
} from "../src/features/studio/library-store.ts";
import {
  inspectUses,
  manageLibraryFile,
} from "../src/features/studio/library-management.ts";
class MemoryStorage {
  #map = new Map<string, string>();
  get length() {
    return this.#map.size;
  }
  key(i: number) {
    return [...this.#map.keys()][i] ?? null;
  }
  getItem(k: string) {
    return this.#map.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.#map.set(k, v);
  }
  removeItem(k: string) {
    this.#map.delete(k);
  }
}
beforeEach(() => {
  Object.defineProperty(globalThis, "navigator", {
    value: {},
    configurable: true,
  });
  const localStorage = new MemoryStorage();
  Object.defineProperty(globalThis, "localStorage", {
    value: localStorage,
    configurable: true,
  });
  Object.defineProperty(globalThis, "window", {
    value: Object.assign(new EventTarget(), {
      localStorage,
      sessionStorage: new MemoryStorage(),
    }),
    configurable: true,
  });
  Object.defineProperty(globalThis, "indexedDB", {
    value: new IDBFactory(),
    configurable: true,
  });
  Object.defineProperty(globalThis, "IDBKeyRange", {
    value: IDBKeyRange,
    configurable: true,
  });
  setSession("salon");
});
const service: ProfileListing = {
  id: "s1",
  ownerId: "salon",
  name: "Knotless refresh",
  kind: "service",
  country: "GH",
  areas: ["Spintex"],
  category: "Braids",
  description: "Example service",
  example: "own",
  image: "/media/braids-sm.webp",
  active: true,
  createdAt: 0,
};

const photo = () =>
  addLibraryItem(
    new Blob(["photo"], { type: "image/webp" }),
    "braids.webp",
    "image",
  );
test("active and archived offering media must be unlinked before file deletion", async () => {
  const file = await photo();
  const video = await addLibraryItem(
    new Blob(["clip"], { type: "video/webm" }),
    "look.webm",
    "video",
  );
  await saveListing({ ...service, imageId: file.id, videoId: video.id });
  for (const item of [file, video]) {
    const uses = await inspectUses(item);
    assert.equal(uses[0]?.listingId, service.id);
    await assert.rejects(
      manageLibraryFile(item, "delete", uses),
      /offering uses/,
    );
    assert.ok((await readLibraryBlob(item)).size);
  }
  const original = readProfileListing(service.id)!;
  await saveListing({ ...original, active: false });
  assert.match((await inspectUses(file))[0].label, /archived/);
  await assert.rejects(saveListing({ ...original, active: true }), /changed/);
  await saveListing({
    ...readProfileListing(service.id)!,
    image: "",
    imageId: undefined,
    videoId: undefined,
  });
  assert.equal(readProfileListing(service.id)!.image, "");
  for (const item of [file, video]) {
    assert.deepEqual(await inspectUses(item), []);
    await manageLibraryFile(item, "delete", []);
    await assert.rejects(readLibraryBlob(item), /unavailable/);
  }
});
test("a linked offering write and a concurrent file deletion cannot both succeed", async () => {
  for (let i = 0; i < 8; i++) {
    const file = await photo();
    const row = { ...service, id: "race-" + i, imageId: file.id };
    const save = () => saveListing(row);
    const remove = () => manageLibraryFile(file, "delete", []);
    const results = await Promise.allSettled(
      i % 2 ? [save(), remove()] : [remove(), save()],
    );
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    if (readProfileListing(row.id))
      assert.ok((await readLibraryBlob(file)).size);
    else await assert.rejects(readLibraryBlob(file), /unavailable/);
  }
});
test("an older copied listing photo with no known source remains visible to the owner for explicit review", async () => {
  const file = await photo();
  localStorage.setItem(
    "matlao:member-offer:v1:" + service.id,
    JSON.stringify({ ...service, image: "data:image/webp;base64,old" }),
  );
  const snapshot = await inspectUses(file);
  assert.equal(snapshot[0].needsReview, true);
  assert.equal(snapshot[0].listingId, service.id);
  await assert.rejects(
    manageLibraryFile(file, "delete", snapshot),
    /Review the earlier/,
  );
  await saveListing({ ...readProfileListing(service.id)!, imageId: file.id });
  await assert.rejects(
    manageLibraryFile(file, "delete", snapshot, true),
    /usage changed/,
  );
  const confirmed = await inspectUses(file);
  await assert.rejects(
    manageLibraryFile(file, "delete", confirmed, true),
    /offering uses/,
  );
});
