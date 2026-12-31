# Matlao event dictionary (M-125)

Matlao records what members and visitors do in its own PostgreSQL table `analytics_events` (migration 0074). This file is the only list of event names. Add an event here and in `apps/api/src/analytics/analytics-events.ts` in the same pull request, and only when a named report or decision needs it.

Plan and tool choices: [the data, analytics and ads stack doc](https://claude.ai/artifact/G4bzxshKD85JxmNYp9Qi9u) (owner decision M-125, 21 December 2026).

## Rules

- **Money is never counted here.** Payments, spend and commissions come from billing, shop, wallet and Promote tables, read on the server.
- **No personal details.** Rows hold an account id or a daily-salted visitor hash, never a name, email, phone number or free text. Search words are the one exception: staff see them only when at least three different people searched them.
- **Members see only their own content's numbers** and never who viewed them. Staff see totals.
- **Robots are nobody.** A signed-out request whose user agent names a robot or a script, or names nothing, is not recorded (`apps/api/src/content/known-robots.ts`). The same rule holds for commerce events, store clicks, install steps and advert views.
- **One view per person per subject in 30 minutes.** The owner's own views never count.
- **Kept 5 years and 3 months (63 months)**, so any period can be compared with the same period a year or more before (owner, 21 December 2026). The worker deletes older rows every hour. Deleting an account deletes the rows it made and the rows about its posts and profile. Download my data includes the account's own rows (`measuredActivity`).
- **Insights are paid.** Free shows no numbers, only what each plan unlocks. Basic: 7 days, totals. Plus: up to 28 days, change on the period before, day by day. Pro: up to 90 days, viewers, enquiries, best posts. Max: up to a year, where people saw the posts. Ultra: all 5 years and 3 months. Admins change the table in Admin › Insights (“What each plan’s Insights show”), stored in `commercial_settings` key `insights`; a table that gives a higher plan less than a lower one is refused, and a bad stored table falls back to the defaults.
- **First-party only.** No outside pixels (Meta, Google, TikTok) until a consent banner exists (owner decision 6).

## Fields

| Field | Meaning |
| --- | --- |
| `id` | uuid |
| `name` | event name below (`object_action`) |
| `source` | `browser` or `server` |
| `account_id` | signed-in account that acted, or null |
| `visitor_hash` | 32 hex characters for a guest: address and browser hashed with a salt that changes every day and lives only in the API's memory |
| `surface` | `post`, `feed`, `explore`, `profile`, `search`, `share`, `saved`, `shop` |
| `subject_id` | the post or account the event is about |
| `owner_account_id` | whose content it is (for their insights) |
| `props` | a few typed values, at most 600 characters |
| `created_at` | time, UTC |

## Events

| Name | Source | Subject | Props | Recorded when |
| --- | --- | --- | --- | --- |
| `post_viewed` | browser (`POST /api/events`) | post | none | A published public post page has been in a foreground tab for 1 second. Not for the post's owner. |
| `profile_viewed` | browser (`POST /api/events`) | account | none | Someone else's visible profile has been in a foreground tab for 1 second. |
| `profile_shared` | browser (`POST /api/events`) | account | none | Somebody pressed Share or Copy link on a profile and the device took the link (M-202). The owner's own share counts too. Whether the link was then sent cannot be seen. |
| `offer_opened` | browser (`POST /api/events`) | post | none | Somebody opened the product or service of a post from its line, in the feed (`feed`), in a paid result of Explore (`explore`) or on the post page (`post`) (M-220). Not for the post's owner. Bookings and enquiries that follow are read from their own tables. |
| `search_performed` | server (`GET /api/search`) | none | `words` (lower case, at most 8 words, 80 characters), `area`, `domain`, `results` (organic results on the first page), `filtered` | The first page of an Explore search that has words or a place. |

Events that already have their own table are read from it, not copied: likes (`post_likes`), saves (`post_saves`), comments (`post_comments`), follows (`account_follows`), enquiries (`enquiries`), sign-ups and their source (`accounts`, `signup_sources`), product events (`commerce_events`), Promote impressions, clicks and spend (`promotion_*`), payments (`billing_invoices`, `shop_orders`, `wallet_entries`).

## From search to visit (M-176)

Admin › Search to visit reads the same records week by week. It also says how many makers have ever shared their own page (`profile_shared`, M-202; aim 40%). A **useful search** is a `search_performed` with results after which the same person has a `post_viewed` or `profile_viewed`, or starts a booking, within 30 minutes. Everything after that comes from `enquiries`, `enquiry_messages` and `bookings`. The rules are in `apps/api/src/analytics/search-to-visit.ts` and are shown at the foot of the page.

## Quick questions (M-134)

Answers to Matlao's quick questions live in their own table, `survey_answers` (migration 0096), not in `analytics_events`: an answer is one per person and question, may be a skip, and carries the member's plan, account kind and country at the time. They use the same visitor hash, the same 63-month retention (the worker's hourly prune) and the same deletion and export rules as events. Routes and rules are in `docs/API-CONTRACT.md`, "Quick questions".

## Planned next (not built)

`search_result_clicked`, `post_shared`, `install_accepted`, `ad_*` views of Promote's own tables for advertiser reports, and daily rollup tables once Metabase arrives (phase 2).
