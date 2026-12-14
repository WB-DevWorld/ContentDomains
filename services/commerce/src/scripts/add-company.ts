import type { ExecArgs } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { updateStoresWorkflow } from "@medusajs/medusa/core-flows"
import { GHANA } from "./ghana"
import { channelCompanies, ensureCompany } from "./company"
import { withCompany } from "./channels"

/**
 * Adds another ERPNext company (owner, 14 Dec 2026: the Matlao channel may sell products of
 * other companies added to ERPNext). Usage:
 *   COMPANY_CODE=acme COMPANY_NAME="Acme Ltd" COMPANY_WAREHOUSE="Stores - ACME" COMPANY_COST_CENTER="Main - ACME" \
 *   SELL_ON="Matlao shop" pnpm exec medusa exec ./src/scripts/add-company.ts
 * SELL_ON lists the channels (by name, comma-separated) that start selling it; leave it
 * empty to add the company switched off everywhere. A fixed channel (CETECH Next.js shop) refuses.
 */
export default async function addCompany({ container }: ExecArgs) {
  const code = process.env.COMPANY_CODE?.trim()
  const name = process.env.COMPANY_NAME?.trim()
  const warehouse = process.env.COMPANY_WAREHOUSE?.trim()
  const costCenter = process.env.COMPANY_COST_CENTER?.trim()
  if (!code || !/^[a-z0-9-]+$/.test(code) || !name || !warehouse || !costCenter) throw new Error("Give COMPANY_CODE (lower case), COMPANY_NAME, COMPANY_WAREHOUSE and COMPANY_COST_CENTER")

  const stores = container.resolve(Modules.STORE)
  const [store] = await stores.listStores()
  const wanted = (process.env.SELL_ON ?? "").split(",").map((n) => n.trim()).filter(Boolean)
  const channels = wanted.length ? await container.resolve(Modules.SALES_CHANNEL).listSalesChannels({ name: wanted }) : []
  if (channels.length !== wanted.length) throw new Error(`Unknown sales channel in SELL_ON: ${wanted.join(", ")}`)
  const setting = withCompany(await channelCompanies(container), code, channels.map((c) => c.id), (store.metadata?.fixed_channels as string[] | undefined) ?? [])
  await updateStoresWorkflow(container).run({ input: { selector: { id: store.id }, update: { metadata: { ...(store.metadata ?? {}), channel_companies: setting } } } })

  const [region] = await container.resolve(Modules.REGION).listRegions({ name: GHANA.regionName })
  const [profile] = await container.resolve(Modules.FULFILLMENT).listShippingProfiles({ type: "default" })
  if (!region || !profile) throw new Error("Run the seed first")
  await ensureCompany(container, { code, erpnextCompany: name, location: { name: `${name} store`, address: "To be confirmed", city: "Accra", erpnextWarehouse: warehouse, erpnextCostCenter: costCenter } }, { regionId: region.id, profileId: profile.id, setting })
}
