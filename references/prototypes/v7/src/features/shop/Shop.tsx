"use client";
import { useEffect, useState } from "react";
import { useActor } from "../account/useActor";
import { requireActor } from "../account/actor";
import { fineAreas } from "../matlao/policy";
import type { OrderAction, OrderStage } from "../matlao/delivery";
import {
  countryNames,
  externalIn,
  externalProducts,
  marketConfig,
  money,
  officialIn,
  permittedProducts,
  writeMarket,
} from "./catalog";
import {
  actOnOrder,
  adjustItem,
  cartLines,
  emptyShop,
  lineTotal,
  readShop,
  shopEvent,
  startOrder,
  type ShopOrder,
} from "./orders";
import { useMarket } from "./useMarket";
import "./shop.css";

const stages: Record<OrderStage, string> = {
  checkout: "Checkout",
  "awaiting-quote": "Waiting for delivery quote",
  "quote-ready": "Delivery quote ready",
  "delivery-due": "Delivery payment due",
  "ready-to-dispatch": "Ready for dispatch",
  "refund-pending": "Cancelled · refund pending",
  refunded: "Cancelled · refunded",
  pickup: "Paid · ready for pickup",
};
function OrderReceipt({
  order,
  run,
  busy,
}: {
  order: ShopOrder;
  run: (job: () => Promise<unknown>, message?: string) => Promise<void>;
  busy: boolean;
}) {
  const stage = order.stage;
  function action(value: OrderAction | "switch-pickup") {
    void run(() => actOnOrder(order.id, value));
  }
  const totalPaid = order.payments.reduce(
    (sum, p) => sum + (p.role === "refund" ? -p.amount : p.amount),
    0,
  );
  return (
    <article className="ms-receipt">
      <header>
        <small>Preview order · {order.id.slice(0, 8).toUpperCase()}</small>
        <h3>{stages[stage]}</h3>
      </header>
      <p>{order.lines.map((l) => l.quantity + " × " + l.title).join(", ")}</p>
      <small>
        {order.area} · {countryNames[order.destination]}
      </small>
      <dl>
        <div>
          <dt>Goods paid</dt>
          <dd>{money(order.goods)}</dd>
        </div>
        {order.quote !== null && (
          <div>
            <dt>
              {order.payments.some((p) => p.role === "delivery")
                ? "Delivery paid"
                : "Delivery quote"}
            </dt>
            <dd>{money(order.quote)}</dd>
          </div>
        )}
        {stage === "refund-pending" && (
          <div>
            <dt>Full refund initiated</dt>
            <dd>{money(totalPaid)}</dd>
          </div>
        )}
        {stage === "refunded" && (
          <div>
            <dt>Full refund confirmed</dt>
            <dd>
              {money(order.payments.find((p) => p.role === "refund")!.amount)}
            </dd>
          </div>
        )}
      </dl>
      {stage === "awaiting-quote" && (
        <>
          <p>
            Goods payment recorded. Simulate the shop issuing a quote to
            continue.
          </p>
          <button disabled={busy} onClick={() => action("issue-quote")}>
            Simulate delivery quote
          </button>
        </>
      )}
      {stage === "quote-ready" && (
        <>
          <p>
            The quote covers delivery to {order.area}. Accept to review the
            separate payment.
          </p>
          <button
            disabled={busy}
            className="ms-primary"
            onClick={() => action("accept-quote")}
          >
            Accept quote
          </button>
        </>
      )}
      {stage === "delivery-due" && (
        <button
          disabled={busy}
          className="ms-primary"
          onClick={() => action("pay-delivery")}
        >
          Simulate delivery payment · {money(order.quote!)}
        </button>
      )}
      {(stage === "quote-ready" || stage === "delivery-due") && (
        <button disabled={busy} onClick={() => action("decline-quote")}>
          Decline, cancel and refund goods
        </button>
      )}
      {["awaiting-quote", "quote-ready", "delivery-due"].includes(stage) && (
        <button disabled={busy} onClick={() => action("switch-pickup")}>
          Switch to Osu pickup
        </button>
      )}
      {stage === "refund-pending" && (
        <button disabled={busy} onClick={() => action("confirm-refund")}>
          Simulate refund confirmation
        </button>
      )}
      <details>
        <summary>Payment record</summary>
        {order.payments.map((p) => (
          <p key={p.id}>
            {p.role[0].toUpperCase() + p.role.slice(1)} · {money(p.amount)} ·{" "}
            {p.id.slice(0, 14)}
          </p>
        ))}
        <small>Final net payment · {money(totalPaid)}</small>
      </details>
    </article>
  );
}

