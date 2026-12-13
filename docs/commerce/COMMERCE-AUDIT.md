# Matlao commerce audit

**13 December 2026 · main `6041fcd` plus branch `docs/commerce-audit` (M-087).** A factual map of what is commercial in Matlao today, checked against the code at that revision. It does not approve any price, fee or legal arrangement. Companion documents: [order lifecycle](ORDER-LIFECYCLE.md), [research](RESEARCH-2026-12.md), [headless WordPress security](HEADLESS-WORDPRESS-SECURITY.md), [peer reuse](PEER-REUSE.md), [experiments](EXPERIMENTS.md), [FLAIROC](FLAIROC.md), [Promote](PROMOTIONS.md), [revenue reporting](REVENUE-REPORTING.md), [billing](../BILLING-WOOCOMMERCE.md).

**Environment facts.** Staging runs release `2a15841` (tracker, 13 Dec 15:39 UTC), which contains the shop, variations, product pages, FLAIROC, revenue report, Promote and plans. Staging has **no WooCommerce credentials**, so it runs `MATLAO_BILLING_MODE=simulate` with labelled sample products. No real payment has passed anywhere. Production has billing off.

## (a) Surface-by-surface commercial map

Paths are under `apps/web/src/` (web) and `apps/api/src/` (API). "Gated" means present in code but switched off, simulated or waiting for an owner decision.

