// Two labelled sample products for a NON-production Medusa (M-117), one for each company,
// so Matlao's shop has something to show and sell on staging before the Commerce Bridge
// sends real ones. Safe to run again: a product whose handle exists is left alone. Usage:
//   MEDUSA_URL=http://localhost:9000 MEDUSA_ADMIN_EMAIL=... MEDUSA_ADMIN_PASSWORD=... node scripts/add-sample-products.mjs
const base = process.env.MEDUSA_URL ?? "http://localhost:9000"
if (process.env.NODE_ENV === "production" && process.env.MEDUSA_ALLOW_SAMPLES !== "true") throw new Error("Refusing to add sample products with NODE_ENV=production; set MEDUSA_ALLOW_SAMPLES=true on staging only")
if (/matlao\.com/.test(base) && !/staging/.test(base)) throw new Error("Refusing to run against production")

async function call(path, { method = "GET", body, token } = {}) {
  const headers = { "content-type": "application/json" }
  if (token) headers.authorization = `Bearer ${token}`
  const res = await fetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined })
  const text = await res.text()
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text.slice(0, 300)}`)
  return text ? JSON.parse(text) : {}
}

const { token } = await call("/auth/user/emailpass", { method: "POST", body: { email: process.env.MEDUSA_ADMIN_EMAIL, password: process.env.MEDUSA_ADMIN_PASSWORD } })
const { sales_channels: [channel] } = await call("/admin/sales-channels?name=Matlao%20shop", { token })
const { shipping_profiles: [profile] } = await call("/admin/shipping-profiles?type=default", { token })
const samples = [
  ["Sample: cordless drill 18 V", "sample-cordless-drill-18v", 450, "cetech", "CETECH", "CETECH store"],
  ["Sample: emulsion paint 4 l", "sample-emulsion-paint-4l", 120, "consolidated", "Consolidated Businesses", "Consolidated Businesses store"],
]
for (const [title, handle, price, company, companyName, place] of samples) {
  const { products: found } = await call(`/admin/products?handle=${handle}`, { token })
  if (found.length) { console.log("already there", title, found[0].id); continue }
  const { stock_locations: [location] } = await call(`/admin/stock-locations?name=${encodeURIComponent(place)}`, { token })
  const { product } = await call("/admin/products", { method: "POST", token, body: {
    title, handle, status: "published",
    options: [{ title: "Size", values: ["One"] }],
    variants: [{ title: "One", sku: handle, options: { Size: "One" }, manage_inventory: true, prices: [{ currency_code: "ghs", amount: price }] }],
    shipping_profile_id: profile.id, sales_channels: [{ id: channel.id }], metadata: { sample: true, company, company_name: companyName },
  } })
  const { variants: [v] } = await call(`/admin/products/${product.id}/variants?fields=id,inventory_items.inventory_item_id`, { token })
  await call(`/admin/inventory-items/${v.inventory_items[0].inventory_item_id}/location-levels`, { method: "POST", token, body: { location_id: location.id, stocked_quantity: 25 } })
  console.log("made", title, product.id)
}
