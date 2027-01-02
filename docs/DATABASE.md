# Database design

How Matlao's PostgreSQL 17 database is arranged and the rules for changing it. The complete list of tables and columns is generated: [Database tables](reference/DATABASE-TABLES.md). Read from the code at `50148c1`, 24 December 2026.

## The areas

One database belongs to Matlao. No other app reads or writes it, and Matlao reads no other app's database.

| Area | Main tables | What to know |
| --- | --- | --- |
| People and accounts | `identities`, `accounts`, `account_memberships`, `auth_sessions`, `staff_roles` | A person (`identities`) is known by AccessLobby's issuer and subject, never by email. They act through an account, personal or organisation. Staff rights belong to the person, not to the account or its plan. `accounts.whatsapp_number` is private: only the member (for an organisation its owners and editors), and a client who paid to book them, can read it (M-178) |
| Posts | `posts`, `post_media`, `post_drafts`, `collections`, `article_versions`, `transcript_versions`, `post_attachments` | A post needs photos or video, its own voice note, a collection, a subject and a small area. The voice note belongs to one post (M-015). What the AI heard and every correction are kept apart; each AI article names the two versions it was written from (M-233) |
| Files | `media_assets`, `media_placements`, `storage_deletions` | A row for each upload. Originals stay in a private bucket; public copies are tracked in `media_placements` |
| Offers and contact | `content_offerings`, `offering_areas`, `enquiries`, `enquiry_messages`, `offering_reviews` | A member's own products and services, and private messages about them, a look or a person (an enquiry without an offering, M-173) |
| Social and safety | `account_follows`, `post_likes`, `post_saves`, `post_comments`, `account_blocks`, `content_reports`, `moderation_actions`, `report_appeals` | A block is checked on every read that could show one person to the other |
| Places | `places`, `place_sources`, `place_requests`, `place_import_runs`, `place_import_changes`, `place_import_declines`, `place_moves` | A catalogue filled from GeoNames, CountryStateCity and CETECH open places (M-171) each week. Harmless changes are applied by the check itself; the rest waits for staff, and `place_import_declines` keeps what they said no to (0186, M-239). `place_moves` keeps what a migration moved from a duplicate to the place that stays (M-223). Kenya and South Africa start with a list of their own, built by `apps/api/scripts/build-places-seed.mjs` from names we wrote and GeoNames towns (0184, M-236) |
| Plans and money | `account_subscriptions`, `billing_invoices`, `billing_events`, `paystack_transactions`, `wallet_entries`, `wallet_topups`, `extra_team_seats` | A plan changes only on a payment checked with its provider. The wallet is a list of entries; the balance is their sum |
| Shop | `shop_orders`, `shop_bag_items`, `shop_order_refunds`, `shop_hides`, `shop_store_terms`, `shop_store_charges`, `shop_places` | Matlao's record of an order. The shop system (Medusa) stays the authority for stock, price and payment. `contact_whatsapp` is the number given for that order (M-178). `shop_places` holds the delivery addresses a member keeps (M-243); an order copies the words and never points at it |
| Promote and ads | `promotion_campaigns`, `promotion_impressions`, `promotion_ledger`, `ad_spots`, `ad_sponsorships` | Every charge is a ledger line tied to what was shown |
| Bookings | `bookings`, `booking_payouts`, `booking_seller_ledger`, `offering_booking_fees`, `booking_teams`, `booking_schedules`, `booking_days_off`, `booking_moves` | See M-133. The trigger `bookings_time_free` refuses more paid bookings at one time than the limits they were accepted under, one by default (M-167, M-169). Hours and days off: M-170. Suggested new times: M-200 |
| Rankings and research | `ranking_lists`, `ranking_entries`, `keyword_batches`, `keyword_records` | Each list names its sources |
| Figures | `analytics_events`, `commerce_events`, `install_counts`, `survey_answers`, `intel_reports` | See the [event dictionary](analytics/EVENTS.md) |
| Removals | `removal_log`, `removal_log_state` | Filled by triggers, copied outside the database, applied again after a restore (M-166) |
| Running the app | `jobs`, `platform_settings`, `commercial_settings`, `platform_secrets`, `audit_events`, `schema_migrations` | `jobs` is the queue between the API and the worker. `ops_signals` and `ops_faults` (M-172) hold what each part last said about itself and what is wrong now; the server's scripts write in the first one too |

