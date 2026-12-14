import { test } from "node:test"
import assert from "node:assert/strict"
import { clickOf, goodsMinor, sendReport, trackingConfig } from "../src/lib/matlao-tracking.ts"

const CLICK = "398a49ab-f0aa-497c-80b8-c77ff0efbba6"
const config = { url: "https://matlao.example.test", storeKey: "cetech", token: "mts_abc" }

test("tracking is off unless the address, store key and an mts_ token are set", () => {
  assert.equal(trackingConfig({}), null)
  assert.equal(trackingConfig({ MATLAO_TRACKING_URL: "https://m.test", MATLAO_TRACKING_STORE_KEY: "cetech", MATLAO_TRACKING_TOKEN: "abc" }), null)
  assert.equal(trackingConfig({ MATLAO_TRACKING_URL: "http://m.test", MATLAO_TRACKING_STORE_KEY: "cetech", MATLAO_TRACKING_TOKEN: "mts_x" }), null)
  assert.deepEqual(trackingConfig({ MATLAO_TRACKING_URL: "https://m.test/", MATLAO_TRACKING_STORE_KEY: "cetech", MATLAO_TRACKING_TOKEN: "mts_x" }), { url: "https://m.test", storeKey: "cetech", token: "mts_x" })
  assert.ok(trackingConfig({ MATLAO_TRACKING_URL: "http://localhost:4000", MATLAO_TRACKING_STORE_KEY: "cetech", MATLAO_TRACKING_TOKEN: "mts_x" }))
})

test("the click id comes from the order, else its cart; anything else is ignored", () => {
  assert.equal(clickOf({ matlao_click: CLICK.toUpperCase() }), CLICK)
  assert.equal(clickOf(null, { matlao_click: CLICK }), CLICK)
  assert.equal(clickOf({ matlao_click: "x" }, {}), null)
})

test("the amount is goods after discounts without delivery or tax, in pesewas", () => {
  assert.equal(goodsMinor({ item_subtotal: 1250, discount_subtotal: 0 }), 125000)
  assert.equal(goodsMinor({ item_subtotal: { numeric: 19.99 }, discount_subtotal: "1.99" }), 1800)
  assert.throws(() => goodsMinor({}))
})

test("a report is sent with the token; 5xx is tried again, 4xx is not", async () => {
  const report = { orderId: "12", clickId: CLICK, status: "paid" as const, currency: "GHS", totalMinor: 125000 }
  const calls: any[] = []
  const answers = [500, 200]
  const ok = await sendReport(config, report, async (url, init) => { calls.push({ url, init }); return { status: answers.shift()!, text: async () => "{}" } }, async () => {})
  assert.equal(ok.ok, true)
  assert.equal(calls.length, 2)
  assert.equal(calls[0].url, "https://matlao.example.test/api/shop/stores/cetech/conversions")
  assert.equal(calls[0].init.headers.authorization, "Bearer mts_abc")
  assert.deepEqual(JSON.parse(calls[0].init.body), report)
  let n = 0
  const refused = await sendReport(config, report, async () => { n++; return { status: 404, text: async () => "no click" } }, async () => {})
  assert.deepEqual([refused.ok, refused.status, n], [false, 404, 1])
})
