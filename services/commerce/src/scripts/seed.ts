import type { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import {
  createApiKeysWorkflow,
  createRegionsWorkflow,
  createSalesChannelsWorkflow,
  createShippingProfilesWorkflow,
  createTaxRegionsWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
  updateStoresWorkflow,
} from "@medusajs/medusa/core-flows"
import { CHANNELS, COMPANIES, GHANA, SHOP } from "./ghana"
import { channelCompanies, ensureCompany } from "./company"

/**
 * Sets up the commerce core for Ghana (M-117): two companies, two sales channels. Safe to run again: each record is looked up
 * by name first and made only when missing. Prices of delivery are placeholders
 * (metadata.placeholder) until the owner sets them. No product is made here: products,
 * prices and stock come from ERPNext through the Commerce Bridge.
 */
export default async function seedMatlaoShop({ container }: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const link = container.resolve(ContainerRegistrationKeys.LINK)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const stores = container.resolve(Modules.STORE)
  const salesChannels = container.resolve(Modules.SALES_CHANNEL)
  const regions = container.resolve(Modules.REGION)
  const taxes = container.resolve(Modules.TAX)
  const fulfillment = container.resolve(Modules.FULFILLMENT)
  const locations = container.resolve(Modules.STOCK_LOCATION)
  const apiKeys = container.resolve(Modules.API_KEY)

  // Sales channels, each with its companies setting.
  const channelIds: Record<string, string> = {}
  for (const wanted of CHANNELS) {
    let [channel] = await salesChannels.listSalesChannels({ name: wanted.name })
    if (!channel) {
      const { result } = await createSalesChannelsWorkflow(container).run({
        input: { salesChannelsData: [{ name: wanted.name, description: wanted.description }] },
      })
      channel = result[0]
      logger.info(`Made sales channel ${wanted.name} selling: ${wanted.companies.join(", ")}`)
    }
    channelIds[wanted.name] = channel.id
  }
  const channel = { id: channelIds[SHOP.defaultChannel] }

  // Store: cedis only, tax-inclusive shelf prices, the Matlao channel as default.
  const [store] = await stores.listStores()
  await updateStoresWorkflow(container).run({
    input: {
      selector: { id: store.id },
      update: {
        name: SHOP.storeName,
        supported_currencies: [{ currency_code: GHANA.currency, is_default: true, is_tax_inclusive: true }],
        default_sales_channel_id: channel.id,
        // The companies setting of each channel (which companies' products it sells). Kept
        // when already set, so a change made by staff is never undone by a later seed.
        metadata: {
          ...(store.metadata ?? {}),
          channel_companies: (store.metadata?.channel_companies as Record<string, string[]> | undefined)
            ?? Object.fromEntries(CHANNELS.map((c) => [channelIds[c.name], [...c.companies]])),
          fixed_channels: CHANNELS.filter((c) => c.fixed).map((c) => channelIds[c.name]),
        },
      },
    },
  })

  // Region: Ghana, cedis. Paystack when configured; the manual provider only on
  // non-production servers that ask for it (staging without a Paystack test key).
  const providers: string[] = []
  if (process.env.PAYSTACK_SECRET_KEY) providers.push(SHOP.paystackProviderId)
  if (process.env.NODE_ENV !== "production" && process.env.MEDUSA_ALLOW_MANUAL_PAYMENT === "true") providers.push("pp_system_default")
  let [region] = await regions.listRegions({ name: GHANA.regionName })
  if (!region) {
    const { result } = await createRegionsWorkflow(container).run({
      input: { regions: [{ name: GHANA.regionName, currency_code: GHANA.currency, countries: [GHANA.country], payment_providers: providers, automatic_taxes: true, is_tax_inclusive: true }] },
    })
    region = result[0]
    logger.info(`Made region ${GHANA.regionName} with payment providers: ${providers.join(", ") || "none"}`)
  }

  // Tax: one Ghana rate for VAT and its levies (ERPNext stays the authority for tax).
  const [taxRegion] = await taxes.listTaxRegions({ country_code: GHANA.country })
  if (!taxRegion) {
    await createTaxRegionsWorkflow(container).run({
      input: [{ country_code: GHANA.country, provider_id: "tp_system", default_tax_rate: { name: GHANA.tax.name, code: GHANA.tax.code, rate: GHANA.tax.rate } }],
    })
    logger.info(`Made Ghana tax region at ${GHANA.tax.rate}%`)
  }

  // Shipping profile.
  let [profile] = await fulfillment.listShippingProfiles({ type: "default" })
  if (!profile) {
    const { result } = await createShippingProfilesWorkflow(container).run({ input: { data: [{ name: "Default", type: "default" }] } })
    profile = result[0]
  }

  // One stock location per company, linked to the channels whose setting lists it, with
  // delivery and pickup. More companies are added later with src/scripts/add-company.ts.
  const setting = await channelCompanies(container)
  for (const company of COMPANIES) {
    await ensureCompany(container, company, { regionId: region.id, profileId: profile.id, setting })
  }

  // One publishable key per channel, limited to that channel (server to server).
  for (const wanted of CHANNELS) {
    const keys = await apiKeys.listApiKeys({ title: wanted.apiKeyTitle, type: "publishable" })
    if (keys.length) continue
    const { result } = await createApiKeysWorkflow(container).run({ input: { api_keys: [{ title: wanted.apiKeyTitle, type: "publishable", created_by: "" }] } })
    await linkSalesChannelsToApiKeyWorkflow(container).run({ input: { id: result[0].id, add: [channelIds[wanted.name]] } })
    logger.info(`Made publishable key "${wanted.apiKeyTitle}" for ${wanted.name}: ${result[0].token}`)
  }

  logger.info("Commerce set-up is complete.")
}
