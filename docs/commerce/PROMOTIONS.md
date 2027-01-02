# Promote: paid post promotion (M-058)

Promote lets a member pay for a post to appear, labelled **Sponsored**, at the top of matching Explore searches and, since 14 December (M-107), in up to two cards in the Feed's right-hand column on wide screens. It follows the owner's 8 December rules (M-017) and the 12 December approval of the AI suggestions with every number admin-configurable (M-050). Payments go through WooCommerce like plans and the shop (M-052, M-057); staging can simulate them (M-056). **Real charging stays off until the owner approves the GHS price and real payments pass end to end on staging.**

Code: [service](../../apps/api/src/promotions/promotion.service.ts), [money and token rules](../../apps/api/src/promotions/promotion-math.ts), [settings](../../apps/api/src/promotions/promotion-settings.ts), [routes](../../apps/api/src/promotions/promotion.controller.ts), migration [`0037_promotions.sql`](../../apps/api/migrations/0037_promotions.sql), [tests](../../apps/api/test/promotions.test.ts). Web: [`/promote/`](../../apps/web/src/features/connected/Promote.tsx), [sponsored slots](../../apps/web/src/features/connected/ExploreGrid.tsx), [Admin › Promotions](../../apps/web/src/features/connected/AdminPromotions.tsx).

## Pages (M-148)

| Page | One job |
| --- | --- |
| `/promote/` | Choose one of your posts. Links to the rest, and the switch to let others promote your posts |
| `/promote/?post=ID`, `&step=budget`, `&step=pay` | Who should see it, how much, check and pay |
| `/promote/results/` | Your promotions: waiting for you, in progress, finished |
| `/promote/several/` | Many posts or places, one payment (M-108) |
| `/promote/sponsor/` | Sponsor a page (M-132) |
| `/promote/how-it-works/` | Prices in words and common questions |

The choices of an unfinished promotion stay in `localStorage` (`matlao:promote`) for a day, tied to the account, so adding money to the wallet can come back to the pay step. They are cleared after paying and at sign-out. The unpaid promotion is made only when the member presses Pay and is reused by each retry with the same choices.

## Rules

- **What can be promoted.** A post only, never a product or service. The payer's own post, or anyone's public, published, unflagged post whose creator's profile is visible, only while the creator leaves **Let others promote my posts** on (Promote page, on by default since 22 December 2026), and not when either of them has blocked the other. Turning the setting off, a block, moderation or the post leaving public view also stops running campaigns from showing.
- **Who buys.** The account owner (membership role `owner`) of a personal or organisation account. Curated (managed) accounts never buy.
- **Placement.** Up to `maxSponsoredSlots` (3) slots at the top of Explore results, only when the viewer searched or filtered (text including `#hashtags`, a place or a non-default domain). A campaign shows only when its post matches that same search for that viewer (same text, place, domain and block rules as organic results), so buying never makes a post relevant to every query. One slot per post. The organic copy of a sponsored post is removed from the page. When the payer is not the creator the slot says "Promoted by <payer>"; the creator stays credited.
- **Targeting.** A country is required; a town or area is optional. The viewer's country comes from Cloudflare's `CF-IPCountry` (only when `AUTH_TRUST_CF_CONNECTING_IP=true`), else from the place being searched, else the admin's `fallbackCountry` (GH by default; empty shows no slot). An area campaign shows when the viewer explores that place by name.
- **Pacing.** Among eligible campaigns, those furthest behind their guarantee go first.

## Money

All amounts are integers. Budgets and refunds are minor units (pesewas). Charges are micro units, millionths of a GHS (`baseImpressionMicros` 15000 = GHS 0.015), because one impression costs a fraction of a pesewa.

With base impression cost **b**, an impression is charged once at its highest outcome:

| Outcome | Total |
| --- | --- |
| Impression only | b |
| Impression, then a qualifying click | 4b (`clickMultiplier`) |
| Impression, then a qualifying enquiry | 6b (`enquiryMultiplier`) |

An enquiry after a charged click adds only 2b, never 6b on top of 4b. **Spend = b(I + 3C + 5Q)**, where I counts impressions, C those whose highest outcome is a click and Q an enquiry. The ledger stores the increments (b, then +3b, then +2b or +5b) with unique keys per impression and kind, so each impression has at most one of each and replays cannot double-charge.