export default function Shop() {
  const actor = useActor(),
    market = useMarket();
  const [s, setS] = useState(emptyShop),
    [category, setCategory] = useState("All"),
    [status, setStatus] = useState(""),
    [busy, setBusy] = useState(false);
  const [method, setMethod] = useState<"delivery" | "pickup">("delivery"),
    [destination, setDestination] = useState("GH"),
    [area, setArea] = useState(""),
    [accept, setAccept] = useState(false);
  useEffect(() => {
    function refresh() {
      setS(readShop(actor.id));
    }
    refresh();
    setAccept(false);
    setStatus("");
    window.addEventListener(shopEvent, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(shopEvent, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [actor.id]);
  useEffect(() => {
    const category = new URLSearchParams(location.search).get("category");
    if (
      category &&
      ["All", "Styling tools", "Accessories", "FLAIROC"].includes(category)
    )
      setCategory(category);
  }, []);
  const lines = cartLines(s.cart),
    total = lineTotal(lines),
    qty = lines.reduce((sum, l) => sum + l.quantity, 0);
  const hasStore = officialIn(market),
    hasExternal =
      externalIn(market) && marketConfig().externalCategories.length > 0;
  const unavailableLines = lines.some(
    (l) => !permittedProducts(market).some((p) => p.id === l.id),
  );
  async function run(job: () => Promise<unknown>, message = "") {
    if (busy) return;
    setBusy(true);
    setStatus("");
    try {
      await job();
      setStatus(message);
    } catch (e) {
      setStatus(
        e instanceof Error
          ? e.message
          : "The change could not be saved on this device.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function checkout() {
    if (!requireActor()) return;
    await run(async () => {
      await startOrder(method, destination, area, JSON.stringify(lines));
      setAccept(false);
      requestAnimationFrame(() =>
        document
          .getElementById("ms-orders")
          ?.scrollIntoView({ behavior: "instant" }),
      );
    }, "Sample payment recorded.");
  }
  return (
    <main className="ms-shop">
      <header className="ms-hero">
        <div>
          <small>MATLAO SHOP</small>
          <h1>The styling shelf</h1>
          <p>Tools and finishing touches for your next look.</p>
        </div>
        <label>
          Shopping country
          <select
            value={market}
            onChange={(e) => {
              try {
                writeMarket(e.target.value);
                setCategory("All");
                setAccept(false);
              } catch {
                setStatus("Country could not be saved.");
              }
            }}
          >
            {Object.entries(countryNames).map(([id, n]) => (
              <option key={id} value={id}>
                {n}
              </option>
            ))}
          </select>
        </label>
      </header>
      <p className="ms-preview">
        Official products, prices and orders are samples. Payments are simulated
        on this device.
      </p>
      {(hasStore || hasExternal) && (
        <nav className="ms-tabs" aria-label="Shop categories">
          {[
            "All",
            ...(hasStore ? marketConfig().officialCategories : []),
            ...(hasExternal ? ["FLAIROC"] : []),
          ].map((c) => (
            <button
              type="button"
              aria-pressed={category === c}
              key={c}
              onClick={() => setCategory(c)}
            >
              {c}
            </button>
          ))}
          {qty > 0 && hasStore && <a href="#ms-bag">Bag ({qty})</a>}
        </nav>
      )}
      {hasStore && category !== "FLAIROC" && (
        <section>
          <div className="ms-heading">
            <h2>Matlao essentials</h2>
            <small>Official shop · {countryNames[market]}</small>
          </div>
          <div className="ms-products">
            {permittedProducts(market)
              .filter((p) => category === "All" || category === p.category)
              .map((p) => (
                <article id={"item-" + p.id} key={p.id}>
                  <img
                    src={"/media/shop/" + p.image + ".webp"}
                    alt={p.title}
                    width={400}
                    height={400}
                    loading="lazy"
                  />
                  <div>
                    <small>{p.category}</small>
                    <h3>{p.title}</h3>
                    <p>{p.description}</p>
                    <div className="ms-buy">
                      <strong>{money(p.price)}</strong>
                      <button
                        disabled={busy || (s.cart[p.id] ?? 0) >= p.stock}
                        aria-label={"Add " + p.title + " to bag"}
                        onClick={() => {
                          if (requireActor())
                            void run(
                              () => adjustItem(p.id, 1),
                              "Added " + p.title + " to your bag.",
                            );
                        }}
                      >
                        Add <span aria-hidden="true">+</span>
                      </button>
                    </div>
                  </div>
                </article>
              ))}
          </div>
        </section>
      )}
      {hasExternal && (category === "All" || category === "FLAIROC") && (
        <section className="ms-external">
          <div className="ms-heading">
            <h2>From FLAIROC</h2>
            <small>External shop · Wigs</small>
          </div>
          {externalProducts
            .filter((p) =>
              marketConfig().externalCategories.includes(p.category),
            )
            .map((p) => (
              <a
                key={p.id}
                href={p.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                <span>
                  <small>FLAIROC International</small>
                  <strong>{p.title}</strong>
                </span>
                <span>
                  View on FLAIROC ↗
                  <span className="ms-sr"> (opens in a new tab)</span>
                </span>
              </a>
            ))}
        </section>
      )}
      {market && !hasStore && !hasExternal && (
        <p className="ms-preview">
          The shop hasn’t opened in {countryNames[market]}. You can still review
          previous orders below.
        </p>
      )}
      {hasStore && (
        <section id="ms-bag" className="ms-bag">
          <div className="ms-heading">
            <h2>Your bag</h2>
            <small>
              {qty} {qty === 1 ? "item" : "items"}
            </small>
          </div>
          {!lines.length ? (
            <p>Your bag is empty.</p>
          ) : (
            <>
              <ul>
                {lines.map((l) => (
                  <li key={l.id}>
                    <span>
                      <strong>{l.title}</strong>
                      <small>{money(l.unitPrice)} each</small>
                    </span>
                    <div className="ms-stepper">
                      <button
                        disabled={busy}
                        aria-label={"Remove one " + l.title}
                        onClick={() => void run(() => adjustItem(l.id, -1))}
                      >
                        −
                      </button>
                      <span>{l.quantity}</span>
                      <button
                        disabled={busy}
                        aria-label={"Add one " + l.title}
                        onClick={() => void run(() => adjustItem(l.id, 1))}
                      >
                        +
                      </button>
                    </div>
                    <strong>{money(l.quantity * l.unitPrice)}</strong>
                  </li>
                ))}
              </ul>
              {unavailableLines && (
                <p role="status">
                  An item is no longer offered in this market. Remove it from
                  the bag to continue.
                </p>
              )}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void checkout();
                }}
              >
                <label>
                  Receive your order
                  <select
                    value={method}
                    onChange={(e) => {
                      setMethod(e.target.value as typeof method);
                      setAccept(false);
                    }}
                  >
                    <option value="delivery">
                      Prepaid delivery · quote follows
                    </option>
                    <option value="pickup">Pickup · Osu sample desk</option>
                  </select>
                </label>
                {method === "delivery" && (
                  <>
                    <div className="ms-fields">
                      <label>
                        Delivery country
                        <select
                          value={destination}
                          onChange={(e) => {
                            setDestination(e.target.value);
                            setArea("");
                            setAccept(false);
                          }}
                        >
                          {Object.entries(countryNames).map(([id, n]) => (
                            <option key={id} value={id}>
                              {n}
                            </option>
                          ))}
                        </select>
                      </label>
                      {marketConfig().deliveryCountries.includes(
                        destination,
                      ) && (
                        <label>
                          Sample delivery area
                          <select
                            required
                            value={area}
                            onChange={(e) => {
                              setArea(e.target.value);
                              setAccept(false);
                            }}
                          >
                            <option value="">Choose an area</option>
                            {(fineAreas[destination] ?? []).map((a) => (
                              <option key={a}>{a}</option>
                            ))}
                          </select>
                        </label>
                      )}
                    </div>
                    {!marketConfig().deliveryCountries.includes(destination) ? (
                      <p role="status">
                        Delivery to this destination is unavailable. Choose an
                        eligible destination or pickup.
                      </p>
                    ) : (
                      <p>
                        Today covers the goods. Delivery is quoted separately.
                        Declining cancels the order and starts a full goods
                        refund. Dispatch waits for both payments.
                      </p>
                    )}
                  </>
                )}
                <label className="ms-consent">
                  <input
                    type="checkbox"
                    checked={accept}
                    onChange={(e) => setAccept(e.target.checked)}
                    required
                  />{" "}
                  {method === "delivery"
                    ? "I understand the separate delivery quote."
                    : "I’ll collect at the sample Osu pickup desk."}
                </label>
                <button
                  className="ms-primary"
                  disabled={
                    busy ||
                    unavailableLines ||
                    !accept ||
                    (method === "delivery" &&
                      (!area ||
                        !marketConfig().deliveryCountries.includes(
                          destination,
                        )))
                  }
                >
                  Simulate goods payment · {money(total)}
                </button>
              </form>
            </>
          )}
        </section>
      )}
      <div
        role="status"
        aria-live="polite"
        className={status ? "ms-toast" : ""}
      >
        {status}
      </div>
      <section id="ms-orders">
        <div className="ms-heading">
          <h2>Your orders</h2>
          <small>{actor.name}</small>
        </div>
        {s.orders.length ? (
          s.orders.map((o) => (
            <OrderReceipt key={o.id} order={o} run={run} busy={busy} />
          ))
        ) : (
          <p>No preview orders yet.</p>
        )}
      </section>
    </main>
  );
}
