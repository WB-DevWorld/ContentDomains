"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { NumberBox } from "./number-box";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { useAdminSummary } from "./AdminNav";
import { hasDuty } from "./admin-sections";
import { AccountRequired, useSession } from "./session";
import { Loading, Problem } from "./Shell";
import { NotForYou } from "./AdminShop";
import { TASKS, dueWords, eventWords, orderName, orderPath, orderSteps, ordersPath, orderWork, pressFailed, standing, when, type AdminOrder, type OrderEvent } from "./shop-work";
import { stationName } from "./shop-delivery";
import { viewerScope } from "./social-scope";
import { dayWords } from "./shop-requests";

// Admin > Shop > one order (M-185): where it stands, what to do now, what pressing does, who has it after
// that, the next order that waits, and the way back to the list as it was left.
type View = { order: AdminOrder; history: OrderEvent[]; next: AdminOrder | null; medusa: { order: string | null; momo: string } | null };
const STATE = { done: "done", now: "next", later: "to come" };

export default function AdminShopOrder() {
  return <AccountRequired><Order /></AccountRequired>;
}

function Order() {
  const { session } = useSession();
  const allowed = hasDuty(session, "shop.orders");
  const query = useSearchParams();
  const id = query.get("id") ?? "";
  const from = { show: query.get("show"), find: query.get("find") };
  const result = useResource<View>(allowed && id ? "/api/admin/shop/orders/" + encodeURIComponent(id) + (from.show && from.show in TASKS ? "?show=" + from.show : "") : null, viewerScope(session));
  const { reload: recount } = useAdminSummary();
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [receipt, setReceipt] = useState("");
  // What was pressed on: the button waits until the order has been read again.
  const [pressed, setPressed] = useState<View | null>(null);
  const status = useRef<HTMLParagraphElement>(null);
  // The next order opens on this same page: nothing said about the last one may stay.
  useEffect(() => { setIssue(""); setReceipt(""); setAmount(""); }, [id]);
  useEffect(() => { if (receipt) status.current?.focus(); }, [receipt]);

  const back = <Link className="as-back" href={ordersPath(from, id)}>← Return to {from.find ? `“${from.find}”` : from.show === "all" ? "all orders" : from.show && from.show in TASKS ? `“${TASKS[from.show as keyof typeof TASKS]}”` : "orders to do"}</Link>;
  if (session && !allowed) return <NotForYou />;
  if (!id || result.error) return <div className="ct-page">{back}<Problem message={id ? result.error : "This link names no order."} retry={id ? result.reload : undefined} /></div>;
  const view = result.data;
  if (!session || !view) return <div className="ct-page">{back}<Loading text="Opening the order…" /></div>;
  const { order, next } = view;
  const waiting = busy || (pressed === view && result.loading);
  const work = orderWork(order);
  const outside = work.open && view.medusa?.[work.open];

  async function press(act: NonNullable<ReturnType<typeof orderWork>["act"]>) {
    if (!session || !view || waiting) return;
    setBusy(true); setIssue(""); setReceipt("");
    try {
      await api(`/api/admin/shop/orders/${encodeURIComponent(order.id)}/steps`, { method: "POST", csrfToken: session.csrfToken, body: { action: act.action, ...(act.amount ? { amount: Number(amount) } : {}) } });
      setReceipt(act.done); setPressed(view); recount();
    } catch (error) { setIssue(errorText(error) + " " + pressFailed((error as { status?: number }).status)); }
    finally { setBusy(false); result.reload(); }
  }

  return <div className="ct-page as-order">
    {back}
    <header className="ct-heading"><div><span className="ct-eyebrow">Shop order</span><h1>{orderName(order)}</h1><p>{order.displayName} · {standing(order)}{order.simulated ? " · practice order" : ""}</p></div></header>
    <ol className="as-steps" aria-label="How far this order is">{orderSteps(order).map(step => <li key={step.label} data-state={step.state} aria-current={step.state === "now" ? "step" : undefined}>{step.label}<small>{STATE[step.state]}</small></li>)}</ol>

    {receipt && <p ref={status} tabIndex={-1} className="mb-notice" role="status">{receipt}</p>}
    {issue && <p className="ct-error-text" role="alert">{issue}</p>}
    <section className="as-now" aria-labelledby="as-now"><h2 id="as-now">{work.title}</h2>
      {work.how.map(line => <p key={line}>{line}</p>)}
      {outside && <a className="ct-button" href={outside} target="_blank" rel="noreferrer">{work.open === "momo" ? "Open MoMo payments in Medusa" : "Open the order in Medusa"} ↗</a>}
      {work.act && <form onSubmit={event => { event.preventDefault(); void press(work.act!); }}>
        {work.act.amount && <label className="ct-field">Delivery price in GHS<NumberBox min={0} decimals={2} required value={amount} onText={setAmount} /></label>}
        <button className={"ct-button" + (outside ? " ct-button-soft" : "")} type="submit" disabled={waiting} aria-describedby="as-effect">{busy ? "Saving…" : work.act.label}</button>
        <small id="as-effect">{work.act.effect}</small>
      </form>}
      {order.stage === "pickup" && order.task && <details><summary>{order.displayName} has it already?</summary><p>If it was handed over at once, finish the order here.</p><button className="ct-button ct-button-soft" type="button" disabled={waiting} onClick={() => void press({ action: "collected", label: "", effect: "", done: "Handed over. The order is finished." })}>It was handed over</button></details>}
    </section>
    {!order.task && (next ? <p className="as-next"><Link className={"ct-button" + (work.act ? " ct-button-soft" : "")} href={orderPath(next.id, { show: from.show === next.task ? from.show : null })}>Next: {TASKS[next.task!].toLowerCase().replace("momo", "MoMo")}, {orderName(next)}</Link></p>
      : <p className="ct-admin-quiet">No other order waits for the shop.</p>)}

    <div className="as-facts">
      <section aria-labelledby="as-goods"><h2 id="as-goods">Goods</h2><ul>{order.lines.map((line, index) => <li key={index}>{line.quantity} × {line.title}</li>)}</ul>
        <p>Goods {order.currency} {order.goods.toFixed(2)}{order.quote !== null && <>, delivery {order.currency} {order.quote.toFixed(2)}</>}. {order.goodsPaidAt ? `Paid ${when(order.goodsPaidAt)}${order.payment === "momo" ? " with MoMo" : ""}.` : "Not confirmed as paid."}{order.refunded > 0 && ` ${order.currency} ${order.refunded.toFixed(2)} refunded so far.`}</p></section>
      <section aria-labelledby="as-where"><h2 id="as-where">{order.method === "pickup" ? "Pickup" : order.deliveryOption?.name ?? "Delivery"}</h2>
        <p>{order.deliveryOption?.code === "delivery-station" && order.address ? `${stationName(order.address)}, for ${order.area}` : [order.address, order.area].filter(Boolean).join(", ") || "The address was removed."}</p>
        {order.due && <p><strong>{dueWords(order)}.</strong></p>}
        {order.collectBy && <p>Kept until {dayWords(order.collectBy)}.</p>}
        {(order.phone || order.whatsapp) && <p>{order.phone && <a href={"tel:" + order.phone}>Call {order.phone}</a>}{order.phone && order.whatsapp && " · "}{order.whatsapp && <a href={"https://wa.me/" + order.whatsapp} target="_blank" rel="noreferrer">WhatsApp +{order.whatsapp}</a>}</p>}</section>
      <section aria-labelledby="as-past"><h2 id="as-past">What happened</h2><ul>{view.history.map((event, index) => <li key={index}>{when(event.at)}: {eventWords(event, order.displayName)}</li>)}<li>{when(order.createdAt)}: Ordered, {order.displayName}</li></ul>
        {order.note && order.task !== "person" && order.stage !== "cancelled" && <p>{order.note}</p>}</section>
    </div>
    {view.medusa?.order && work.open !== "order" && <p className="as-elsewhere"><a href={view.medusa.order} target="_blank" rel="noreferrer">Open the order in Medusa ↗</a> for a return, a part refund or a correction.</p>}
    {!view.medusa && order.wooOrderId && <p className="as-elsewhere">In WooCommerce this is order {order.wooOrderId}.</p>}
  </div>;
}
