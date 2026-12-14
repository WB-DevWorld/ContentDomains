import { test } from "node:test"
import assert from "node:assert/strict"
import { chargeMatches, safeCallback, toSubunit } from "../src/modules/matlao-paystack/checks.ts"

test("amounts become whole pesewas without float drift", () => {
  assert.equal(toSubunit(19.99), 1999)
  assert.equal(toSubunit("250"), 25000)
  assert.equal(toSubunit({ numeric: 0.1 + 0.2 }), 30)
  assert.throws(() => toSubunit(0))
  assert.throws(() => toSubunit("abc"))
})

test("a paid transaction counts only for the exact amount and currency asked", () => {
  const expected = { matlaoAmount: 25000, matlaoCurrency: "GHS" }
  assert.deepEqual(chargeMatches(expected, { amount: 25000, currency: "GHS" }), { ok: true })
  assert.equal(chargeMatches(expected, { amount: 24999, currency: "GHS" }).ok, false)
  assert.equal(chargeMatches(expected, { amount: 25000, currency: "NGN" }).ok, false)
  assert.equal(chargeMatches({}, { amount: 25000, currency: "GHS" }).ok, false)
})

test("the return address must be https, or http on localhost", () => {
  assert.equal(safeCallback("https://staging.matlao.com/shop/return/"), "https://staging.matlao.com/shop/return/")
  assert.equal(safeCallback("http://localhost:3000/x"), "http://localhost:3000/x")
  assert.equal(safeCallback("http://evil.example/x"), undefined)
  assert.equal(safeCallback("javascript:alert(1)"), undefined)
  assert.equal(safeCallback(undefined), undefined)
})
