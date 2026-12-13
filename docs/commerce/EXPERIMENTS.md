# Commerce experiments

**13 December 2026 · design (brief §19), one setting built (M-087).** A lightweight way to change one commercial setting, measure it with events Matlao already records, and keep or revert it. No per-person A/B split. Related: [revenue reporting](REVENUE-REPORTING.md), [commerce audit](COMMERCE-AUDIT.md).

## Why sequential, not split

Matlao's traffic is small and one feed already varies by place and follows. A per-person split would need assignment storage, consent wording and enough traffic for each arm to mean anything. A **before/after period** on one admin setting is cheaper, private (nothing new is stored about a person) and reversible. Use a split only once a single change is expected to move a metric by less than the week-to-week noise and traffic is large enough to see it; that needs its own decision.

## The loop

1. **Pick one setting** from the table below and write the hypothesis in the tracker row: "Changing X from A to B raises Y without lowering Z."
2. **Baseline:** read Admin › Revenue for the previous 14 days (event counts and paid orders, per currency; excluding staff and curated accounts).
3. **Change** the setting in its admin page. The change is audited with the previous value (`audit_events`, `admin.shop_changed`), which dates the switch.
4. **Run 14 days** unless a guardrail trips.
5. **Compare** the same report for the 14 days after. Keep, revert, or try another value. Record the outcome and the numbers in the tracker.

Run one experiment per surface at a time. Do not change two settings that affect the same funnel step in the same period.

## Metrics already recorded

| Metric | Source | Note |
| --- | --- | --- |
| Product impressions by surface | `commerce_events` `product_impression` (`feed`, `shop`, `explore`, `post`) | Half visible for 1 s in a foreground tab, once per product and surface per page view (M-079) |
| Product page views by surface | `product_view` | |
| Bag adds, checkout starts | `bag_add`, `checkout_start` | Shop surface |
| Paid orders | `shop_orders.goods_paid_at` | Verified money only |
| FLAIROC outbound clicks | `flairoc_outbound` | Clicks, not sales |
| Promote outcomes | Promotion ledger | Impressions, clicks, enquiries |

Guardrails (watch, do not optimise): feed posts opened per session is **not measured** today, so a feed experiment cannot yet prove it did not harm the social feed. Until a post-open count exists, keep feed experiments short and ask members (Help) for complaints. Reports and blocks per day (moderation) are available as a rough check.

## Settings that can be experimented on

| Setting | Where | Range | Default | Built |
| --- | --- | --- | --- | --- |
| Feed product group after every N posts (`feedGroupEvery`) | Admin › Shop | 0 (off) or 4–50 | 12 | **Yes (M-087)**: API validation, web reads it, tests |
| Feed group size | `GROUP_MIN`/`GROUP_MAX` in `shop-helpers.ts` | 5–10 | 5–10 | No (code constant; make it a setting only when an experiment needs it) |
| Delivery quote validity (`quoteValidityHours`) | Admin › Shop | 1–720 h | 72 | Yes (M-087); an operations setting, not a conversion lever |
| Sponsored slots on Explore (`maxSponsoredSlots`) | Admin › Promotions | | 3 | Yes (M-058) |
| Post page shop suggestions (count 4) | Code | | 4 | No |

### First suggested experiment (agent proposal, needs real traffic)

Hypothesis: a group every 8 posts instead of 12 raises feed product views per 1,000 feed impressions without more complaints. Measure `product_view` with surface `feed` divided by `product_impression` with surface `feed`, before and after. Only meaningful once the shop is live with real products and the feed has steady traffic; on staging it only proves the setting works.

## What not to do

No fake scarcity, countdowns or invented "x people are viewing". No hidden fees. No tracking beyond the events above without a privacy-notice update. Every paid placement stays labelled. Do not count an experiment as a revenue result unless paid orders (not clicks) moved.
