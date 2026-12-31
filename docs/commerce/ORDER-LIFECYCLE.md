# Official shop order lifecycle

**13 December 2026 · M-057, M-077, M-087.** How an official Matlao shop order moves from bag to dispatch or pickup, which system decides each step, and what staff do. Verified against `apps/api/src/shop/shop.service.ts` and `apps/api/src/billing/woocommerce.ts` at this branch, with the tests in `apps/api/test/shop.test.ts`. Related: [billing and WooCommerce setup](../BILLING-WOOCOMMERCE.md), [revenue reporting](REVENUE-REPORTING.md), [headless WordPress security](HEADLESS-WORDPRESS-SECURITY.md), [commerce audit](COMMERCE-AUDIT.md).

## Who decides what

| Fact | Authority | Matlao's record |
| --- | --- | --- |
| Price, stock, product, variation | WooCommerce | Read each minute; rechecked at bag change and checkout. WooCommerce prices the goods order itself. |
| Goods paid, delivery paid, refunded | WooCommerce order, read back by Matlao | `goods_paid_at`, `delivery_paid_at`, stage `refunded`. A browser return proves nothing. |
| Stage and dispatch eligibility | Matlao (`shop_orders.stage`) | Staff can only mark **dispatched** from `ready-to-dispatch` and **collected** from `pickup`. |
| Delivery quote and its validity | Matlao (staff enter it) | `delivery_quote`, `quote_expires_at`. |
| Stock decrease and restock | WooCommerce | Matlao reserves nothing. See [Stock](#stock). |

## Connected Medusa store (M-117, M-143)

The rest of this page describes the original WooCommerce shop. An order from the connected Medusa store is priced with delivery and paid once, so it has no quote stages.

| Event | How Matlao learns it | What happens |
| --- | --- | --- |
| Checkout for delivery | Member | Needs an area from Admin > Shop > Delivery areas (`deliveryAreas`; empty means pickup only), a Ghana phone number and an address. They go to Medusa's shipping address (`city`, `phone`, `address_1`). Prices stay in Medusa. |
| Delivery choice (M-151) | Medusa's delivery options for that bag | The member picks same day, next day, bus station or pickup, at Medusa's price. The flat option is used only when Medusa offers no named one. A bus station order takes any town plus the Accra station, not a listed area. |
| Send MoMo yourself (M-151) | Medusa's MoMo status | Order `awaiting-payment`; Medusa holds the goods for a limited time that can be extended once. The member sends the money, then the transaction ID and screenshot. |
| MoMo proof sent | Medusa accepts it | Still `awaiting-payment`, shown as being checked. Admin shows **MoMo payment to check**; staff check it in Medusa. It cannot be dispatched, and the 24-hour rule does not close it. |
| MoMo confirmed / rejected or out of time | Medusa captures the full amount / Medusa's status | As Paid below / `cancelled` with Medusa's reason. The goods go back in the bag when the time ran out or the member cancelled before sending proof (M-224); a payment was claimed on any other rejected order. Medusa's order is read first: captured money is never closed as unpaid, and money taken within 14 days of the order goes to review. |
| Paid | Medusa completes the cart after Paystack verifies | `ready-to-dispatch` or `pickup` ("being prepared"). One notice and one email name the order (M-224). |
| Medusa refuses before the payment starts: a price changed, a product has no price any more, or the delivery is gone (M-187 addendum) | Refuses to start the payment, with a `code` | `cancelled`; the items go back in the bag and the member reads why. Nothing was charged |
| Sold out while the member pays (M-187) | Medusa refuses to complete the cart, before it asks Paystack | Stays `awaiting-payment`, but the member reads not to pay, without a Pay button, and gets one notice. Staff see **Look for a payment in Paystack** at once. Medusa must say it twice, two seconds apart, because it also holds goods for a moment while it checks someone else's payment. Matlao keeps asking: back in stock and paid, it goes to `needs-review`, because staff may have refunded it. After 24 hours it closes as below. |
| Card declined, or Medusa refuses for a reason that is not the goods | Medusa's answer | Stays `awaiting-payment` with the Pay button. |
| The member cancels before paying (M-224) | Matlao asks Medusa first | Plainly unpaid: `cancelled`, and the items go back in the bag once. Paid meanwhile: the order goes on. No clear answer, or a payment in doubt: nothing changes and the member is told. A MoMo order can be cancelled only before proof is sent, and only when Medusa says so (`momo.can_cancel`). |
| Not paid in 24 hours | Worker | `cancelled`, the items go back in the bag and the member is told (M-224). When a payment is in doubt the items stay out; when Medusa gives no clear answer the order waits a second day. The order is asked about again for 14 days, hourly at first, then less often. |
| Paid after that | Worker | `needs-review`, and the member is told not to pay again. Staff press **Paid, continue order**, or refund it in Medusa. Matlao never continues it by itself, because the member may have ordered again. |
| Packed (pickup) | Staff press **Ready to collect**, or Medusa `fulfilled` | `ready_at` is set and the member is told to come. The stage stays `pickup`. |
| Shipped / delivered / collected | Staff, or Medusa `shipped` / `delivered` | `dispatched`, then `delivered_at`; a pickup becomes `collected`. A part-packed or part-shipped order changes nothing. |
| Part refund | Medusa `refunded_amount` | The stage stays; the amount shows as "Refunded so far". |
| Cancelled in Medusa, money not yet back | Medusa `canceled` | `refund-pending`; it can no longer be dispatched. |
| Full refund | Medusa `refunded` | `refunded`. |

**Rolling back to a release before M-151:** switch manual MoMo off in Medusa first, and settle its open orders there. The older release cannot mark them paid, because the database refuses it, but it can promise a refund for one cancelled in Medusa before any money came, and 20 or more open ones would hold up its Paystack checks.

Refunds are made in Medusa, never in Matlao. Open orders are read every 10 minutes and finished ones twice a day for 60 days. Matlao's commission is returned in proportion to the goods refunded: a refund up to the goods total counts as goods, because Medusa does not say which part was delivery. A commission already paid goes back to the store owner's wallet; one still owed is reduced.

**Not covered:** An order in review that has had any refund cannot be continued; refund the rest in Medusa. A payment for goods that sold out meanwhile is not refunded by itself: staff look in Paystack and refund it there. Matlao does not write back to Medusa, so staff who press Mark dispatched here must also ship the order there. If Medusa refuses to place a late order (for example out of stock), it stops before asking Paystack, and refunds by itself only when Paystack's webhook had already recorded the payment. Matlao therefore lists the order in Admin > Shop with Medusa's reason, and staff check Paystack.

## States

```mermaid
stateDiagram-v2
    [*] --> awaiting_payment: checkout (goods order in WooCommerce)
    awaiting_payment --> cancelled: WooCommerce order cancelled or failed
    awaiting_payment --> pickup: goods paid, method pickup
    awaiting_payment --> awaiting_quote: goods paid, method delivery
    awaiting_payment --> needs_review: paid amount or currency differs
    awaiting_quote --> quote_ready: staff issue quote (valid N hours)
    quote_ready --> delivery_due: member accepts (delivery order made)
    delivery_due --> ready_to_dispatch: delivery paid (read back)
    quote_ready --> quote_expired: validity passed
    delivery_due --> quote_expired: validity passed, delivery order unpaid
    quote_expired --> awaiting_quote: member asks again
    quote_expired --> quote_ready: staff re-quote
    awaiting_quote --> pickup: member switches to pickup
    quote_ready --> pickup: member switches to pickup
    delivery_due --> pickup: member switches to pickup
    quote_expired --> pickup: member switches to pickup
    quote_ready --> refund_pending: member declines
    delivery_due --> refund_pending: member declines
    quote_expired --> refund_pending: member cancels
    refund_pending --> refunded: WooCommerce order refunded
    ready_to_dispatch --> dispatched: staff
    pickup --> collected: staff
    awaiting_quote --> needs_review: paid goods order cancelled in WooCommerce
    ready_to_dispatch --> needs_review: paid goods order cancelled in WooCommerce
    pickup --> needs_review: paid goods order cancelled in WooCommerce
    quote_expired --> needs_review: delivery paid after expiry
    refund_pending --> needs_review: delivery paid after cancel
```

Stage names in the code use hyphens (`awaiting-quote`); the diagram uses underscores because Mermaid needs them. `pickup`, `awaiting-quote`, `quote-ready`, `delivery-due`, `quote-expired` and `ready-to-dispatch` move to `refunded` when WooCommerce shows the goods order fully refunded. If a delivery was paid by itself and is not refunded yet, the order goes to `needs-review` instead; cancelling the delivery order there is not a refund. `needs-review` does so only when a delivery that was paid by itself is refunded as well, whichever refund comes first (M-185).

## Rules and where they are enforced

| Rule (brief §15) | Enforcement | Test |
| --- | --- | --- |
| Goods paid → quote → separate delivery payment → dispatch | `act()` stage checks; `reconcileWooOrder()` sets `awaiting-quote` only on a goods order read back as Processing or Completed at the stored total and currency; `ready-to-dispatch` only on a delivery order read back as paid at the quoted amount; `dispatch` only from `ready-to-dispatch`. | `shop.test.ts` "with WooCommerce …", "delivery follows v10 …" |
| Pickup | Goods paid with method `pickup` → `pickup`; `collected` only from `pickup`. Switching to pickup refuses items tagged `no-pickup` in WooCommerce (M-087). | "expired simulated quotes …" |
| Decline → cancel and full refund | `decline-quote` → `refund-pending` with `refund_amount` = goods (+ delivery if paid); an unpaid delivery order is cancelled in WooCommerce. Staff refund in WooCommerce; the `refunded` read-back closes it. | "declining keeps the goods on hold …" |
| Late payment never resurrects a cancelled order | A goods payment after the order left `awaiting-payment`, or a delivery payment after it left `delivery-due`, goes to `needs-review` with a note to refund. For WooCommerce no action leaves `needs-review` in Matlao; it closes once the goods and the delivery payment are both refunded there. | "a delivery paid after the member switched …", quote expiry test |
| Failed or delayed refund never re-enables dispatch | `refund-pending` has no route to `ready-to-dispatch`. A refund that fails or is partial leaves the WooCommerce status unchanged, so the order stays `refund-pending`. | "declining keeps …" |
| Duplicate and out-of-order webhooks | Every webhook and poll reads the order back (state, not event order, decides). Stage updates are conditional (`WHERE stage = ANY(from)`); `goods_paid_at` and `delivery_paid_at` stop a second payment effect. | "declining …" (repeated deliveries) |
| Simultaneous accept and decline | The order row is locked (`FOR UPDATE`) for each step. If a decline lands while the delivery order is being created, that new WooCommerce order is cancelled at once (M-087). | Code review; not separately tested |
| Quote validity (M-087) | `quoteValidityHours` in Admin › Shop (1–720, default 72). `accept-quote` refuses after expiry. The worker (every 5 minutes) moves `quote-ready`, and `delivery-due` whose delivery order is still unpaid, to `quote-expired`, cancels the unpaid WooCommerce delivery order and notifies the member. A delivery order already paid is honoured; one On hold (manual MoMo being checked) is left for staff. | "a delivery quote is valid …", "a delivery paid before the worker notices …" |
| Paid goods order cancelled in WooCommerce | → `needs-review` (M-087). Before this, such an order could still be quoted and dispatched. | "a paid goods order cancelled …" |
| WooCommerce dispatch hold (M-087) | See next section. | "a paid delivery order is held …", "a hold that could not be written …" |

## The WooCommerce side of the dispatch gate

A goods order paid in WooCommerce becomes **Processing**, which WooCommerce staff read as "ship it". Matlao cannot stop someone shipping from WooCommerce admin, so it makes the state obvious there:

1. **At checkout,** a delivery goods order carries meta `_matlao_dispatch_hold = yes` and a private order note: "Matlao delivery order: do not ship until Matlao marks the separate delivery payment as paid …".
2. **When goods payment is read back,** Matlao sets the order **On hold** with the note "Do not ship: delivery not yet paid (Matlao)". Pickup orders stay Processing with "Ready for pickup at <desk> (Matlao)".
3. **When delivery payment is read back,** Matlao sets it back to **Processing**, `_matlao_dispatch_hold = no`, note "Ready to dispatch: delivery paid (Matlao, delivery order N)".
4. **Declined, cancelled or under review** orders are put or kept **On hold** with "Do not ship: the member cancelled this order (Matlao). Refund GHS x in WooCommerce" or "Do not ship: Matlao staff must check this order first".

Matlao only changes a status that is Processing or On hold; Completed, Refunded or Cancelled orders get a note and keep their status. Writes are best effort: if WooCommerce does not answer, the stage still changes in Matlao and the worker retries the note and status every 5 minutes (`woo_synced_stage`, migration `0054_shop_quote_expiry.sql`). Moving between stages with the same hold writes nothing again. On hold does not unpay the order: Matlao keeps `goods_paid_at`, and WooCommerce does not reduce stock twice.

**Limits.** This is a signal, not a lock. A staff member with WooCommerce order rights can still change the status and ship. WooCommerce may email the customer on each status change (see the operator steps).

## Stock

WooCommerce owns stock. It reduces stock when an order is paid or put On hold, and restores it when an order becomes Cancelled or Pending (and Failed from WooCommerce 11.0; see [WooCommerce developer blog, 17 July 2026](https://developer.woocommerce.com/2026/07/17/failed-order-stock-update/)). A refund restocks only if staff tick **Restock refunded items** in the refund dialog. Matlao checks stock when an item is added and at checkout but does not reserve it; two members can pay for the last item, and the second goods order then needs a staff decision (refund or backorder). Matlao does not re-check stock after payment.

## Operator procedure

**Daily, Admin › Shop › Orders** (M-185). Open an order: its page says what to do now and what the button does. The buttons are **Send the price**, **It has left the shop**, **It is ready to collect** and **It was handed over**; below they carry their earlier names.

1. **Needs a delivery quote / Quote expired:** enter the amount in GHS and send. The member has `quoteValidityHours` to accept and pay.
2. **Ready to dispatch:** confirm WooCommerce shows Processing and the note "Ready to dispatch", hand the parcel to the courier, then **Mark dispatched**.
3. **Ready for pickup:** hand over to the member named on the order, then **Mark collected**.
4. **Refund in WooCommerce:** open the WooCommerce goods order (On hold, note "Do not ship: the member cancelled"), refund the full amount through the gateway, tick **Restock refunded items** if the goods are back on the shelf. Matlao closes the order when WooCommerce shows Refunded. If the gateway refund fails, the order stays here; retry or refund by hand (manual MoMo) and then mark it refunded in WooCommerce.
5. **Needs a person:** read the note. Typical cases: money arrived after cancellation (refund it), wrong amount (refund or ask the member), goods order cancelled after payment (check money and stock). Resolve in WooCommerce. No Matlao button closes this stage for a WooCommerce order; it closes by itself once all its money has gone back. If only the delivery payment is refunded and the member keeps the goods, it stays in the list.

**In WooCommerce admin, always:** never ship an order that is On hold or carries `_matlao_dispatch_hold = yes`. Only ship after Matlao shows **Ready to dispatch**.

**One-time WooCommerce settings (staging first):**

- WooCommerce › Settings › Emails: consider turning off customer emails for "Order on-hold" and "Processing order", because Matlao notifies members and these status changes are internal. Keep "Refunded order".
- WooCommerce › Settings › Products › Inventory: **Hold stock (minutes)** applies to unpaid orders; Matlao's orders are created as Pending through the REST API. Whether WooCommerce's hold-stock cleanup cancels them after that time is **not verified**; check on staging.

## Not built

- A Matlao button to resolve `needs-review` (staff resolve in WooCommerce).
- Automatic refunds through the gateway (staff refund in WooCommerce).
- Courier integration: delivery is staff-operated. No courier API is integrated.
- Partial refunds and returns after delivery (Act 772 s.49 cancellation within 14 days of receipt; see [research](RESEARCH-2026-12.md)).
- Tax lines (VAT, NHIL, GETFund) on goods or delivery orders.