- **Hard prepaid cap and reservation.** Each admitted impression reserves its highest possible cost (6b with an enquiry beneficiary, 4b without) until its 24-hour attribution window closes. An impression is admitted only if `budget − spent − reserved ≥ max outcome`, so spend can never exceed the budget.
- **Expected impressions, no refund (M-099).** See the range below for what the pages say. Settlement never refunds: what is unspent stays on the campaign, the payer is notified ("Extend your campaign") and may extend for another `deliveryDays` at the same budget, before or after settlement, as often as `extensionsAllowed` (default 52, admin-set 0–104; the old per-campaign column stops at 3 and is no longer the cap) and while the rest can fund one more highest-outcome impression. A staff decline before delivery is credited in full to the payer's Matlao wallet (M-100), not refunded as cash; budget a payer can no longer use (the post was removed, its creator left or stopped allowing promotion) is credited to the wallet at settlement. Campaigns can be paid from the wallet (`POST /api/promotions/:id/wallet`). A campaign staff suspend is settled with what it delivered and cannot be extended. Superseded M-058 rule: "below the guarantee, the whole payment is refunded; otherwise the unspent budget".
- **What a member reads before paying (M-226).** One range from the prices alone: from `floor(budget / (6b or 4b))` views (everyone also opens the post, or sends an enquiry when those are counted) to `floor(budget / b)` (people only look). It is the same at the budget and at the payment, for one area and for the whole country, with this beside it: "This is what your budget can buy, not a promise. If fewer people view posts in the places and interests you choose, you will get fewer views." No forecast from visits is shown, and the quote holds none; only the refusal below says how many people explored the place. Because of the reservation above, reaching the top of the range normally takes more than one run, even with plenty of visitors (GHS 75 with enquiries counted: roughly 2,200 of 3,000 in seven days); the rest stays on the campaign. Sponsored pages keep their own forecast, because their price is worked out from it.
- **What a member reads during and after (M-226).** Only real counts, beside the range at the prices the campaign was paid at: "21 views so far. Your budget can buy about 500 to 3,000 views." Something spent never reads as 0% ("less than 1%").
- **Where it shows.** On a phone: in Explore when people search or filter, and in the Feed after every sixth post (`feedInlineEvery` in Admin › Ads), never after the last one, so a Feed of six posts or fewer has none. On a laptop also beside the Feed. Not between the posts of a Feed that already holds the post (the column beside the Feed doesn't check this). An area campaign shows only in Explore, when people look at that area, because no other page knows an area; one without Explore is refused. The results card and "How promoting works" say this in words.
- **The service or product of the post** shows in Explore too, as the small row of M-220 at the foot of the paid result (`OfferLine`), and only the author's choice. Opening it is a click, as between Feed posts. The column beside the Feed shows only the post.
- **Change who sees it (M-226).** The payer (owner or editor) can change country, area, interests, hours, days a week and places of a campaign that is `active`, or ended with budget it can still run. Nothing is charged; the post, prices, dates, counts and ledger stay; it is audited as `promotion.audience_changed` and not reviewed again, because staff review the post. The check below applies to a newly chosen place or country, never to going from an area to its own country.
- **Ways to reach more people.** After the first full day, a campaign with fewer views than its share of `guaranteedImpressions` is slow. For at most five slow campaigns Matlao compares its own page counts (`ad_traffic`, one query, a person once a day) for the audience chosen now with: the whole country, the busiest other area, any interest, all day, and the places not chosen. Explore counts only openings with a search or filter (scope `filtered`, recorded from this release on), because only those show paid results; the payer's and creator's own visits are left out. Only changes with at least five and a quarter more counted visits are offered; if none helps alone, all of them together are tried. No number is shown for them. In the first weeks after this release Explore has little counted yet, so ideas are few. Somebody without an interest who filters by its category is not counted for it. When nothing helps, the page says so.
- **Several at once.** The buyer agrees to one quote: its stamp goes back with the payment, and any difference in what the budget buys charges nothing and shows the new quote (`bundle_quote_changed`, the same rule as plan changes, M-190, and sponsor pages, M-211). One stamp buys once. A single promotion sends what its summary showed (`seen`: prices and days); with other terms no draft is made, and a draft is payable only while its prices and days are still today's.
- **One city or area (M-236).** The buyer may pick a whole city, such as Nairobi, or an area in it. It shows to people who explore exactly that name in that country, so areas of one name in two cities (Huruma in Nairobi and Eldoret) share a promotion.
- **Audience check.** Matlao records distinct searchers per day, country and searched place (`promotion_audience`, kept 14 days). With `requireMeasuredAudience` on, a campaign is refused when fewer than `minimumWeeklyViewers` searched there in the last 7 days; a place that is too quiet offers the whole country instead. A budget that buys more views than last week's visits is no longer refused (M-226): the words beside the range say it. The owner chose to refuse campaigns where too few people search, so keep it on in production. Measurement starts when this release deploys, so expect refusals for the first week unless an admin lowers the threshold or turns the check off.

## Measurement

- **Impression.** The page sends a beacon after the slot has been at least `viewabilityPercent` (50%) visible for `viewabilityMs` (1 s) continuously in a foreground, non-prerendered tab (IntersectionObserver and `document.visibilityState`). It carries the server-issued token for that served slot: `v1.<campaign>.<serve>.<issued>.<viewer>.<HMAC-SHA256>`, signed with `PROMOTION_TOKEN_SECRET` (a generated secret per process if unset). Tokens expire after 30 minutes, are bound to the viewer they were served to, and the serve id is the impression's primary key, so forged, borrowed or replayed beacons are refused. One impression per viewer per campaign per UTC day.
- **Excluded.** The payer, the creator, staff, curated accounts, signed-out requests with no user agent, hidden or prerendered tabs. Refused beacons are counted by reason in `promotion_invalid_traffic` and shown to staff.
- **Click.** Opening the promoted post from its slot, with the same token, within the impression's 24-hour window.
- **Enquiry.** An enquiry (the existing enquiries flow) from the viewer to the declared beneficiary's offering attached to the post, within 24 hours of that viewer's impression. The beneficiary is optional and must be the creator or a provider whose offering is attached to the post (default: the creator's attached offering). Attribution runs after the enquiry is saved and never blocks it.
- **Booking (M-226).** Counted, never charged, and shown only to a payer who promotes their own post or is the enquiry beneficiary: another seller's bookings stay that seller's business. A member who saw the promotion booked any of the payer's services within `attributionHours` of a view and paid the booking fee. It is read from the bookings table each time, so a refunded booking leaves the count, and a booking by somebody who saw several promotions counts for each; a payment that staff still check (`needs_review`) is not in it. Signed-out views can't be matched. A client who came through a promotion is an ordinary new client for the seller's booking fee (M-133).
- Guests can produce impressions and clicks (keyed by an HMAC of address and user agent); enquiries need a signed-in viewer. One connection gives at most 20 guest impressions per campaign per day; more are refused as `too_many_from_address` and never charged (M-193). It counts the visitor's address from Cloudflare ([settings](../reference/SETTINGS.md)).

## Lifecycle

`draft` → `awaiting_payment` → `in_review` (staff) → `active` (delivery starts at approval) → `ended` → `settled`; or `declined` (full refund, the only refund), `cancelled` (before payment), `suspended` (staff, then settled, no extension), `needs_review` (a payment that did not check out). There is no member pause in v1. The worker ends delivery at the deadline and settles automatically once the last attribution window has closed (within `settleWithinHours`); admins can settle ended or suspended campaigns at once.

## Payments and refunds

- Checkout is one WooCommerce order with a fee line and `_matlao_campaign` meta (`WooClient.createCampaignOrder`). The shared webhook (`billing.onOtherOrder`) and a 5-minute worker poll read the order back and check meta, amount and currency before the campaign goes to review; a mismatch goes to `needs_review`. A browser return proves nothing. The write limit `checkout` is counted in the transaction that makes the payable order.
- **Real checkout opens only when** `MATLAO_BILLING_MODE` is `test` or `live`, WooCommerce is configured, promotions are enabled and an admin has ticked **The owner approved this base price** (`basePriceApproved`).
- **Staging:** with `MATLAO_BILLING_MODE=simulate` and no WooCommerce (refused on matlao.com), a labelled simulated payment is recorded on the server; refunds of simulated campaigns are recorded as "simulated, no money moved".
- **Refunds** as cash happen only for payment errors staff resolve by hand (M-099, M-100); declines go to the wallet. They are obligations for staff: Admin › Promotions lists them; staff refund the WooCommerce order by hand; Matlao marks the refund done when the order reads back `refunded` (or its refunds cover the amount). No money moves automatically.

## Account deletion (M-079)

When the 30 days of a deleted account pass (M-063), the purge stops every campaign the account paid for and every campaign promoting its posts (which are removed): drafts and unpaid campaigns are cancelled, campaigns in review are declined with the full payment owed back, and running campaigns end at once and settle automatically when the attribution window closes, with what they delivered (no refund, M-099; a payer whose campaign stopped because the creator left is told staff will contact them about the unspent budget, which cannot be extended). Each step is audited as `promotion.stopped_account_deleted`; another payer is notified. Ledger, impression and settlement rows stay; impressions lose the link to the deleted account as viewer. "Let others promote my posts" is switched off. Campaigns waiting for staff (`needs_review`) are left to staff.

## Settings (`commercial_settings` key `promotion`, Admin › Promotions)

| Setting | Default | Status |
| --- | --- | --- |
| `currency` | GHS | Agent default (Ghana payments) |
| `baseImpressionMicros` | 15000 (GHS 0.015) | **Placeholder.** The blueprint's USD 0.001 converted at an assumed rate. The owner must set the GHS price. |
| `basePriceApproved` | false | Blocks real checkout until the owner approves |
| `clickMultiplier`, `enquiryMultiplier` | 4, 6 | Owner rule (M-017: +300%, +500%) |
| `minimumBudgetMinor` | 1500 (GHS 15) | **Placeholder** for the owner's "minimum USD 1" |
| `maximumBudgetMinor` | 1,000,000 (GHS 10,000) | Agent safety limit |
| `deliveryDays`, `attributionHours`, `settleWithinHours` | 7, 24, 24 | Blueprint, approved 12 Dec (M-050) |
| `viewabilityPercent`, `viewabilityMs` | 50, 1000 | Blueprint, approved |
| `extensionsAllowed` | 1 | Blueprint, approved |
| `maxSponsoredSlots` | 3 | Owner rule |
| `requireMeasuredAudience`, `minimumWeeklyViewers` | on, 20 | Agent choice |
| `fallbackCountry` | GH | Agent choice |
| (`sales_countries`, a setting of its own) | Ghana | Where members can pay for promotions and for sponsored pages (M-235), under Admin › Countries. `countries` above is where a promotion can be shown |
| `countries` | GH, NG, KE, ZA, US | As the v10 prototype; Kenya and South Africa added by migration 0184 (M-236) |

Changes need the admin role and a recent password, and are audited with the previous values. A draft priced under old terms cannot be paid; the member starts again.

## Operator procedure

1. Set `PROMOTION_TOKEN_SECRET` (32+ random characters) on the API. Apply migration 0037 (it only needs tables from 0036 or earlier).
2. Staging: keep `MATLAO_BILLING_MODE=simulate`; in Admin › Promotions consider turning the audience check off or lowering the threshold until a week of searches is recorded. Run a campaign: promote a post, simulate payment, approve, search for it in another account, check the slot, the beacon counts, a click and an enquiry, then settle.
3. With WooCommerce on staging (`test`): set the owner's GHS price, tick the approval, pay a campaign, confirm the webhook or poll moves it to review, decline one and make the refund in WooCommerce, confirm it reads back refunded.
4. Production: only after the owner approves the price and real charging.
5. Daily: review the queue, watch invalid traffic, suspend suspicious campaigns, make owed refunds.

## Not built in v1

Member pause; sponsored slots inside the feed's list of posts, on profiles or hashtag views (Explore search, its filters and the Feed's right-hand column only); campaign data in Download my data; automatic WooCommerce refunds; per-viewer locality other than the searched place; Admin › Revenue campaign totals (waiting for PR #98; totals are on Admin › Promotions meanwhile).

## See also

[Commerce audit](COMMERCE-AUDIT.md) · [order lifecycle](ORDER-LIFECYCLE.md) · [research](RESEARCH-2026-12.md) · [headless WordPress security](HEADLESS-WORDPRESS-SECURITY.md) · [peer reuse](PEER-REUSE.md) · [experiments](EXPERIMENTS.md)

## Feed column (M-107)

The owner asked (14 December) for the empty space under "More to explore" in the Feed's right-hand column to carry ads, like YouTube's side column. Up to `feedRailSlots` (default 2, 0 turns it off; Admin › Promotions) running campaigns that target the viewer's country show there as "Sponsored" cards that stay in view while the feed scrolls. They use the same signed tokens, viewability rule, charges, exclusions and blocks as Explore slots, but no search match is needed, and Feed views do not count as searchers for the audience check. The column is hidden below 900 px and phones never request it (`GET /api/feed/sponsored`). When no campaign is running, Matlao's own offers fill the column, labelled "From Matlao": an invite, a shop pick, Promote, plans.
