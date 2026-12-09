import test from "node:test";
import assert from "node:assert/strict";
import "fake-indexeddb/auto";
import {
  allBriefs,
  briefsFor,
  editorialAccounts,
} from "../src/features/community/seed.ts";
import {
  approveWork,
  imageDigest,
  listWorks,
  reviewIssue,
} from "../src/features/community/review.ts";
import { seedManifest } from "../src/features/community/manifest.ts";
import { curatedProjection } from "../src/features/community/projection-model.ts";
import { setStaffRole } from "../src/features/membership/staff-role.ts";
import { hasFineLocality } from "../src/features/matlao/policy.ts";

test("60 administrative preview grants, 40 eligible destinations and 720 distinct assigned briefs", () => {
  const counts = Object.fromEntries(
    ["Free", "Basic", "Plus", "Pro", "Max", "Ultra"].map((plan) => [
      plan,
      editorialAccounts.filter((a) => a.plan === plan).length,
    ]),
  );
  assert.deepEqual(counts, {
    Free: 20,
    Basic: 12,
    Plus: 10,
    Pro: 8,
    Max: 6,
    Ultra: 4,
  });
  assert.equal(new Set(editorialAccounts.map((a) => a.id)).size, 60);
  assert.equal(new Set(allBriefs.map((b) => b.id)).size, 720);
  assert.equal(new Set(allBriefs.map((b) => b.title)).size, 720);
  assert.ok(
    editorialAccounts.every(
      (a) => hasFineLocality(a.country, a.area) && briefsFor(a).length === 12,
    ),
  );
});
test("a reviewed image is allocated once; seed review enforces real duration minima and evidence", async () => {
  const [brief, other] = allBriefs;
  const image = new Blob(["device fixture"], { type: "image/webp" });
  const work = {
    briefId: brief.id,
    image,
    digest: await imageDigest(image),
    audio: new Blob(["audio fixture"], { type: "audio/mpeg" }),
    seconds: 60,
    title: "Braids",
    alt: "Braid parting",
    rights: "Fixture",
    transcript: "Reviewed narration",
    article: "Grounded text",
    reviewer: "Sena Addo",
    reviewedAt: Date.now(),
  };
  assert.ok(reviewIssue(brief, { ...work, seconds: 59 }, true));
  assert.ok(reviewIssue(brief, { ...work, transcript: " " }, true));
  assert.ok(reviewIssue(brief, work, false));
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: Object.assign(new EventTarget(), {
      sessionStorage: { getItem: () => "personal" },
      localStorage: { setItem: () => {} },
    }),
  });
  await assert.rejects(
    approveWork(brief, work, true),
    /editorial reviewer role/,
  );
  setStaffRole("personal", "Editorial reviewer");
  await approveWork(brief, work, true);
  await assert.rejects(
    approveWork(other, { ...work, briefId: other.id }, true),
    /already been used/,
  );
  assert.deepEqual(
    (await listWorks()).map((w) => w.briefId),
    [brief.id],
  );
  const manifest = seedManifest(await listWorks());
  const reviews = manifest.accounts
    .flatMap((a) => a.works)
    .filter((w) => w.status === "reviewed-on-device");
  assert.equal(reviews.length, 1);
  assert.equal(reviews[0].reviewer, work.reviewer);
  assert.equal(manifest.productionWorksPublished, 0);
  assert.ok(manifest.accounts.every((a) => a.accessLobbyIdentity === null));
  const ultra = allBriefs.find((b) => b.plan === "Ultra")!;
  assert.equal(
    reviewIssue(ultra, { ...work, briefId: ultra.id, seconds: 30 }, true),
    undefined,
  );
});

test("curated projection respects locality, style, domain, authorship, follows and blocks", async () => {
  const [account] = editorialAccounts;
  const id = briefsFor(account)[0].id;
  const b = new Blob(["ui test"]);
  const work = {
    briefId: id,
    image: b,
    audio: b,
    reviewedAt: 1,
    digest: "",
    seconds: 60,
    title: "The knotless look",
    alt: "Braid parting",
    rights: "",
    transcript: "",
    article: "",
    reviewer: "",
  };
  const read = (
    filters: Parameters<typeof curatedProjection>[1],
    actor = "personal",
    denied = false,
  ) =>
    curatedProjection([work], filters, [account.id], actor, () => denied)
      .length;
  assert.equal(
    read({
      mode: "following",
      style: "Braids",
      area: "Osu",
      domain: "Hair",
      query: "parting knotless",
    }),
    1,
  );
  assert.equal(read({ mode: "following" }, "guest"), 0);
  assert.equal(read({ style: "Cuts" }), 0);
  assert.equal(read({ area: "Spintex" }), 0);
  assert.equal(read({ domain: "Interiors" }), 0);
  assert.equal(read({ creator: "other" }), 0);
  assert.equal(read({}, "personal", true), 0);
});