| Surface (brief §7) | Exists now | Revenue role | Gaps | Gated |
| --- | --- | --- | --- | --- |
| Logged-out home and entry | `/` is the feed (`app/page.tsx` → `features/connected/Feed.tsx`); guests see the shop group | Discovery to shop | No guest-specific shop entry; `/shop/` needs sign-in only for the bag | — |
| Feed: For you, Following, Surprise me | All three modes use `Results` in `Feed.tsx`; a product group of 5–10 items (official + FLAIROC) after every 12 posts, ordered by hashtag overlap (`shop-helpers.ts` `feedShopGroup`), with impressions (M-075, M-079). Spacing now an admin setting, 0 = off (M-087) | Product exposure; FLAIROC clicks | No sponsored feed slot (Promote is Explore-only by design, M-058); no measure of feed harm (see EXPERIMENTS.md) | Group hidden when under 5 eligible items |
| Explore and discovery | `ExploreGrid.tsx`: up to 3 Sponsored slots on searches/filters (M-058), shop results for a text search (`ShopSearchResults`), Featured members rail (M-050) | Promote revenue; product discovery; plan benefit | — | Promote real checkout closed until the owner approves the GHS base price (`basePriceApproved`) |
| Individual post page | `Post.tsx` (owned by the "Match post page and popups to v10" thread): Services tab with attached offering and Enquire, "From the Matlao shop" suggestions labelled as Matlao's (M-075), "Promote this post" link, owner's Monetize panel (`Offerings.tsx`) | Enquiries; product sales; Promote | Not edited here | — |
| Image and video viewer | `PostMedia.tsx` carousel and viewer | None | No commerce by design | — |
| Creator profiles | `ProfilePortfolio.tsx` lists active products and services with price and time when set, Enquire (M-081) | Enquiries (plan benefit) | No profile sponsored placement | — |
| Collections | `app/collection`, `app/collections` | None | — | — |
| Search and suggestions | Explore search; shop search via `GET /api/shop?q=` (M-075) | Discovery | No typed suggestions for products | — |
| Product-only search | `/shop/` search, category, sort, stock and source filters (`Shop.tsx`, `discoverProducts`) | Shop sales | — | — |
| Domain, tag, hashtag archives | `/domains` (`DomainBrowser.tsx`), hashtags through Explore | Sponsored slots on hashtag searches | No archive-level product group | — |
| Related posts | `GET /posts/:id/related` on post page | None | — | — |
| Saved posts | `Saved.tsx` | None | — | — |
| Saved products | Not built | Retention (§6 E) | No wishlist | Needs consent wording for any reminder |
| Official shop | `/shop/` (`Shop.tsx`), WooCommerce catalogue cached 1 min (`shop.service.ts`), sample shelf in simulate mode | Direct sales (Matlao is merchant) | Real WooCommerce never connected; no tax lines; no returns policy | Real checkout needs `MATLAO_BILLING_MODE=test/live` + credentials; live needs owner approval |
| FLAIROC surfaces | Shop, feed group, Explore, post; counted redirect `/api/out/flairoc/:id` (M-073) | Referral traffic only; Matlao earns nothing unless an agreement exists | No feed; flairoc.com unreachable from tests on 13 Dec | Feed off until `FLAIROC_FEED_URL`; no commission assumed |
| Product details | `/shop/product/?id=` (`ShopProduct.tsx`), variations (M-077), related products | Sales | — | — |
| Member product and service details | `/offerings/` (`Offerings.tsx`), cards on posts and profiles | Plan value (attach eligibility by plan) | No member checkout (enquiries only, by design) | — |
| Activity and notifications | `Activity.tsx`, `Notifications.tsx`; shop notices (paid, quote ready, quote expired) | Order communication | No restock or price-drop notices | Consent needed |
| Enquiries | `GET/POST /api/enquiries` (`content.controller.ts`), replies | Promote's enquiry outcome (6b) | No booking or deposit | — |
| Monetize controls | `Offerings.tsx` `ct-monetize` panel on own posts | Plan upgrade driver | — | — |
| Account settings and Upgrade | `/plans` (`Membership.tsx`), `/account` | Subscription revenue (M-050, M-052) | Storage top-ups not built | Real plan checkout needs WooCommerce + admin switch |
| Promotions and campaigns | `/promote` (`Promote.tsx`), Admin › Promotions | Advertising revenue | Feed/profile placements not built | Base price placeholder (owner decision 1–3) |
| Cart and checkout | Bag and checkout in `Shop.tsx`; `POST /api/shop/checkout` makes a WooCommerce goods order; payment on WooCommerce order-pay | Sales | Guest email check after 10 minutes on order-pay (RESEARCH finding 3) | As shop |
| Payment confirmation | Webhook + 5-minute poll read the order back; member notification "Payment received"; the bag page re-checks every 20 s | Trust | WooCommerce's own thank-you page shows after payment (redirect proposed in HEADLESS-WORDPRESS-SECURITY.md) | — |
| Order history | Last 30 orders in the bag (`GET /api/shop/bag`), receipts with stage and payments | Support | No order search or support reference beyond the 8-character id | — |
| Delivery and pickup | Quote, accept, pay, decline, pickup; quote validity and WooCommerce dispatch hold (M-087) | Delivery fees (pass-through) | No courier API; staff-operated | Disclosure model needs legal review (RESEARCH finding 2) |
| Administrative interfaces | `/admin/shop`, `/admin/revenue`, `/admin/promotions`, `/admin/plans`, `/admin/featured` | Operations | No Matlao action to resolve `needs-review` shop orders | — |
| Empty, error and completion states | Shop closed / not connected / unreachable messages (`shop.service.ts`), `ShopQuiet` hides rails on failure (`ShopRails.tsx`) | Trust | — | — |

## Source-of-truth matrix

