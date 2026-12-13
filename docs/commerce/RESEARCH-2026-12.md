# Commerce research, December 2026

**13 December 2026.** Focused external research for Matlao's shop, payments and promotion. Every source was accessed on 13 December 2026 unless noted. This is research for engineering and the owner, **not legal advice**: tax and consumer-law points need review by a Ghanaian adviser before real goods payments. Related: [commerce audit](COMMERCE-AUDIT.md), [order lifecycle](ORDER-LIFECYCLE.md), [headless WordPress security](HEADLESS-WORDPRESS-SECURITY.md).

## Findings that change an owner decision

1. **Ghana's VAT changed on 1 January 2026.** VAT is 15%, NHIL 2.5% and GETFund 2.5% (20% in total, not compounded), and the COVID-19 levy is abolished. The VAT flat-rate scheme (3%) is gone. The goods registration threshold rose to GHS 750,000; **suppliers of services have no threshold**. The 2027 budget (12 November 2026) left NHIL and GETFund at 2.5% each. Earlier project documents that say "VAT/NHIL" or assume about 21.9% are out of date. *Effect:* owner decision 9 (owner-decisions.md) needs the 2026 rates. Whether Matlao's plans, Promote and delivery fees are taxable services that require VAT registration now, regardless of turnover, is a question for a tax adviser.
2. **The post-payment delivery quote conflicts with Act 772's disclosure duty.** Section 47(1)(h) of the Electronic Transactions Act, 2008 (Act 772) requires the supplier to make available "the full price … including transport costs, taxes and any other fees" and 47(1)(k) the dispatch or delivery time. If the supplier fails to comply, s.47(3) lets the consumer cancel within 14 days of receipt. s.48(1) requires the order to be executed within 14 days unless agreed otherwise. *Effect:* before real goods payments, either show a delivery price (or a binding band) before goods payment, or have counsel approve the current "quote after payment, free cancellation with full refund" model and its wording. The quote validity built here (M-087, default 72 hours) keeps a quoted order inside the 14-day window, provided staff quote promptly.
3. **WooCommerce pay-for-order links need email verification after 10 minutes.** Matlao creates guest orders (no WooCommerce customer) and sends members to `/checkout/order-pay/`. WooCommerce asks a guest to confirm the order's email address when the link is opened more than 10 minutes after the order was created. *Effect:* a member who pays a goods order late, or a delivery order (created when they accept a quote), will see an email check on the WooCommerce page. Test on staging; the copy on Matlao should warn members, or the operator can change the grace period with the documented filter (`woocommerce_order_email_verification_grace_period`).
4. **Paystack's WooCommerce plugin fits Matlao's flow, with one check left.** It supports GHS, Ghana mobile money, refunds from the WooCommerce order screen, block checkout and WooCommerce 11.3. Its documentation does not mention the order-pay page explicitly. WooCommerce runs the chosen gateway's normal payment on order-pay, so it is expected to work, but this is **unverified** until a staging test pays a Matlao-created order.
5. **Mobile money cannot renew automatically.** Paystack: "Mobile money authorizations are not reusable. Each payment must start as a new charge." Matlao's choice to schedule plans itself and ask members to pay each period (M-052) is the right fit. Card renewals would need Paystack subscriptions or WooCommerce Subscriptions, which M-052 rules out for plans.

## Payments

### Paystack in Ghana

