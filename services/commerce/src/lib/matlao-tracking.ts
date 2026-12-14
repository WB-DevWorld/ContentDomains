// M-117 addendum: when a Medusa store is connected to Matlao in redirect mode and pays
// commission on tracked sales, it tells Matlao about orders from buyers Matlao sent to it.
// Matlao's "Buy on" link carries ?matlao_click=<id>; the storefront keeps it and puts it in
// the cart's metadata as matlao_click, and Medusa copies it to the order. This file holds the
// parts that need no Medusa: reading the click id, the amount, and sending the report.

export type TrackingConfig = { url: string; storeKey: string; token: string }
export type Report = { orderId: string; clickId: string; status: "paid" | "refunded"; currency: string; totalMinor: number }
type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{ status: number; text(): Promise<string> }>

const CLICK = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

export function trackingConfig(env: Record<string, string | undefined> = process.env): TrackingConfig | null {
  const url = env.MATLAO_TRACKING_URL?.trim().replace(/\/+$/, "")
  const storeKey = env.MATLAO_TRACKING_STORE_KEY?.trim()
  const token = env.MATLAO_TRACKING_TOKEN?.trim()
  if (!url || !storeKey || !token || !/^[a-z0-9]{1,16}$/.test(storeKey) || !token.startsWith("mts_")) return null
  if (!url.startsWith("https://") && !/^http:\/\/(localhost|127\.0\.0\.1|host\.docker\.internal)(:\d+)?$/.test(url)) return null
  return { url, storeKey, token }
}

/** The click id from the order's metadata, or from the cart it was made from. */
export function clickOf(...metadata: unknown[]): string | null {
  for (const m of metadata) {
    const value = m && typeof m === "object" ? (m as Record<string, unknown>).matlao_click : null
    if (typeof value === "string" && CLICK.test(value.trim().toLowerCase())) return value.trim().toLowerCase()
  }
  return null
}

const major = (value: unknown): number => {
  if (typeof value === "number") return value
  if (typeof value === "string") return Number(value)
  if (value && typeof value === "object" && "numeric" in value) return Number((value as { numeric: unknown }).numeric)
  return Number.NaN
}

/** Goods after discounts, without delivery or tax, in minor units. Medusa keeps major units. */
export function goodsMinor(order: { item_subtotal?: unknown; discount_subtotal?: unknown }): number {
  const goods = major(order.item_subtotal) - (Number.isFinite(major(order.discount_subtotal)) ? major(order.discount_subtotal) : 0)
  if (!Number.isFinite(goods)) throw new Error("The order has no item subtotal.")
  return Math.max(0, Math.round(goods * 100))
}

/**
 * Sends one report. 200 is done (Matlao answers 200 for a repeat too). Other 4xx will not
 * improve by trying again and are returned; network errors and 5xx are tried up to 3 times.
 */
export async function sendReport(config: TrackingConfig, report: Report, fetcher: Fetch = fetch as unknown as Fetch, wait = (ms: number) => new Promise((r) => setTimeout(r, ms))): Promise<{ ok: boolean; status: number; body: string }> {
  let last = { ok: false, status: 0, body: "" }
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetcher(`${config.url}/api/shop/stores/${encodeURIComponent(config.storeKey)}/conversions`, {
        method: "POST",
        headers: { authorization: `Bearer ${config.token}`, "content-type": "application/json" },
        body: JSON.stringify(report),
        signal: AbortSignal.timeout(10_000),
      })
      last = { ok: response.status === 200, status: response.status, body: (await response.text()).slice(0, 500) }
      if (response.status === 200 || (response.status >= 400 && response.status < 500 && response.status !== 429)) return last
    } catch (error) {
      last = { ok: false, status: 0, body: error instanceof Error ? error.message : String(error) }
    }
    if (attempt < 3) await wait(1000 * 2 ** attempt)
  }
  return last
}
