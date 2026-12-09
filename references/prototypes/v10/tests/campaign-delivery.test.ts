import test from "node:test";
import assert from "node:assert/strict";
import {
  addDelivery,
  campaignBalance,
  type DeliveryBatch,
} from "../src/features/membership/campaign-ledger.ts";
import {
  hiddenCommercialPost,
  inFeaturedScope,
} from "../src/features/membership/post-policy.ts";
import {
  day,
  empty,
  reviewCampaign,
  type Campaign,
} from "../src/features/membership/model.ts";

const start = Date.UTC(2027, 0, 10);
const c: Campaign = {
  id: "flight",
  payer: "salon",
  payerName: "Salon",
  country: "GH",
  area: "",
  post: {
    id: "post",
    title: "Twists",
    owner: "original",
    creator: "Original",
    href: "/",
    category: "Braids",
    country: "GH",
    area: "Osu",
    own: false,
  },
  budget: 1000,
  beneficiary: false,
  created: start,
  start,
  status: "Approved",
};
const batch: DeliveryBatch = {
  id: "batch",
  reviewer: "operator",
  at: start,
  impressions: 200,
  clicks: 25,
  enquiries: 0,
  reason: "Qualified photo impressions and unique click-only outcomes.",
};
const settle = (campaign: Campaign) =>
  reviewCampaign(
    { ...empty, campaigns: [campaign] },
    campaign.id,
    "Finance reviewer",
    "settle",
    "Final reconciliation.",
    start + 9 * day,
  );
test("campaign ledger records positive qualified delivery, releases reserve and settles exactly once", () => {
  const funded = addDelivery(c, batch, start);
  assert.deepEqual(campaignBalance(funded, start), {
    impressions: 200,
    clicks: 25,
    enquiries: 0,
    spent: 275,
    reserved: 525,
    available: 200,
  });
  assert.deepEqual(addDelivery(funded, batch, start), funded);
  assert.throws(() =>
    addDelivery(funded, { ...batch, impressions: 201 }, start),
  );
  assert.throws(() =>
    addDelivery(funded, { ...batch, id: "other", impressions: 51 }, start),
  );
  assert.equal(campaignBalance(funded, start + day).available, 725);
  const done = settle(funded);
  assert.equal(done.campaigns[0].refund, 725);
  assert.equal(done.campaigns[0].delivery?.length, 1);
  assert.throws(() =>
    reviewCampaign(
      done,
      c.id,
      "Finance reviewer",
      "settle",
      "Duplicate.",
      start + 9 * day,
    ),
  );
  assert.throws(() =>
    addDelivery(done.campaigns[0], { ...batch, id: "late" }, start),
  );
});
test("exact spending yields zero refund; missing the guarantee refunds even previously assessed spending", () => {
  assert.equal(
    settle(addDelivery(c, { ...batch, impressions: 250, clicks: 250 }, start))
      .campaigns[0].refund,
    0,
  );
  assert.equal(
    settle(addDelivery(c, { ...batch, impressions: 12, clicks: 3 }, start))
      .campaigns[0].refund,
    1000,
  );
});
test("enquiries are exclusive with clicks and attributed to the chosen provider", () => {
  const attributed: Campaign = {
    ...c,
    beneficiary: true,
    beneficiaryAccount: { id: "provider", name: "Kojo", listingId: "taper" },
  };
  const e = {
    ...batch,
    impressions: 150,
    clicks: 25,
    enquiries: 12,
    beneficiaryId: "provider",
  };
  assert.equal(
    campaignBalance(addDelivery(attributed, e, start), start).spent,
    285,
  );
  assert.throws(() =>
    addDelivery(attributed, { ...e, beneficiaryId: "original" }, start),
  );
  assert.throws(() => addDelivery(attributed, { ...e, clicks: 145 }, start));
  assert.throws(() => addDelivery(c, e, start));
});
test("moderation suppresses both device composite and catalogue IDs, and Featured follows the chosen scope", () => {
  assert.equal(
    hiddenCommercialPost("x", "maker", true, ["device:maker:x"]),
    true,
  );
  assert.equal(hiddenCommercialPost("x", "maker", false, ["x"]), true);
  assert.equal(
    hiddenCommercialPost("x", "other", true, ["device:maker:x"]),
    false,
  );
  const place = { country: "NG", area: "Yaba" };
  assert.equal(inFeaturedScope(place, "", "Yaba"), true);
  assert.equal(inFeaturedScope(place, "NG", ""), true);
  assert.equal(inFeaturedScope(place, "GH", "Yaba"), false);
});
