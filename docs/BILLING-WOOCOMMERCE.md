# Plans and billing through headless WooCommerce

**12 December 2026 · M-052.** How plan payments work and how to connect a WooCommerce installation. Owner decision and reasons are in the [decision log](handoff/DECISIONS_LOG.md).

> **18 December 2026 · M-119.** Plan payments can also go straight to Paystack's hosted checkout (`MATLAO_BILLING_PROVIDER=paystack`). The owner chose Paystack live from day one for the pilot. WooCommerce stays the default provider and stays available, manual MoMo included. See [BILLING-PAYSTACK.md](BILLING-PAYSTACK.md).

## How it works

| Step | Who | What happens |
| --- | --- | --- |
| Choose | Member, `/plans/` | Matlao quotes from the admin's prices (`GET /api/plans`, `POST /api/billing/quote`). Downgrades and interval changes are scheduled; nothing is charged. |
| Invoice | Matlao API | `POST /api/billing/choose` makes one invoice and one pending WooCommerce order (fee line, `_matlao_invoice`, `_matlao_account`, `_matlao_environment` meta) and returns WooCommerce's order-pay page. |
| Pay | Member, WooCommerce | Any gateway WooCommerce offers: card or MoMo through a provider plugin, or manual MoMo. |
| Manual MoMo | Staff, WooCommerce admin | The order waits **On hold**. Staff check the transfer and set the order to **Processing** or **Completed**. |
| Confirm | WooCommerce → Matlao | The `order.updated` webhook arrives at `/api/billing/woocommerce/webhook`. Matlao checks the signature, then reads the order back and checks invoice, currency and amount before starting the plan. The worker also checks waiting orders every five minutes. |
| Renew | Matlao worker | Reminders (default 7, 3, 1 days before, on the day, 2, 3, 5, 7 after) go to Notifications. After the grace days the account moves to Free; cleanup is recorded at the cleanup day but nothing is deleted yet. |

Matlao is the only scheduler. Do not install WooCommerce Subscriptions for plans: two schedulers would bill the same period twice.

## Simulated payments on staging

With `MATLAO_BILLING_MODE=simulate` the Membership page works like the v10 prototype: choosing a plan makes an invoice and a labelled **Simulate payment** button completes it on the server (audited as `simulated`, notification says no money moved). Nothing is sent to WooCommerce. The API refuses this mode when `APP_ORIGIN` is matlao.com or www.matlao.com, so production can never simulate. Switch staging to `test` once WooCommerce is connected. `ops/compose.yml` passes `MATLAO_BILLING_MODE` and the `WOOCOMMERCE_*` values to both the API and the worker with empty defaults, so nothing changes until a value is set in the server env file.

## Connect a WooCommerce installation

Staging uses `https://staging-headless.matlao.com`; production uses `https://headless.matlao.com`. Never point one environment at the other's shop.

