export type OrderStage =
  | "checkout"
  | "awaiting-quote"
  | "quote-ready"
  | "delivery-due"
  | "ready-to-dispatch"
  | "refund-pending"
  | "refunded"
  | "pickup";
export type OrderAction =
  | "pay-goods"
  | "choose-pickup"
  | "issue-quote"
  | "accept-quote"
  | "decline-quote"
  | "pay-delivery"
  | "confirm-refund";

const transitions: Partial<
  Record<OrderStage, Partial<Record<OrderAction, OrderStage>>>
> = {
  checkout: { "pay-goods": "awaiting-quote", "choose-pickup": "pickup" },
  "awaiting-quote": { "issue-quote": "quote-ready" },
  "quote-ready": {
    "accept-quote": "delivery-due",
    "decline-quote": "refund-pending",
  },
  "delivery-due": {
    "pay-delivery": "ready-to-dispatch",
    "decline-quote": "refund-pending",
  },
  "refund-pending": { "confirm-refund": "refunded" },
};

export function nextOrderStage(
  stage: OrderStage,
  action: OrderAction,
): OrderStage {
  return transitions[stage]?.[action] ?? stage;
}
