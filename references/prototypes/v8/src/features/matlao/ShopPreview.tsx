"use client";
import { useState } from "react";
import { nextOrderStage, type OrderAction, type OrderStage } from "./delivery";

const labels: Record<OrderStage, string> = {
  checkout: "Choose pickup or delivery",
  "awaiting-quote": "Goods paid · awaiting delivery quote",
  "quote-ready": "Delivery quote ready",
  "delivery-due": "Quote accepted · delivery payment due",
  "ready-to-dispatch": "Goods and delivery paid · ready to dispatch",
  "refund-pending": "Order cancelled · refund pending",
  refunded: "Order cancelled · refund completed",
  pickup: "Goods paid · pickup selected",
};

export default function ShopPreview() {
  const [stage, setStage] = useState<OrderStage>("checkout");
  function next(action: OrderAction) {
    setStage((current) => nextOrderStage(current, action));
  }
  return (
    <>
      <section className="mn-surface-card" aria-labelledby="shop-sample">
        <div className="mn-inline">
          <span className="mn-pill">Matlao Shop</span>
          <span className="mn-pill">Ghana · Sample order</span>
        </div>
        <h2 id="shop-sample">Satin wrap and sectioning clips</h2>
        <dl className="mn-order-summary">
          <dt>Goods</dt>
          <dd>GH₵90.00</dd>
          {["quote-ready", "delivery-due", "ready-to-dispatch"].includes(
            stage,
          ) && (
            <>
              <dt>Delivery quote</dt>
              <dd>GH₵25.00</dd>
              <dt>Total with delivery</dt>
              <dd>GH₵115.00</dd>
            </>
          )}
          {(stage === "refund-pending" || stage === "refunded") && (
            <>
              <dt>Goods refund</dt>
              <dd>GH₵90.00</dd>
            </>
          )}
        </dl>
        <h3 role="status">{labels[stage]}</h3>
        <div className="mn-inline">
          {stage === "checkout" && (
            <>
              <p>
                For delivery, pay for the goods first. If you decline the later
                delivery quote, the order is cancelled and the goods payment is
                refunded.
              </p>
              <button onClick={() => next("pay-goods")}>
                Simulate goods payment for delivery
              </button>
              <button onClick={() => next("choose-pickup")}>
                Simulate payment for pickup
              </button>
            </>
          )}
          {stage === "awaiting-quote" && (
            <button onClick={() => next("issue-quote")}>
              Simulate receiving the delivery quote
            </button>
          )}
          {stage === "quote-ready" && (
            <button onClick={() => next("accept-quote")}>
              Accept GH₵25 delivery quote
            </button>
          )}
          {(stage === "quote-ready" || stage === "delivery-due") && (
            <button onClick={() => next("decline-quote")}>
              Decline quote and cancel order
            </button>
          )}
          {stage === "delivery-due" && (
            <button onClick={() => next("pay-delivery")}>
              Simulate paying for delivery
            </button>
          )}
          {stage === "refund-pending" && (
            <button onClick={() => next("confirm-refund")}>
              Simulate refund confirmation
            </button>
          )}
          {(stage === "pickup" ||
            stage === "ready-to-dispatch" ||
            stage === "refunded") && (
            <button onClick={() => setStage("checkout")}>
              Try another sample order
            </button>
          )}
        </div>
        {["awaiting-quote", "quote-ready", "delivery-due"].includes(stage) && (
          <p>
            The order is being held until delivery is fully paid or the order is
            cancelled.
          </p>
        )}
      </section>
      <section className="mn-surface-card">
        <span className="mn-pill">External shop</span>
        <h2>FLAIROC</h2>
        <p>
          FLAIROC products are purchased on FLAIROC. They do not enter a Matlao
          cart.
        </p>
        <a
          href="https://flairoc.com/gh/"
          target="_blank"
          rel="noopener noreferrer"
        >
          Visit FLAIROC (opens in a new tab)
        </a>
      </section>
    </>
  );
}
