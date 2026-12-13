# Revenue reporting

Admin › Revenue (`/admin/revenue/`, `GET /api/admin/revenue?from=YYYY-MM-DD&to=YYYY-MM-DD`, admin role) reports only money Matlao has verified (M-074). Code: `apps/api/src/commerce/revenue.ts`.

## Period

`from` and `to` are UTC days, both included. The default is the last 30 days; at most 366 days.

## Money

| Line | Definition |
| --- | --- |
| Plans | `billing_invoices` with status `paid` (read back from WooCommerce as paid, M-052), counted on `paid_at`, at the invoice amount and currency. |
| Shop goods | `shop_orders.goods_total` where `goods_paid_at` is set (the WooCommerce goods order was read back as paid at the right amount and currency), counted on `goods_paid_at`. |
| Delivery | `shop_orders.delivery_quote` where `delivery_paid_at` is set, counted on `delivery_paid_at`. |
| Refunds | Shop orders in stage `refunded` that had been paid: `refund_amount`, or goods plus any paid delivery when no amount was recorded, counted on the day the order was last updated (the refund). |
| Net | Plans + goods + delivery − refunds, per currency. |

- **Currencies are never added together.** Every total and every day is per currency.
- **Simulated rows** (staging, `MATLAO_BILLING_MODE=simulate`, M-056) are listed under "Not counted as revenue" and never counted.
- **Staff and curated accounts are excluded.** A staff account is the personal account of an identity with any staff role; curated means `accounts.managed`. Their money is listed separately so nothing is hidden.
- **Held for a person:** plan invoices in `needs_review` that received money (paid late, wrong amount, or refunded after the plan started). Not counted; they are settled in Admin › Plans and WooCommerce.
- **Plan refunds** are made in WooCommerce and are not recorded by Matlao as amounts. A plan invoice refunded after the plan started moves to "held for a person" and leaves the paid total.
- **Test payments.** When the server runs `MATLAO_BILLING_MODE=test`, the page says that amounts are WooCommerce test payments, not real money.
- **Costs not recorded.** Matlao records no cost of goods, fees or delivery cost, so no margin or profit is shown.

## Commerce events

`commerce_events` (migration `0047_commerce_events.sql`) is append-only: `kind`, `surface`, `product_ref`, `account_id` (signed in) or `visitor_hash` (guest), `created_at`.

| Kind | Recorded by |
| --- | --- |
| `flairoc_outbound` | `GET /api/out/flairoc/:id` ([FLAIROC.md](FLAIROC.md)). |
| `product_impression`, `product_view` | The web, through public `POST /api/commerce/events` `{kind, surface, product}` or, for impressions, a batch `{events:[…]}` of up to 20 (M-079). Views come from product pages; impressions from official product cards on `/shop/`, the feed group, Explore shop results and post suggestions once a card is at least half visible for one second in a foreground tab, once per product and surface per page view. FLAIROC is never reported by the browser (`flairoc:` refs are refused); it is counted by the redirect. |
| `bag_add` | The shop, when a product is put in the bag or its quantity changes. |
| `checkout_start` | The shop, when a checkout is attempted. |

- Surfaces: `shop`, `feed`, `explore`, `post`. Products: `woo-<n>`, `sample-<name>` or `flairoc:<id>`.
- The same visitor, kind and product within 30 minutes counts once. A visitor is the signed-in account, or a hash of the address and browser with a daily salt kept only in the API's memory, so guest hashes cannot be linked across days or back to an address. With more than one API process each has its own salt, so a guest may count once per process.
- Browser-reported events have a budget of 300 requests an hour per address (with the sign-in budget's address rule); a batch uses one; over it they are dropped quietly. The redirect always works; over budget it is not counted.
- Account deletion (M-063) clears `account_id` on the account's events; nothing else can change or remove a row.

## Funnel and FLAIROC

- **Funnel:** product impressions, product views, bag adds, checkout starts, and paid orders (real shop orders with `goods_paid_at` in the period; simulated ones shown beside it). These are event counts, not people, and exclude staff and curated accounts.
- **FLAIROC:** outbound clicks by product and surface. Clicks, not sales; FLAIROC sales and any commission are not reported to Matlao.
- **Campaigns:** paid, refunded, net and refunds still owed per currency, simulated and staff rows apart (M-058), and members' campaign money by UTC day: budgets on the day paid, refunds on the day WooCommerce shows them refunded (M-079).
- **CSV:** "Download CSV" saves the report the page shows (every table, one section each, amounts with two decimals and their currency) for accounting. It is built in the browser; nothing is fetched again (M-079).

## See also

[Commerce audit](COMMERCE-AUDIT.md) · [order lifecycle](ORDER-LIFECYCLE.md) · [research](RESEARCH-2026-12.md) · [headless WordPress security](HEADLESS-WORDPRESS-SECURITY.md) · [peer reuse](PEER-REUSE.md) · [experiments](EXPERIMENTS.md)
