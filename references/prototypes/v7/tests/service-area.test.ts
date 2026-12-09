import assert from "node:assert/strict";
import test from "node:test";
import { getAttachedServices } from "../src/data/services.ts";
import {
  approvedServiceAreas,
  coversDesiredArea,
} from "../src/features/look/service-area.ts";

test("requested area selects the alternative without changing original creator attribution", () => {
  const view = getAttachedServices("soft-knotless-braids");
  const desired = approvedServiceAreas([], false).find(
    (a) => a.label === "Spintex, Ghana",
  );
  assert.ok(desired);
  assert.equal(view.original?.maker, "Ama Mensah");
  assert.equal(
    coversDesiredArea(
      view.original!.country,
      [view.original!.serviceArea],
      desired,
    ),
    false,
  );
  assert.deepEqual(
    view.alternatives
      .filter((s) => coversDesiredArea(s.country, [s.serviceArea], desired))
      .map((s) => s.maker),
    ["Esi Owusu"],
  );
  const empty = approvedServiceAreas([], false).find(
    (a) => a.label === "Harlem, United States",
  );
  assert.ok(empty);
  assert.equal(
    view.alternatives.filter((s) =>
      coversDesiredArea(s.country, [s.serviceArea], empty),
    ).length,
    0,
  );
  assert.equal(view.original?.maker, "Ama Mensah");
});

test("member service matching compares approved country-qualified places across all operating areas", () => {
  const areas = approvedServiceAreas([], false),
    desired = areas.find((a) => a.id === "GH-osu");
  assert.ok(desired);
  assert.equal(coversDesiredArea("GH", ["Spintex", "Osu"], desired), true);
  assert.equal(coversDesiredArea("NG", ["Osu"], desired), false);
  assert.equal(
    coversDesiredArea("GH", ["Osu North candidate"], desired),
    false,
  );
  assert.equal(
    coversDesiredArea("GH", ["Osu North candidate"], undefined),
    true,
  );
  const brooklyn = areas.find((a) => a.id === "US-bed-stuy");
  assert.ok(brooklyn);
  assert.equal(coversDesiredArea("US", ["Bed Stuy"], brooklyn), true);
});