```mermaid
erDiagram
  identities ||--o{ account_memberships : "acts through"
  accounts ||--o{ account_memberships : "has members"
  accounts ||--o{ posts : owns
  accounts ||--o{ media_assets : owns
  accounts ||--o{ content_offerings : sells
  collections ||--o{ posts : groups
  places ||--o{ posts : locates
  posts ||--o{ post_media : shows
  media_assets ||--o{ post_media : "used in"
  posts ||--o{ post_attachments : offers
  content_offerings ||--o{ post_attachments : "attached as"
  content_offerings ||--o{ enquiries : "asked about"
  enquiries ||--o{ enquiry_messages : contains
  accounts ||--o| account_subscriptions : "is on a plan"
  accounts ||--o{ wallet_entries : "credit history"
  accounts ||--o{ shop_orders : places
```

The diagram shows the main links only.

## Three logins

| Login | May | Used by |
| --- | --- | --- |
| Administrator (`matlao_admin` by default) | Everything | Setting up an empty server, backups |
| `matlao_migrator` | Change the structure | The migration step of a release |
| `matlao_runtime` | Read and write rows. It cannot change staff rights, the migration history or past audit entries | The API and the worker |

In the containers, the API and worker check their own rights when they start and refuse to run with too many ([check-database-roles.mjs](../ops/check-database-roles.mjs)). Started by hand on a developer's computer, they do not. [ops/migrate-and-grant.mjs](../ops/migrate-and-grant.mjs) gives the rights again after every migration.

## Rules for a change

1. **Never edit a migration that has been applied anywhere.** Its checksum is stored, and a changed file stops the next release.
2. **Only add.** The previous version of the app must still work on the new structure, because a failed release puts the app back but not the database. To remove a column, stop using it in one release and drop it in a later one.
3. **Take the next free number from whoever coordinates the work.** Numbers have gaps (for example nothing between 0080 and 0090) because they were reserved for parallel work. Files run in name order.
4. **A new function needs a named grant** in `ops/migrate-and-grant.mjs`. Forgetting this broke lists on staging once ([L-03](retrospective/LESSONS_LEARNED.md#l-03)).
5. **A new table with personal data joins the download and the deletion** in `apps/api/src/content/account-data.ts`, in the same change ([L-16](retrospective/LESSONS_LEARNED.md#l-16)). `account-data.test.ts` fails for a table that names an account and is neither in the download nor listed with a reason (M-193). Any new text column is erased in `apps/api/src/content/erase-text.ts` or listed as kept, with the reason, in `apps/api/test/erase-text.test.ts`; that test fails otherwise (M-177).
6. **A new way to remove or hide something joins `removal_log`** (a trigger as in 0125 or 0126, and `apps/api/src/removals.ts` or `removals-hidden.ts`), or a restored backup brings it back.
7. **New money columns hold the smallest unit** (pesewas) as whole numbers, named `*_minor`, with the currency beside them. Promote and ads count in millionths (`*_micros`), because the price of one view is not a whole number of pesewas (GHS 0.025 is 2.5). Plan and data-plan invoices and the shop's orders and refunds hold decimal amounts (`numeric(12,2)`). Never mix the three in one sum.
8. **Repeating a request must be safe.** Writes that people can send twice carry a request id with a unique rule.
9. **Think about size.** No list without a limit, and an index for each new way of searching. A migration keeps its locks until its file is finished, so [scripts/check-migrations.mjs](../scripts/check-migrations.mjs) refuses a new one that builds an index on, rewrites or checks a table that already holds rows (M-194). Choose a lighter way, or say at the statement why it is quick: `-- lock-ok: <reason>`. While it runs, a migration waits 5 seconds at most for a table in use, lets everyone pass, and tries again up to 12 times before the release goes back.
10. Migrations, `database.ts` and `ops/` are owner paths: they wait for the owner's yes ([DELIVERY.md](DELIVERY.md#what-waits-for-the-owner)).
11. Run `node scripts/docs/generate-reference.mjs` so the table list follows.
12. **No temporary tables.** The migrator has no right to make them, though a test on PGlite or as a superuser passes. Try a new file with `ops/migrate-and-grant.mjs` on a real PostgreSQL (found with 0181).

## How it is tested

- Most tests build the database in memory with pglite, from the same migrations. It stays at version 0.3, which is PostgreSQL 17 like the servers; 0.6 is PostgreSQL 19 (M-194). It runs as an administrator, so it cannot find missing rights.
- CI then uses a real PostgreSQL 17: it creates the three logins, runs the migrations twice, checks the rights and runs [scripts/database-acceptance.mjs](../scripts/database-acceptance.mjs) as `matlao_runtime`.
- **Nothing tries a migration on production's data beforehand.** A release checks the settings and that there is a fresh backup, then changes the database ([own servers](PRODUCTION-SPLIT.md#4-release-and-going-back)). Before a release with new migrations, run them on a restored copy of a recent backup and record the result.

Backups and recovery: [own servers](PRODUCTION-SPLIT.md) and [when something goes wrong](knowledge/INCIDENT_AND_RECOVERY.md#the-worst-day-rebuilding) for production, [operations](OPERATIONS.md) for staging.