| Entity (§17.3) | Current owner | Matlao's projection | Future peer boundary |
| --- | --- | --- | --- |
| Products | WooCommerce | 1-minute cache of published products (`ShopService.products`) | CommerceEngine / AIM PIM |
| Variants | WooCommerce variations | `woo-<parent>-<variation>` ids (M-077) | Same |
| Inventory | WooCommerce | Stock read for display and checks; no reservation | HubLoft / Invordex |
| Prices | WooCommerce (goods); Matlao admin settings (plans, Promote) | WooCommerce prices the goods order; Matlao shows the WooCommerce total before payment | CommerceEngine pricing |
| Discounts | None (coupons not used) | — | CommerceEngine offers |
| Carts | Matlao (`shop_bag_items`) | Owner | CommerceEngine cart, if adopted |
| Orders | WooCommerce (money, lines); Matlao (stage, dispatch gate) | `shop_orders` with WooCommerce ids | CommerceEngine orders; Matlao keeps the UUID |
| Payments | WooCommerce gateways | `goods_paid_at`, `delivery_paid_at`, invoice `paid_at` after read-back | MoneyMove |
| Refunds | WooCommerce (staff refund) | `refund-pending` → `refunded` on read-back; Promote refund obligations | MoneyMove |
| Customer identity | AccessLobby | Local account, plan, roles | AccessLobby |
| Enquiries | Matlao | Owner | ServicePilot / Let's Roll |
| Subscriptions | Matlao (only scheduler, M-052) | Owner | MoneyMove for collection only |
| Entitlements | Matlao (plan rules) | Owner | — |
| Campaigns | Matlao (M-058) | Owner | MarketSales |
| Ad events | Matlao (promotion ledger, signed tokens) | Owner | — |
| Commissions | None exist | — | Owner decision (FLAIROC, creators) |
| Settlements | Matlao campaign settlement; no merchant payouts | Owner | LedgerMesh |
| Delivery | Matlao stages + staff | Owner | Alcide |
| Invoices | Matlao plan invoices (`billing_invoices`); WooCommerce order emails | No tax invoice document | Accounting system |
| Analytics | Matlao `commerce_events`, Admin › Revenue | Owner | MindMesh / reporting |

No entity has two writers: where WooCommerce owns money or stock, Matlao only reads it back.

## (c) Revenue opportunity map

Words, not invented numbers. "Approved" means an owner decision on record; "Engineering choice" is within delegated work; "Needs owner decision" waits for the owner.

| Opportunity | Time to revenue | Margin | Infrastructure | Demand evidence | Investment | Risk | Dependencies | User experience | Authority |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| A. Official shop sales (incl. hair care, tools, accessories) | Short once WooCommerce and a gateway are live | Unknown: no cost data recorded | Built (M-057, M-075, M-077) | Owner's Ghana hair research (project folder); no sales yet | Gateway activation | Consumer-law disclosure, stock races | Credentials, legal review, tax adviser | Labelled, contextual | Approved (M-057) |
| A. Pickup and delivery | Same as shop | Delivery is pass-through | Built + M-087 | — | Staff time | Act 772 disclosure | As above | Clear | Approved (v10 rule) |
| A. Bundles, kits, wholesale | Medium | Unknown | WooCommerce supports grouped products; Matlao reads only simple and variable | None recorded | Catalogue work | Low | Product sourcing | Neutral | Needs owner decision |
| A. Cross-sell on product and post pages | Short | As shop | Built (related products, post suggestions) | — | None | Low | Shop live | Labelled as Matlao's suggestion | Engineering choice |
| B. FLAIROC referral clicks | Already measured | Zero for Matlao without an agreement | Built (M-073) | Clicks recorded from staging only | None | Over-promising FLAIROC revenue | FLAIROC feed and reporting | Labelled, new tab | Approved (M-057); commission Needs owner decision |
| C. Paid plans | Short once checkout passes staging | High (digital) minus gateway fees | Built (M-052) | — | None | Tax registration for services (RESEARCH) | WooCommerce, tax adviser | Good | Approved (M-050) |
| C. Storage and processing top-ups | Medium | High | Not built | None | Build | Low | Pricing | Neutral | Needs owner decision |
| C. Featured member allowances | Bundled with plans | — | Built (M-050) | — | — | Low | — | Social | Approved |
| D. Promote on Explore | Short once price approved | High; refunds on missed guarantees | Built (M-058) | — | None | Guarantee refunds | Owner decisions 1–3 | Labelled Sponsored | Approved rules (M-017/M-050); price Needs owner decision |
| D. Sponsored feed or profile slots | Medium | High | Not built | None | Build | Feed quality | Owner approval | Risky for social feel | Needs owner decision |
| E. Saved products, restock, price-drop notices | Medium | Indirect | Not built; notifications exist | None | Build | Consent | Privacy notice | Helpful if opt-in | Engineering choice (opt-in only) |
| E. Cart recovery reminders | Medium | Indirect | Bag persists server-side | None | Build | Consent, spam | Consent wording | Can feel pushy | Needs owner decision |
| E. Referral and loyalty | Long | Unknown | Invite codes exist (M-066) | None | Build | Abuse | Rules and rewards | Social | Needs owner decision |
| E. Organic search and sharing | Ongoing | — | Link previews (M-085) | — | — | — | — | Good | Engineering choice |
| F. Supplier, salon and brand partnerships | Long | Unknown | Offerings, Promote | Owner research | Business development | Contract | Contracts | Depends | Needs owner decision |
| F. Creator commission on shop sales | Long | Unknown | Events exist; no attribution or payouts | TikTok/Instagram norms (RESEARCH) | Build + payouts | Payout and tax | Owner rules | Social fit | Needs owner decision |

