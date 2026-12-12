import test from "node:test";
import assert from "node:assert/strict";
import {
  availableDomainNames, contentDomains, filterDomains, normalizeDomainShortlist,
} from "../src/features/domains/registry.ts";
import { domains } from "../src/features/matlao/policy.ts";

test("proposed fields cannot enter the active publishing-domain selector", () => {
  assert.deepEqual(domains, ["Hair"]);
  assert.deepEqual(availableDomainNames, domains);
  assert.equal(contentDomains.length, 20);
  assert.equal(new Set(contentDomains.map((domain) => domain.id)).size, 20);
  assert.equal(contentDomains.filter((domain) => domain.readiness === "proposed").length, 19);
  assert.deepEqual(contentDomains.map((domain) => domain.priority), Array.from({length: 20}, (_, i) => i + 1));
});

test("occasions connect several domains rather than masquerading as separate roots", () => {
  const ids = filterDomains("funeral").map((domain) => domain.id);
  for (const expected of ["tailoring", "event-styling", "occasion-design"]) assert.ok(ids.includes(expected));
  assert.equal(contentDomains.some((domain) => domain.id === "funeral"), false);
  assert.deepEqual(filterDomains("Ahenema").map((domain) => domain.id), ["accessories"]);
  assert.deepEqual(filterDomains("one-week").map((domain) => domain.id), ["occasion-design"]);
});

test("domain filters intersect query, family and personal shortlist without widening results", () => {
  assert.deepEqual(filterDomains("funeral", "Beauty & style", ["tailoring"]).map((domain) => domain.id), ["tailoring"]);
  assert.deepEqual(filterDomains("funeral", "Technology"), []);
  assert.deepEqual(filterDomains("", "All fields", []), []);
  assert.deepEqual(filterDomains("  PODCAST   STUDIO ").map((domain) => domain.id), ["technology"]);
  assert.deepEqual(filterDomains("missing-field-does-not-exist"), []);
});

test("stored shortlist accepts known IDs only and tolerates malformed browser data", () => {
  assert.deepEqual(normalizeDomainShortlist('["hair","hair",null,23,"made-up","tailoring"]'), ["hair", "tailoring"]);
  assert.deepEqual(normalizeDomainShortlist('{"hair":true}'), []);
  assert.deepEqual(normalizeDomainShortlist("corrupted"), []);
});
