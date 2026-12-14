import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { clickOf, goodsMinor, sendReport, trackingConfig } from "../lib/matlao-tracking"

// M-117 addendum: tells Matlao about orders from buyers it sent here (see ../lib/matlao-tracking.ts).
// Off unless MATLAO_TRACKING_URL, MATLAO_TRACKING_STORE_KEY and MATLAO_TRACKING_TOKEN are set.
// A placed order is reported paid; a cancelled order, or a payment refunded in full, refunded.
export default async function matlaoTracking({ event: { name, data }, container }: SubscriberArgs<{ id: string }>) {
  const config = trackingConfig()
  if (!config) return
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)

  let orderId = data.id
  if (name === "payment.refunded") {
    const { data: [payment] } = await query.graph({ entity: "payment", fields: ["id", "amount", "refunds.amount", "payment_collection.order.id"], filters: { id: data.id } })
    const refunded = (payment?.refunds ?? []).reduce((sum: number, r: any) => sum + Number(r?.amount?.numeric ?? r?.amount ?? 0), 0)
    const paid = Number((payment as any)?.amount?.numeric ?? payment?.amount ?? 0)
    orderId = (payment as any)?.payment_collection?.order?.id
    if (!orderId || refunded < paid) return
  }
  const { data: [order] } = await query.graph({
    entity: "order",
    fields: ["id", "display_id", "currency_code", "metadata", "cart.metadata", "item_subtotal", "discount_subtotal"],
    filters: { id: orderId },
  })
  const clickId = order ? clickOf(order.metadata, (order as any).cart?.metadata) : null
  if (!order || !clickId) return
  const status = name === "order.placed" ? "paid" : "refunded"
  const result = await sendReport(config, {
    orderId: String(order.display_id ?? order.id), clickId, status,
    currency: String(order.currency_code).toUpperCase(), totalMinor: goodsMinor(order as any),
  })
  if (!result.ok) logger.warn(`Matlao did not take the ${status} report for order ${order.id} (HTTP ${result.status}): ${result.body}`)
}

export const config: SubscriberConfig = { event: ["order.placed", "order.canceled", "payment.refunded"] }
