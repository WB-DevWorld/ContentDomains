// End-to-end check of CETECH's Medusa shop (M-117) on a NON-production server:
// a test product with 10 units at the CETECH store, a basket of 3, pickup, the manual
// payment provider, then the order and the stock it reserved. Usage:
//   MEDUSA_URL=http://localhost:9000 MEDUSA_PUBLISHABLE_KEY=pk_... \
//   MEDUSA_ADMIN_EMAIL=... MEDUSA_ADMIN_PASSWORD=... node scripts/smoke-checkout.mjs
const base = process.env.MEDUSA_URL ?? "http://localhost:9000"
const pk = process.env.MEDUSA_PUBLISHABLE_KEY
if (!pk) throw new Error("MEDUSA_PUBLISHABLE_KEY is needed")
if (/matlao\.com/.test(base) && !/staging/.test(base)) throw new Error("Refusing to run against production")

async function call(path, { method = "GET", body, token, store = false } = {}) {
  const headers = { "content-type": "application/json" }
  if (token) headers.authorization = `Bearer ${token}`
  if (store) headers["x-publishable-api-key"] = pk
  const res = await fetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined })
  const text = await res.text()
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text.slice(0, 300)}`)
  return text ? JSON.parse(text) : {}
}
const check = (cond, msg) => { if (!cond) throw new Error("FAILED: " + msg); console.log("ok  " + msg) }

const { token } = await call("/auth/user/emailpass", { method: "POST", body: { email: process.env.MEDUSA_ADMIN_EMAIL, password: process.env.MEDUSA_ADMIN_PASSWORD } })
const { stock_locations: [location] } = await call("/admin/stock-locations?name=CETECH%20store", { token })
const { sales_channels: [channel] } = await call("/admin/sales-channels?name=Matlao%20shop", { token })
const { shipping_profiles: [profile] } = await call("/admin/shipping-profiles?type=default", { token })
const { regions: [region] } = await call("/store/regions", { store: true })
check(region?.currency_code === "ghs", "Ghana region in cedis")

const handle = `smoke-${Date.now()}`
const { product } = await call("/admin/products", { method: "POST", token, body: {
  title: "Smoke test drill (not for sale)", handle, status: "published",
  options: [{ title: "Size", values: ["One"] }],
  variants: [{ title: "One", sku: handle, options: { Size: "One" }, manage_inventory: true, prices: [{ currency_code: "ghs", amount: 100 }] }],
  shipping_profile_id: profile.id, sales_channels: [{ id: channel.id }], metadata: { smoke_test: true, company: "cetech" },
} })
const variant = product.variants[0]
const { variants: [withInv] } = await call(`/admin/products/${product.id}/variants?fields=id,inventory_items.inventory_item_id`, { token })
const inventoryItemId = withInv.inventory_items[0].inventory_item_id
await call(`/admin/inventory-items/${inventoryItemId}/location-levels`, { method: "POST", token, body: { location_id: location.id, stocked_quantity: 10 } })

let { cart } = await call("/store/carts", { method: "POST", store: true, body: { region_id: region.id, sales_channel_id: channel.id } })
;({ cart } = await call(`/store/carts/${cart.id}/line-items`, { method: "POST", store: true, body: { variant_id: variant.id, quantity: 3 } }))
;({ cart } = await call(`/store/carts/${cart.id}`, { method: "POST", store: true, body: { email: "smoke@example.test", shipping_address: { first_name: "Smoke", last_name: "Test", address_1: "1 Test Road", city: "Accra", country_code: "gh", phone: "0200000000" } } }))
check(Number(cart.total) === 300, `basket total GHS ${cart.total} (tax-inclusive 3 x 100)`)
const { shipping_options } = await call(`/store/shipping-options?cart_id=${cart.id}`, { store: true })
const names = shipping_options.map((o) => `${o.name} ${o.amount}`)
check(shipping_options.length >= 2, `delivery and pickup offered before payment: ${names.join(", ")}`)
const pickup = shipping_options.find((o) => o.amount === 0 && /CETECH/.test(o.name))
;({ cart } = await call(`/store/carts/${cart.id}/shipping-methods`, { method: "POST", store: true, body: { option_id: pickup.id } }))
const { payment_collection } = await call("/store/payment-collections", { method: "POST", store: true, body: { cart_id: cart.id } })
await call(`/store/payment-collections/${payment_collection.id}/payment-sessions`, { method: "POST", store: true, body: { provider_id: "pp_system_default" } })
const done = await call(`/store/carts/${cart.id}/complete`, { method: "POST", store: true })
check(done.type === "order", `cart became order ${done.order?.display_id}`)

const { inventory_item } = await call(`/admin/inventory-items/${inventoryItemId}?fields=location_levels.*`, { token })
const level = inventory_item.location_levels.find((l) => l.location_id === location.id)
check(level.stocked_quantity === 10 && level.reserved_quantity === 3 && level.available_quantity === 7, `CETECH store: stocked ${level.stocked_quantity}, reserved ${level.reserved_quantity}, available ${level.available_quantity}`)

// Cancellation releases the hold (scenario 7 of the architecture doc), then clean up.
await call(`/admin/orders/${done.order.id}/cancel`, { method: "POST", token })
const after = (await call(`/admin/inventory-items/${inventoryItemId}?fields=location_levels.*`, { token })).inventory_item.location_levels.find((l) => l.location_id === location.id)
check(after.reserved_quantity === 0 && after.available_quantity === 10, `after cancelling: reserved ${after.reserved_quantity}, available ${after.available_quantity}`)
await call(`/admin/products/${product.id}`, { method: "DELETE", token })
console.log("smoke checkout passed")
