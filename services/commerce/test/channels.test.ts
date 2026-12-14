import { test } from "node:test"
import assert from "node:assert/strict"
import { CHANNELS, COMPANIES } from "../src/scripts/ghana.ts"
import { channelIdsFor, withCompany } from "../src/scripts/channels.ts"

const setting = { matlao: ["cetech", "consolidated"], nextjs: ["cetech"] }

test("CETECH sells in both channels; Consolidated Businesses only on Matlao", () => {
  assert.deepEqual(channelIdsFor("cetech", setting), ["matlao", "nextjs"])
  assert.deepEqual(channelIdsFor("consolidated", setting), ["matlao"])
})

test("the CETECH Next.js shop starts fixed to CETECH", () => {
  const nextjs = CHANNELS.find((c) => c.name === "CETECH Next.js shop")
  assert.deepEqual(nextjs?.companies, ["cetech"])
  assert.equal(nextjs?.fixed, true)
})

test("a company switched off in Matlao's setting drops out", () => {
  assert.deepEqual(channelIdsFor("cetech", { matlao: ["consolidated"] }), [])
})

test("another ERPNext company can be added to Matlao, never to a fixed channel", () => {
  const next = withCompany(setting, "acme", ["matlao"], ["nextjs"])
  assert.deepEqual(next.matlao, ["cetech", "consolidated", "acme"])
  assert.deepEqual(channelIdsFor("acme", next), ["matlao"])
  assert.deepEqual(setting.matlao, ["cetech", "consolidated"], "the old setting is not changed")
  assert.deepEqual(withCompany(next, "acme", ["matlao"]).matlao, next.matlao, "adding twice changes nothing")
  assert.throws(() => withCompany(setting, "acme", ["nextjs"], ["nextjs"]), /fixed/)
})

test("every starting company has its own location, warehouse and cost centre", () => {
  assert.equal(new Set(COMPANIES.map((c) => c.location.name)).size, COMPANIES.length)
  assert.equal(new Set(COMPANIES.map((c) => c.location.erpnextWarehouse)).size, COMPANIES.length)
  assert.equal(new Set(COMPANIES.map((c) => c.location.erpnextCostCenter)).size, COMPANIES.length)
})