- **Channels.** Cards and mobile money: MTN MoMo, Telecel Cash and AirtelTigo Money. A MoMo charge sends a prompt to the customer's phone; they approve with their PIN within 180 seconds. Fulfil only on the `charge.success` webhook or a verify call, never on the first API response. ([Paystack mobile money](https://paystack.com/docs/v2/gh/payments/channels/mobile-money))
- **Fees.** The Ghana pricing page ([paystack.com/gh/pricing](https://paystack.com/gh/pricing)) served the Nigeria table to our fetcher, so the Ghana fee is **not recorded here**. Read it in the merchant dashboard before setting margins. Matlao records no gateway fees today, so Admin › Revenue cannot show margin (REVENUE-REPORTING.md).
- **E-levy.** Paystack documents how Ghana's Electronic Transfer Levy applies to transfers ([Paystack support](https://support2.paystack.com/hc/en-us/articles/4933648017308)); check its current status with the adviser.
- **Webhooks.** Paystack signs webhooks; the owner's 9 December headless access review (project folder, not in this repository) noted a newer timestamped `Paystack-Signature` scheme next to the legacy `x-paystack-signature`. The plugin shows its webhook URL on its settings page; record the exact path when installing, because the headless gate must let it through (HEADLESS-WORDPRESS-SECURITY.md).

### Paystack WooCommerce plugin

[woo-paystack](https://wordpress.org/plugins/woo-paystack) 5.9.0, 20,000+ installs, "WooCommerce 11.3 compatibility", GHS since 5.1.0, mobile money (Ghana), refunds from the order screen since 5.6.0, block checkout since 5.8.0, popup or redirect payment (inline embed deprecated), WooCommerce Subscriptions for recurring cards. ([readme 5.7](https://cdn.jsdelivr.net/wp/woo-paystack/tags/5.7/readme.txt), [WooCommerce docs](https://woocommerce.com/document/paystack/))

*Implication:* use **Redirect** mode (a popup inside the order-pay page works too, but redirect is simpler to secure). Refunding in WooCommerce sends the money back through Paystack and sets the order Refunded, which Matlao reads back. Do not install WooCommerce Subscriptions (M-052).

### Flutterwave alternative

Flutterwave collects GHS with Ghana mobile money through a redirect where the customer authorises the payment ([Flutterwave Ghana](https://developer.flutterwave.com/v3.0/docs/ghana)); it has a WooCommerce plugin ([woo-rave](https://wordpress.org/plugins/woo-rave)). Refund and recurring details were not documented on the page read. *Implication:* a fallback gateway, configured only in WooCommerce. Matlao needs no code change to switch, because it reads payment state from the WooCommerce order.

## WooCommerce APIs for headless

- **Store API** is public and unauthenticated, for customer carts and checkout. Cart writes use a nonce or `Cart-Token`; REST API keys do not authenticate it, and since 11.3.1 a request that sends one "is not run as the key's user". Order reads are limited to the current shopper. ([Store API](https://developer.woocommerce.com/docs/apis/store-api/))
- **REST API v3** (consumer key and secret) is for server-side management: products, orders, notes, refunds.
- **Order-pay**: orders in Draft or Pending payment can be paid at the customer payment page. Guests must verify the email after 10 minutes; a registered customer must log in. ([Paying for orders](https://woocommerce.com/document/managing-orders/paying-for-orders/))

*Implication:* Matlao's current design (server-side REST, Matlao's own bag, WooCommerce prices the order, payment on order-pay) keeps every credential on the server and needs no Store API. Move to the Store API only if Matlao later wants WooCommerce coupons, shipping rates or tax calculation shown before payment; it would then need one `Cart-Token` per member, held by the API, never shared.

## Ghana law relevant to the shop

### Electronic Transactions Act, 2008 (Act 772)

Read from the [Act PDF](https://csa.gov.gh/resources/Electronic%20Transactions%20Act.pdf) (OCR text; verify wording against the official copy). Sections 46–54 apply to electronic transactions.

| Section | Duty | What Matlao has | Gap |
| --- | --- | --- | --- |
| 47(1)(a)–(f) | Supplier identity, address, contacts, registration | Draft terms (docs/legal, M-069) await the owner's details | Owner details |
| 47(1)(h) | Full price including transport costs and taxes | Goods price before payment; delivery quoted after | See finding 2 |
| 47(1)(k) | Dispatch or delivery time | Not stated | State a dispatch time on the product page and quote |
| 47(1)(m) | Return, exchange and refund policy | Decline = full refund; no returns policy | Write one |
| 47(1)(o) | Payment security and privacy policy | Payment on WooCommerce gateway; privacy draft | Legal review |
| 47(2) | Review the order, correct errors, withdraw before concluding | Bag review, bag snapshot check, explicit accept box | Adequate in design; legal confirmation |
| 47(3), 47(4)(b) | Cancel within 14 days if 47 not met; refund within 30 days | Refund obligations listed in Admin | A refund-age alert is not built |
| 48(1)–(3) | Execute within 14 days; if unavailable, notify and refund within 7 days | Quote validity 72 h (M-087); stock not rechecked after payment | Staff procedure for out-of-stock after payment |
| 49(1) | Cancel without reason within 14 days of receipt (goods), 7 days of agreement (services); only the direct cost of return may be charged | Not built | Returns flow and policy |
| 49(5)–(6) | Sufficiently secure payment system | Gateway-hosted payment | — |

NITA ran a public consultation on amending the Act in 2025 ([NITA](https://nita.gov.gh/wp-content/uploads/2025/NITA-ETA-public-consultation-2025.pdf)); whether an amendment has passed was not established.

### Tax (from 1 January 2026)

VAT Act, 2025 (Act 1151) replaced Act 870: VAT 15%, NHIL 2.5%, GETFund 2.5%, COVID-19 levy abolished, NHIL and GETFund now deductible as input tax on domestic supplies, flat-rate scheme removed, goods threshold GHS 750,000, **no threshold for services** (register within 30 days of starting). Non-resident digital suppliers must register (s.15). ([EY, 12 January 2026](https://taxnews.ey.com/news/2026-0163-ghanas-parliament-enacts-several-indirect-tax-related-laws-effective-1-january-2026); [EY 2026 budget](https://www.ey.com/en_gl/technical/tax-alerts/ghanas-finance-minister-presents-2026-budget-statement-and-economic-policy); [KPMG](https://kpmg.com/us/en/taxnewsflash/news/2026/02/ghana-vat-measures-2026-budget-enacted.html); 2027 budget unchanged levies: [regfollower](https://regfollower.com/ghana-presents-2027-budget-focuses-on-tax-compliance-and-legislative-reforms/))

*Implications for code (not built, waiting on the adviser):* WooCommerce can hold the tax classes; Matlao currently creates fee lines with `tax_status: none` for plans, Promote and delivery. If Matlao must charge VAT, add a tax line from one admin setting per currency, label prices "incl. VAT, NHIL and GETFund" and show it on receipts. Do not hard-code 20%.

### Data Protection Act, 2012 (Act 843)

Controllers that process personal data must register with the Data Protection Commission; certificates last two years and must be renewed; breaches must be notified to the Commission and the person as soon as reasonably practicable. ([DLA Piper, Ghana](https://www.dlapiperdataprotection.com/index.html?c=GH&t=law)) The Commission announced stricter enforcement in 2026 (spot checks, inspections, verification of registration) ([GNA, October 2026](https://gna.org.gh/2026/10/dpc-strengthens-enforcement-after-registering-2575-data-controllers/)). Its old site points to `dpc.gov.gh`. *Implication:* the operating company must hold a current registration before production; commerce events already avoid storing addresses and use daily-salted guest hashes (M-074), which helps with minimisation.

## Advertising disclosure

The US FTC's 2023 Endorsement Guides expect a clear, conspicuous disclosure of a paid relationship, close to the claim ([FTC](https://ftc.gov/endorsementguides)). Instagram labels creator deals "Paid partnership". No Ghana-specific online ad-label rule was found in this pass. *Implication:* Matlao's "Sponsored · Promoted by <name>" label on Explore (M-058) and "Suggested by Matlao for this topic. Not chosen or endorsed by the creator." on post pages (M-075) meet the common norm. Keep labels on every paid placement, including any future feed slot.

## Social-commerce patterns

| Platform | Pattern | Concrete implication for Matlao |
| --- | --- | --- |
| Instagram | Product tags only from a business's approved shop and catalogue; up to 20 tags per post, 5 per carousel slide; only approved products show; creator accounts cannot tag through the API ([Meta](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-facebook-login/product-tagging)) | Matlao's rule "one own product or service per post; never on someone else's post" is stricter and fits. If creators may later tag official shop products, cap the count, require the product to be live, and label it. |
| TikTok Shop | Sellers set an affiliate commission of 1–80% of GMV per order, open to any creator or by approval ([TikTok](https://ads.tiktok.com/help/article/about-open-collaborations-in-seller-center)) | A creator-commission programme for the official shop would need attribution from post → product → paid order. Matlao already has the events (`product_view` by surface) but no per-post attribution or payouts. Owner decision; no number assumed. |
| Pinterest | Product pins come from a catalogue feed (id, title, description, link, image, price, availability; daily fetch) and show price and availability ([Pinterest](https://help.pinterest.com/en/business/article/before-you-get-started-with-catalogs)) | Matlao's FLAIROC feed proposal (FLAIROC.md) follows the same shape minus price, by owner rule. A Matlao catalogue feed for Pinterest or Google could be generated from the WooCommerce read (cheap; Engineering choice once the shop is live). |
| Fresha | Charges providers once, as a share of the first appointment, only for new clients who found them on the marketplace; capped and floored; moves to "where the client books" from 1 January 2027 ([Fresha](https://www.fresha.com/help-center/knowledge-base/billing-and-fees/101357-about-the-marketplace-new-client-fee)) | A pay-on-result fee for member services is possible later, but Matlao has enquiries, not bookings, so it cannot see a completed visit. Promote's enquiry-priced outcome (6b) is the nearest equivalent. |
| Booksy Boost | No monthly fee; 30% of a new client's first visit, USD 10 minimum, USD 100 maximum, charged only if the visit happened ([Booksy](https://support.booksy.com/hc/en-us/articles/16486248108946-How-does-Boost-pricing-work)) | Same as Fresha: outcome pricing needs a verifiable outcome. Matlao's guaranteed-impressions refund (M-058) is the honest alternative while bookings do not exist. |
