// Ghana set-up for the commerce core (M-117). Values marked placeholder wait for the owner.
export const GHANA = {
  regionName: "Ghana",
  country: "gh",
  currency: "ghs",
  // VAT 15% + NHIL 2.5% + GETFund 2.5% (Ghana, from 1 Jan 2026; see docs/commerce/RESEARCH-2026-12.md).
  tax: { name: "VAT, NHIL and GETFund", code: "GH-VAT-LEVIES", rate: 20 },
} as const

/**
 * The ERPNext companies this Medusa starts with (owner, 14 Dec 2026 20:31 UTC).
 * Every product carries metadata.company = code; the Commerce Bridge sets it. Each company
 * has its own stock location, mapped to its ERPNext warehouse and cost centre (placeholders), so its stock and its orders
 * stay apart and go back to the right company. Any company added to ERPNext later is
 * added with src/scripts/add-company.ts; nothing here limits the list to two.
 */
export const COMPANIES = [
  { code: "cetech", erpnextCompany: "CETECH", location: { name: "CETECH store", address: "To be confirmed", city: "Accra", erpnextWarehouse: "Stores - CETECH", erpnextCostCenter: "Main - CETECH" } },
  { code: "consolidated", erpnextCompany: "Consolidated Businesses", location: { name: "Consolidated Businesses store", address: "To be confirmed", city: "Accra", erpnextWarehouse: "Stores - CB", erpnextCostCenter: "Main - CB" } },
] as const
export type CompanyCode = (typeof COMPANIES)[number]["code"]

/**
 * Sales channels. `companies` is the channel's setting: which companies' products the
 * Bridge puts in it, kept in the store's metadata.channel_companies (by channel id). The CETECH
 * Next.js shop sells CETECH only, always (metadata.fixed_channels). The Matlao shop
 * sells CETECH, Consolidated Businesses or both: change its line in channel_companies
 * (Medusa admin, or Matlao's admin later) and the Bridge adds or removes products.
 */
export const CHANNELS = [
  { name: "Matlao shop", description: "Sold on matlao.com/shop", apiKeyTitle: "Matlao API", companies: ["cetech", "consolidated"] as CompanyCode[], fixed: false },
  { name: "CETECH Next.js shop", description: "CETECH's own Next.js storefront", apiKeyTitle: "CETECH Next.js API", companies: ["cetech"] as CompanyCode[], fixed: true },
] as const

export const SHOP = {
  storeName: "CETECH commerce",
  defaultChannel: "Matlao shop",
  paystackProviderId: "pp_matlao-paystack_paystack",
  delivery: { type: "shipping", setName: "Delivery", optionName: "Delivery", code: "delivery", description: "Delivered to your address", price: 30, placeholder: true },
  pickup: { type: "pickup", setName: "Pickup", optionName: "Pick up at the store", code: "pickup", description: "Collect it yourself, free", price: 0, placeholder: false },
} as const
