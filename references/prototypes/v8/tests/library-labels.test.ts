import assert from "node:assert/strict";
import test from "node:test";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import {
  addLibraryItem,
  listLibrary,
  updateLibraryLabels,
} from "../src/features/studio/library-store.ts";
import { manageLibraryFile } from "../src/features/studio/library-management.ts";
import {
  matchesLibraryFile,
  libraryFolders,
} from "../src/features/studio/library-labels.ts";

test("private folders and tags support old files, multiple search terms and actor isolation", async () => {
  Object.assign(globalThis, { indexedDB: new IDBFactory(), IDBKeyRange });
  const item = await addLibraryItem(
    new Blob(["photo"]),
    "Silk twists.webp",
    "image",
  );
  assert.ok(matchesLibraryFile(item, "silk"));
  await manageLibraryFile(item, "archive");
  await updateLibraryLabels(
    item,
    "  Références  Ghana ",
    ["#Accra", " accrá ", "studio"],
    "personal",
  );
  const [updated] = await listLibrary();
  assert.equal(updated.archived, true);
  assert.deepEqual(updated.tags, ["Accra", "studio"]);
  assert.deepEqual(libraryFolders([updated]), ["Références Ghana"]);
  assert.ok(
    matchesLibraryFile(updated, "silk references #accra", "references ghana"),
  );
  assert.equal(matchesLibraryFile(updated, "#acc"), false);
  await assert.rejects(
    updateLibraryLabels(item, "Other", [], "personal"),
    /changed/,
  );
  await assert.rejects(
    updateLibraryLabels(updated, "Mine", [], "org"),
    /unavailable/,
  );
  await updateLibraryLabels(updated, "", [], "personal");
  assert.deepEqual(libraryFolders(await listLibrary()), []);
});
