# Technical decisions, looked at again

A short guide to the choices that shape Matlao: what was chosen, what else was possible, and how it looks after two weeks. Part of the [retrospective](README.md).

**This is not the decision record.** The authority, exact wording and later changes are in the append-only [decision log](../handoff/DECISIONS_LOG.md), found there by M number. Add new decisions there, never here. "Our view" is a conclusion of this review.

## Shape of the system

| Decision | Instead of | Our view now | Source |
| --- | --- | --- | --- |
| One web app, one API and one separate worker in one repository | Many services | **Keep.** Slow media and AI work stay away from page requests. Splitting would add failure points without a need shown so far | M-002 |
| AccessLobby says who a person is; Matlao decides what they may do | Trusting plans or roles sent by the browser; matching by email | **Keep.** It made a change of provider address safe, at the cost of new accounts | M-003, M-149 |
| Ordered SQL migrations that only add, never edit | Editing applied migrations; generating them | **Keep.** The older app still ran on the newer database in rehearsal. Add a check for long locks | M-007, [migrations](../../apps/api/migrations) |
| Two database roles: one to migrate, a limited one to run | One full-rights role | **Keep, and use the limited one in every test** | [role check](../../ops/check-database-roles.mjs) |
| REST only, with one combined read for a page that needs many | GraphQL; many small reads | **Keep.** Simple to cache, limit and test. Requests fell from 15 to 8 on the feed | M-111 |
| No preview mode | Two ways to draw each page | **Keep.** Use sample data on staging instead | M-016, M-082 |

## Files and pictures

| Decision | Instead of | Our view now | Source |
| --- | --- | --- | --- |
| Private originals in Backblaze B2 | A public bucket | **Keep** | M-004 |
| Public copies in Cloudflare R2 at addresses that never change | A signed link for each view; a copy on disk | **Keep.** Should have been the first design: public pictures were always meant to be cached | M-059, M-118 |
| Two picture sizes and a data saver | Many sizes from the start | **Good enough for the pilot.** Add sizes when real use shows the need | M-031 |

## Shop and payments

| Decision | Instead of | Our view now | Source |
| --- | --- | --- | --- |
| Shop on CETECH's Medusa, run by its own team | WooCommerce; selling straight from ERPNext; a marketplace inside Matlao | **Keep.** The move out of this repository was right. Starting there would have been better | M-057, M-117, M-122 |
| One payment for the whole bag, with owner and source kept on each line | A checkout for each company | **Keep.** The tags are what makes a later marketplace possible | M-124 |
| Upstream decides what may be sold; Matlao can only hide | Two places that can switch a product on | **Keep** | M-130 |
| For manual Mobile Money orders only captured money counts as paid, and the database refuses anything else. Paystack orders in connected shops still accept "authorised" or "captured" from Medusa | Trusting the state "authorised" | **Keep** | M-151 |
| Matlao is the only plan scheduler; the payment service is replaceable | Subscriptions held by the payment service | **Keep.** It survived two changes of provider | M-052, M-119, M-150 |
| Plans paid through Medusa | Paystack directly | **Too early to judge.** One place for money is simpler for the books; it also makes Medusa a dependency of plans. Keep the Paystack route until it has passed | M-150 |
| Prepaid promotion with counted views and a ledger; no separate ad server | Revive or another ad server | **Keep.** One set of money records | M-058, M-125, M-132 |
| The wallet is closed credit | Balances that can be paid out | **Keep** until a lawyer advises otherwise | M-100 |

## Running and delivering

| Decision | Instead of | Our view now | Source |
| --- | --- | --- | --- |
| Staging releases the newest passing `main` by itself, after a backup | Releases by hand | **Keep, and add alerts** | M-038, M-039 |
| Production only on the owner's typed approval of one commit | Automatic production releases | **Keep** through the pilot | M-139 |
| Agents merge after checks and a second review, except money, sign-in, migrations and delivery | The owner approves everything, or nothing | **Right idea, not fully switched on.** The GitHub rules that enforce it are not applied, and auto-merge is off | M-138, [delivery](../DELIVERY.md) |
| Production on an existing shared server, as a separate project | A new server | **Fine for a pilot.** It ties Matlao's maintenance to other apps, as the launch showed | M-121 |
| Matlao's own event record, with small tools around it | A large analytics stack | **Keep.** Start with questions somebody will act on | M-125, M-128 |

## Working method

| Decision | Instead of | Our view now | Source |
| --- | --- | --- | --- |
| The repository is the only shared memory | Notes in each AI tool | **Keep the idea, change the form.** Two files of about 630 KB are too much to read and conflict often | M-001, M-010 |
| The decision log is append-only, checked by CI | Editing old entries | **Keep append-only, but one file per decision** | M-009, M-141 |
| Public repository | Private | **The owner's choice.** It needs scanning at every push | M-141 |
| One permanent standard for experience, with a gate and a no-worse check | Reviewing by taste | **Keep.** It needs browser tests and real people behind it | M-136, M-140 |

## Decisions that were reversed

These cost the most, so they teach the most.

| From | To | What would have avoided it |
| --- | --- | --- |
| Preview mode kept (M-003) | Removed (M-016) | Deciding at the start what the prototype was for |
| WooCommerce for plans (M-052), then Paystack (M-119) | Medusa (M-150) | One picture of all money across the companies |
| One checkout for each company (M-117) | One checkout (M-124) | A buyer's story with a mixed bag |
| Letting others promote my posts: on (M-058), then off (M-091) | On again (M-148) | Agreeing the reason for a default, not only its value |
| Promotion refunds (M-058, M-099) | Wallet credit rules (M-100) | Worked examples of a cancelled campaign |
| Two or more pages for people | One page ([PR 235](https://github.com/WB-DevWorld/ContentDomains/pull/235)) | One list of pages from the beginning |

## Still open

| Question | What it holds up |
| --- | --- |
| Who bears a refund when a payment was split with a seller | Bookings with real money (M-133) |
| How payments outside Ghana are taken | Members abroad (M-129) |
| How long original uploads are kept | Storage cost |
| Whether AI-written articles are marked for search engines | Search plan |
| When and how subjects other than hair open | The content domains branch (M-110) |

Some numbers are used in notes without a log entry of their own: M-112 to M-115 were kept for research on brands, the commerce choice, capacity and lessons from other platforms. Their outcomes are in M-116, M-117 and the threads.