## (d) Capability status

Status words from brief §28. "Merged" means in `main`; "Staging-deployed" means in release `2a15841` on staging. No commerce capability is Staging-accepted, Sandbox-qualified, Integrated with a real service, Production-ready pending approval or Production-enabled and verified.

| Capability | Status | Evidence | Next status needs |
| --- | --- | --- | --- |
| Shop catalogue and bag (M-057) | Staging-deployed (simulated samples) | `shop.test.ts`; tracker | WooCommerce credentials → Integrated with a real service |
| Product pages, discovery, feed group (M-075, M-079) | Staging-deployed | `shop-products.test.ts`, web tests | Signed-in browser check → Staging-accepted |
| Variable products (M-077) | Staging-deployed (sample) | `shop-variations.test.ts` | Real WooCommerce variations |
| Goods and delivery checkout through WooCommerce | Tested with fixtures | Fake WooCommerce in `shop.test.ts` | Staging WooCommerce test mode → Sandbox-qualified |
| Paystack via WooCommerce order-pay | Investigated | RESEARCH-2026-12.md | Staging test payment |
| Quote validity and expiry (M-087) | Tested with fixtures · Committed (this branch) | `shop.test.ts` M-087 tests | Merge, staging |
| WooCommerce dispatch hold (M-087) | Tested with fixtures · Committed (this branch) | Same | Staging check in WooCommerce admin |
| Feed group spacing setting (M-087) | Tested with fixtures · Committed (this branch) | `shop.test.ts`, `shop-discovery.test.ts` | Merge, staging |
| FLAIROC links and counted clicks (M-073) | Staging-deployed | `commerce.test.ts` | FLAIROC feed → Integrated with a real service |
| FLAIROC sales or commission reporting | Blocked | No FLAIROC API or agreement | Owner decision 5 |
| Revenue report (M-074, M-079) | Staging-deployed | `commerce.test.ts` | Real payments |
| Plans and renewals (M-052) | Staging-deployed (simulated) | `billing.test.ts` | WooCommerce test mode |
| Promote (M-058) | Staging-deployed (simulated) | `promotions.test.ts` | Owner price approval; WooCommerce test mode |
| Headless WordPress lockdown | Designed | HEADLESS-WORDPRESS-SECURITY.md | Operator applies on staging |
| Tax lines (VAT, NHIL, GETFund) | Investigated | RESEARCH-2026-12.md | Tax adviser → Designed |
| Returns and cancellation flow (Act 772 s.49) | Investigated | RESEARCH-2026-12.md | Legal review → Designed |
| Experiments framework | Designed (one setting built) | EXPERIMENTS.md | Real traffic |
| Saved products, restock notices | Investigated | This audit | Owner consent wording |
| Courier integration | Blocked | No qualified courier API | Owner choice of courier |