1. **REST key.** WooCommerce → Settings → Advanced → REST API → Add key, for a dedicated shop-manager user, permission **Read/Write**. Put the values in the API and worker environment as `WOOCOMMERCE_CONSUMER_KEY` and `WOOCOMMERCE_CONSUMER_SECRET`, and the shop origin as `WOOCOMMERCE_URL`.
2. **Webhook.** WooCommerce → Settings → Advanced → Webhooks → Add: topic **Order updated**, delivery URL `https://<matlao host>/api/billing/woocommerce/webhook`, a long random secret. Put the same secret in `WOOCOMMERCE_WEBHOOK_SECRET`. The webhook's first delivery is an unsigned ping, which Matlao accepts.
3. **Access gates.** If the shop is behind Cloudflare Access, create a service token for Matlao and set `WOOCOMMERCE_ACCESS_CLIENT_ID` and `WOOCOMMERCE_ACCESS_CLIENT_SECRET`. If Matlao staging is behind Cloudflare Access, add a bypass for the exact path `/api/billing/woocommerce/webhook` only; members must also be able to open the shop's `/checkout/order-pay/` pages.
4. **Gateways.** Configure payment plugins in WooCommerce, in test mode on staging. For manual MoMo, enable an offline method (for example *Direct bank transfer* or *Cheque*) renamed "Mobile Money (manual)" with the MoMo number and reference instructions; its orders go On hold until staff confirm them. Set the shop currency to GHS.
5. **Switch on.** Set `MATLAO_BILLING_MODE=test` on staging (`live` only with the owner's approval), restart the API and worker, then turn on **Let members buy plans** in Admin > Plans.

## Acceptance on staging before real charging

- A test card payment and a manual MoMo order (On hold, then Processing) each start the plan once; a second delivery of the same webhook changes nothing.
- A wrong total, a cancelled-then-paid order and a refund appear under "Payments that need a person".
- A webhook with a wrong secret is refused (403).
- With the worker clock past the due date, reminders arrive, the 7-day grace holds, then the account moves to Free; paying late keeps the anniversary.
- Production stays `MATLAO_BILLING_MODE` unset until these pass and the owner approves.

## The official shop (M-057)

The same connection serves the shop: published simple products and variable products (M-077, below) appear on `/shop/`, each checkout makes a WooCommerce goods order with line items, and an accepted delivery quote makes a separate delivery order. The same `order.updated` webhook moves shop orders. Refund declined-delivery orders in WooCommerce; the refund arrives by webhook. Tag a product `no-pickup` to require delivery. M-087: a delivery quote is valid for `quoteValidityHours` (Admin › Shop, default 72), and Matlao puts a paid delivery goods order **On hold** in WooCommerce ("Do not ship: delivery not yet paid") until the delivery payment is read back; the WooCommerce REST user therefore also writes order notes. See [order lifecycle](commerce/ORDER-LIFECYCLE.md) and [headless WordPress security](commerce/HEADLESS-WORDPRESS-SECURITY.md).

### Variable products (M-077)

Hair sold in lengths, colours, textures, densities or cap sizes is a WooCommerce **variable product**. Matlao shows it as one product with option pickers and sells one variation at a time.

- **What Matlao reads.** For each published variable product (up to 40 per refresh), `GET /wp-json/wc/v3/products/:id/variations?per_page=100`, at most three pages (300 variations). A variation is offered only when it is published (WooCommerce's *Enabled*), purchasable, has a price above zero and names an option for every attribute used for variations. Out-of-stock variations are listed so the page can say so, but cannot be added.
- **Prices and stock.** The card and the shop's price sort use the lowest price of a variation in stock (of any variation when all are sold out), labelled "From GHS x". The product's stock is the sum over its variations; variations whose stock is managed on the parent share the parent's count once. Each variation keeps its own price, stock, SKU and image.
- **Bag and checkout.** A variation's id is `woo-<parent>-<variation>` (migration `0049_shop_variations.sql` widens the bag and commerce-event checks). The bag line shows the chosen options. Adding, changing a quantity and checkout check that exact variation; one that disappears, sells out or changes price refuses checkout with a message, as for simple products. The goods order line carries `product_id`, `variation_id` and `quantity`, and WooCommerce prices it; a different WooCommerce total is shown before payment. Pickup follows the parent's `no-pickup` tag.
- **Failures.** If the variations of one product cannot be read, only that product is left out of the catalogue until the next refresh (one minute); the rest of the shop is unaffected. A variable product is never offered from its parent's own price.
- **Staging.** In simulate mode the sample shelf includes "Sample braiding hair pack" (two lengths, two colours, one combination out of stock), labelled as a sample like the others.

**Operator steps in WooCommerce.** On the product choose *Variable product*. Under *Attributes* add each option (for example Length, Colour, Texture, Density, Cap size), list its values and tick **Used for variations** (and *Visible on the product page*). Under *Variations* create one variation per combination you sell and give each its own **regular price**, **stock** (or *Manage stock* on the parent to share one count), SKU and, if you like, image; leave unsold combinations out rather than at price 0. Set every attribute on each variation: an "Any Colour" variation is not offered on Matlao, because Matlao would have to send the chosen value with the order. Untick *Enabled* to hide a variation. Changes show on Matlao within a minute.

## Not built yet

Automatic deletion at the cleanup day (needs the itemised retention review), enforcement of allowances other than monthly video publications, storage and processing top-ups, USD prices, tax lines (VAT/NHIL) and invoices as documents.

## Account deletion (M-062)

An open deletion request stops renewal reminders and new paid plans, but keeps the paid period in case the member changes their mind. When the deletion completes, the worker ends the subscription, voids unpaid invoices and cancels their WooCommerce orders. Nothing is refunded automatically.

## Renewing and retries (13 Dec)

- Members can pay the next period of their current plan from the first reminder day (7 days before the due date by default). A renewal invoice paid during grace or after the move to Free is still applied: status changes do not change the term version.
- If the API cannot read an order back when a webhook arrives, it answers 503 and forgets that delivery, so WooCommerce's retry is processed. The worker also re-reads unpaid plan invoices and shop orders every 5 minutes.
- Simulation works only when APP_ORIGIN's host starts with `staging`, is localhost, or ends in `.test`, `.local` or `.localhost`.
- Plan and shop checkout count against the `checkout` write limit in Admin > Limits.
