# Project history

Matlao from its first plans on 7 December 2026 to 1 January 2027. Part of the [retrospective](README.md). Dates are UTC, which is also Ghana time. Pull requests hold the full evidence for each change; decision numbers (M-) are in the [decision log](../handoff/DECISIONS_LOG.md).

## The project in one minute

Matlao is a social web app where people discover looks, hear the creator explain them, and find local services and products. Hair is the first subject. Members sign in through AccessLobby. The shop sells products held in CETECH's Medusa. The app is a TypeScript monorepo: a Next.js web app, a NestJS API with a separate worker, and PostgreSQL.

| Measure at `4c40f91` | Value |
| --- | --- |
| Commits on `main` | 716, of which 485 on 12 and 13 December |
| Pull requests | 277: 257 merged, 14 closed without merging, 6 open |
| Database migrations | 98 files, up to `0119` |
| API source | 168 files, about 31,900 lines |
| Web source | 340 files, about 33,700 lines, of which about 9,300 are CSS |
| Tests | 71 files for the API, 73 for the web app. No browser journey tests |

## Timeline

| Date | What happened |
| --- | --- |
| 7–8 Dec | Plans, a review of code that could be reused, and prototypes up to v6, made with other AI tools ([below](#0-before-the-repository-79-dec)) |
| 9 Dec | Prototypes v7 to v10. Repository started. Connected foundation, staging and the first real sign-in ([record](../STAGING-SETUP-RECORD-2026-12-09.md)) |
| 10 Dec | First published post, a recovery drill, the social feed repaired ([record](../V10-SOCIAL-REPAIR-2026-12-10.md)) |
| 11 Dec | Shared memory rules (M-001), Cursor's audit, a takeover review, preview mode removed (M-016), moderation, staff-managed accounts and AI articles started |
| 12 Dec | Nineteen stacked pull requests merged ([PR 1](https://github.com/WB-DevWorld/ContentDomains/pull/1) to [PR 19](https://github.com/WB-DevWorld/ContentDomains/pull/19)). First staging release of `main`. Staging then releases itself ([PR 37](https://github.com/WB-DevWorld/ContentDomains/pull/37)). Plans, the first shop, app install, notifications |
| 13 Dec | Invites, legal drafts, write limits, Promote, places, rankings, wallet. Staging clicked through page by page for the first time |
| 14 Dec | Fewer requests per page (M-111), capacity work (M-116), the Medusa shop started and running on staging the same evening (M-117) |
| 15 Dec | First simulated Matlao order through Medusa |
| 16 Dec | Photos stop showing on staging because of a storage provider's daily limit |
| 18 Dec | Medusa moves to its own repository (M-122). Public photos from Cloudflare R2 (M-118). Paystack for plans (M-119). Two paid test-card orders on staging. matlao.com opens by invitation the same evening, after the owner asked why it could not start that day (M-121) |
| 19 Dec | Read-only audit of all connected commerce systems. Production runs `84a21e7` ([PR 202](https://github.com/WB-DevWorld/ContentDomains/pull/202)) |
| 20–21 Dec | One checkout (M-124), analytics, currencies, ads, bookings, surveys, data plans, the permanent quality standard (M-136), a second takeover review and the delivery rules (M-138 to M-141) |
| 22 Dec | Shop order gaps closed (M-143), shop pages redesigned (M-144), a list of 95 features worked through (M-146), Promote redesigned (M-148) |
| 23 Dec | AccessLobby contracts (M-149), plans through Medusa (M-150), delivery choices and manual Mobile Money (M-151), policies in force (M-152), clearer sign-in links and pages (M-153, M-154), staging releases repaired ([PR 270](https://github.com/WB-DevWorld/ContentDomains/pull/270)) |

**Where it stood at the end of 23 December.** matlao.com ran `84a21e7`, by invitation, with the shop empty and payments off. The release then planned, `517dcdc`, was waiting for a signed-in check on staging and the owner's typed approval, and the shop for new Medusa servers and a full test order. For today see [issue 264](https://github.com/WB-DevWorld/ContentDomains/issues/264).

### Test orders that did work

These passed on **earlier** versions. They show that the design works, not that the launch versions do.

| Date | What went through |
| --- | --- |
| 15 Dec | A simulated Matlao order reached Medusa and its stock went down by one |
| 18 Dec | Two orders paid with Paystack's test card. The first said "Waiting for payment" until a button was pressed, which led to [PR 199](https://github.com/WB-DevWorld/ContentDomains/pull/199) and [PR 200](https://github.com/WB-DevWorld/ContentDomains/pull/200) |
| 19 Dec | A plan paid directly through Paystack with a test card |
| 21 Dec | One order with goods from different owners became one Sales Order in ERPNext |

## The main pieces of work

Each entry says what was done and why, how, where, what went wrong and how it was settled, the result, and what is left.

### 0. Before the repository (7–9 Dec)

- **What and why.** The idea came from a recorded talk about a hair app: photos first, a spoken explanation, and local providers under each look. Hairdressers and barbers had been asked and wanted it.
- **Approach.** On 7 December a delivery plan set a first release for 17 December, and a register listed what could be reused from 13 repositories. Ten prototype versions followed in three days, together with reviews of design, media storage, subjects beyond hair, and WooCommerce access.
- **Challenges.** The first look felt like a blog or a directory; the owner wanted a social app. v8 changed the approved colours and came too close to one well-known app, v9 felt like a directory again, and v10 returned to the earlier mark and colours. The prototypes kept everything in one browser, so shared use could not be tested.
- **Result.** v10 became the design reference (M-005). The rules on narration, plans, places and refunds date from these days.
- **Left.** The 8 December review advised proving one real journey first. That advice was not tracked ([L-28](LESSONS_LEARNED.md#l-28)).
- **Better next time.** Move to a small connected version after the third or fourth prototype.

### 1. Foundation: sign-in, publishing and review (9–12 Dec)

- **What and why.** Replace a browser-only prototype with real accounts, private media, publishing and review ([PR 1](https://github.com/WB-DevWorld/ContentDomains/pull/1), M-002 to M-008).
- **Approach.** One application with a separate worker for slow media work, not many services. AccessLobby says who a person is; Matlao decides what they may do.
- **Where.** `apps/api/src/auth`, `apps/api/src/content`, `apps/api/src/media.ts`, `apps/api/src/worker.ts`, `apps/web/src/features/connected`.
- **Challenges and how they were settled.** Drafts were wrongly shown as conflicting, and a stale tab could bring back a deleted draft: fixed in `570ff00` and `20c6bb8`. A review found that private narration could leak when a recording was reused: each narration now belongs to one post (M-015, [PR 2](https://github.com/WB-DevWorld/ContentDomains/pull/2)).
- **Result.** The base of everything after it. It merged only on 12 December, after 18 more pull requests had been built on top.
- **Left.** Several checks between two different people were never recorded.
- **Better next time.** Merge the foundation early and stack less.

### 2. Shared memory and handoffs (11 Dec onward)

- **What and why.** Several AI tools worked on the project and none could see the others' conversations. The repository became the only shared memory (M-001, M-009, M-010).
- **Approach.** Four files to read in order, an append-only decision log, a status file, and a check that refuses changes without a status update.
- **Where.** [AGENTS.md](../../AGENTS.md), [docs/handoff](../handoff/README.md), `docs/handoff/check-memory.mjs`.
- **Challenges.** Parallel work kept colliding on decision and migration numbers and on the end of the same files. A coordinator began to hand out numbers, which reduced collisions but did not end them.
- **Result.** New agents can pick up the work, and reasons survive. The cost is size: the two living files are about 630 KB together.
- **Left.** 109 status rows still say "In review" although only 6 pull requests are open.
- **Better next time.** One file per decision, and a status page of one screen. See [recommendation R-05](RECOMMENDATIONS.md#r-05).

### 3. Preview mode removed, v10 matched (11–14 Dec)

- **What and why.** The app had two ways to draw everything: a browser-only preview and the real one. The owner chose one (M-016). The v10 prototype stayed as the design reference (M-005, M-054, M-055).
- **Approach.** [PR 3](https://github.com/WB-DevWorld/ContentDomains/pull/3) removed about 24,000 lines. Then the prototype and staging were compared, first page by page, then feature by feature ([parity report](../design/02-V10-STAGING-PARITY.md), [recheck](../design/06-V10-PARITY-RECHECK-2026-12-12.md)).
- **Challenges.** The first comparison left out features the agent assumed were off on purpose. A deeper one of 145 features found about 60% present. The first click-through of staging, after about 100 merged pull requests, found 1 serious, 10 medium and about 15 small faults that the tests had not.
- **Result.** Most v10 pages exist on real data. Design rules and tokens are written down ([design system](../design/03-DESIGN-SYSTEM.md)).
- **Left.** 495 hard-coded colours outside the tokens (EA-010) and unused old styles (EA-012).

### 4. Moderation, staff accounts and AI articles (11–13 Dec)

- **What and why.** Posts need checking, new members need content to look at, and each post should have a useful article (M-018 to M-032).
- **Approach.** Posts go live before their article. AI writing is recorded as the AI's. Staff can run "curated" accounts with every switch recorded. One moderation system covers posts, products, comments and profiles.
- **Where.** `apps/api/src/admin`, `apps/api/src/enrichment`, [PR 5](https://github.com/WB-DevWorld/ContentDomains/pull/5) to [PR 19](https://github.com/WB-DevWorld/ContentDomains/pull/19).
- **Challenges.** An article could take longer than the worker's hold on the job, so it could run and be paid for twice: the hold is now renewed while the job runs (M-071, [PR 94](https://github.com/WB-DevWorld/ContentDomains/pull/94)). A proposal for one moderation contract across all apps was accepted only in part (M-036, [PR 32](https://github.com/WB-DevWorld/ContentDomains/pull/32)).
- **Result.** Merged, with the AI keys and budgets managed in Admin ([PR 47](https://github.com/WB-DevWorld/ContentDomains/pull/47), M-032 and M-046).
- **Left.** The article writer's instructions are written for hair only.

### 5. Staying signed in and identity (12–23 Dec)

- **What and why.** Members were signed out after a few minutes. The aim is up to 30 days, with a password check for sensitive actions (M-044, M-045, M-048, M-049, M-051).
- **Where.** `apps/api/src/auth`, `apps/web/src/features/connected/session.tsx`, [sign-in notes](../../apps/api/src/auth/README.md).
- **Challenges.** A renewed token issued in the next second ended the session ([PR 48](https://github.com/WB-DevWorld/ContentDomains/pull/48)). The app's service worker sent sign-in requests twice ([PR 125](https://github.com/WB-DevWorld/ContentDomains/pull/125)). Changing an email address could lock a person out ([PR 164](https://github.com/WB-DevWorld/ContentDomains/pull/164)). Staging's move to a new AccessLobby address meant every person got a new, empty account, because people are matched by issuer and subject, never by email ([plan](../ACCESSLOBBY-NEW-STAGING-SWITCH.md), [PR 188](https://github.com/WB-DevWorld/ContentDomains/pull/188)).
- **Result.** Long sign-ins work on staging. On production they stay off until AccessLobby's side is ready.
- **Left.** The new refusal messages, organisation choice ([PR 260](https://github.com/WB-DevWorld/ContentDomains/pull/260)) and suspension ([PR 262](https://github.com/WB-DevWorld/ContentDomains/pull/262)) have not been tried with a real case.

### 6. Releases, backups and production (12–23 Dec)

- **What and why.** Releases by hand from one computer were slow and depended on the owner (M-038, M-039, M-121).
- **Approach.** The staging server releases the newest passing `main` by itself, after a backup. Production is released only on the owner's typed approval (M-139).
- **Where.** `scripts/deploy-staging.sh`, `scripts/deploy-production.sh`, `ops/systemd`, [production runbook](../PRODUCTION-RUNBOOK.md), [delivery](../DELIVERY.md).
- **Challenges.** The first release broke every staff page ([PR 36](https://github.com/WB-DevWorld/ContentDomains/pull/36)). A failing release retried every five minutes ([PR 41](https://github.com/WB-DevWorld/ContentDomains/pull/41)). Merges in quick succession cancelled each other's releases ([PR 140](https://github.com/WB-DevWorld/ContentDomains/pull/140), [PR 166](https://github.com/WB-DevWorld/ContentDomains/pull/166)). On 23 December releases stopped because `ls | head -1` failed once there were 188 backups, and the disk was almost full ([PR 270](https://github.com/WB-DevWorld/ContentDomains/pull/270)).
- **Result.** The gap during a release went from about 16 seconds to about half a second. matlao.com opened on 18 December.
- **Left.** Staging builds from source while production uses finished images. Nobody is alerted when a release or a backup fails.

### 7. Plans and their payments (12–23 Dec)

- **What and why.** Paid plans, with every number editable by staff (M-050, M-052).
- **Approach.** Matlao alone decides when a plan starts and ends. The payment service can be changed by a setting.
- **Where.** `apps/api/src/billing`, guides for [WooCommerce](../BILLING-WOOCOMMERCE.md), [Paystack](../BILLING-PAYSTACK.md) and [Medusa](../BILLING-MEDUSA.md).
- **Challenges.** The route changed twice: WooCommerce, then Paystack (M-119), then Medusa (M-150). Only the adapter changed each time. A Mobile Money renewal paid after its due date got stuck ([PR 95](https://github.com/WB-DevWorld/ContentDomains/pull/95)). A test payment could have started a real plan ([PR 275](https://github.com/WB-DevWorld/ContentDomains/pull/275), fixed on 24 December).
- **Result.** Paystack with a test card passed from checkout to an active plan on staging on 19 December. The Medusa route is merged and switched off.
- **Left.** No plan has been paid through Medusa on staging. Cards do not renew by themselves.

### 8. The shop and Medusa (12–23 Dec)

- **What and why.** Sell the owner's products inside Matlao, with orders, stock and accounts in the business systems.
- **Approach.** First WooCommerce (M-057). On 14 December three designs were recommended one after another within about two hours, as more needs came out. The last was Medusa (M-117). It was built that evening. On 18 December it moved to CETECH's own repository with its Git history and a written contract (M-122, [PR 194](https://github.com/WB-DevWorld/ContentDomains/pull/194)).
- **Where.** `apps/api/src/shop`, `apps/web/src/features/connected/Shop*.tsx`, [Medusa notes](../commerce/MEDUSA.md).
- **Challenges.** One checkout per company became one checkout for the whole bag (M-124), and the first version of that lost the tag saying who owns each product, until the owner corrected it ([PR 212](https://github.com/WB-DevWorld/ContentDomains/pull/212)). Orders lacked a phone number, late payments were not noticed and there was no refund step ([PR 247](https://github.com/WB-DevWorld/ContentDomains/pull/247)). A payment webhook address with a stray dot left a paid order "waiting for payment". One slow store delayed the whole shop by 15 to 18 seconds ([PR 272](https://github.com/WB-DevWorld/ContentDomains/pull/272)).
- **Result.** The shop, bag, three-step checkout, delivery choices, saved products and reviews are merged. Signed out, they were seen working on staging.
- **Left.** A signed-in order with real test money on the launch versions. Product descriptions showed code marks until [PR 277](https://github.com/WB-DevWorld/ContentDomains/pull/277) (24 December).

### 9. Promote, wallet and ads (13–23 Dec)

- **What and why.** Members pay to show a post to more people; businesses sponsor pages (M-058, M-100, M-132).
- **Approach.** One campaign system with prepaid budgets, counted views and a ledger. No money is refunded once delivery has happened (M-099).
- **Where.** `apps/api/src/promotions`, `apps/api/src/wallet`, [rules](../commerce/PROMOTIONS.md), [wallet](../commerce/WALLET.md).
- **Challenges.** The page grew to about nine phone screens with 76 controls, and was rebuilt as three short steps (M-148, [PR 256](https://github.com/WB-DevWorld/ContentDomains/pull/256)). "Let others promote my posts" changed from on to off to on (M-091, M-148). Research found that a wallet which pays out cash may need a licence, so it stays closed credit.
- **Left.** The booking of a sponsorship does not yet compare the price shown with the price charged on the server (EA-078).

### 10. Places (13–14 Dec, 21 Dec)

- **What and why.** Members could not finish a post when their area was missing.
- **Approach.** [PR 126](https://github.com/WB-DevWorld/ContentDomains/pull/126) added about 1,740 checked places and let people post with a new place. The owner then pointed out that an earlier decision asked for a full, regularly updated import. [PR 134](https://github.com/WB-DevWorld/ContentDomains/pull/134) added it, with staff approval of each update.
- **Challenges.** The import made second copies of 50 existing places. A new staff tool for duplicates showed the fault, and [PR 160](https://github.com/WB-DevWorld/ContentDomains/pull/160) fixed the cause and cleaned up.
- **Result.** Checked on staging on 13 December: 16,206 places in Ghana and 61,413 in Nigeria.
- **Better next time.** Read every source for a decision before building.

### 11. Rankings and more subjects (12–19 Dec)

- **What and why.** Sourced lists of popular styles per country, and later more subjects than hair (M-034, M-096, M-103, M-110).
- **Where.** `apps/web/src/features/connected/PublicRankings.tsx`, `apps/api/src/content/content-domains.ts`.
- **Challenges.** The page was redesigned ([PR 132](https://github.com/WB-DevWorld/ContentDomains/pull/132)), then again for more than 100 countries ([PR 156](https://github.com/WB-DevWorld/ContentDomains/pull/156)), when the owner asked about scale. A hidden limit would have dropped lists after 200.
- **Result.** The page and staff tools work with sample lists.
- **Left.** No real list has been researched and published. Brand rankings and the 2027 rankings are designs only. Only hair can be switched on. An extension branch, `feat/content-domains-extension`, waits for the owner.

### 12. Studio, recordings and photos (12–18 Dec)

- **What and why.** Make posting work on ordinary phones.
- **Where.** `Studio.tsx`, `NarrationRecorder.tsx`, `LiveCamera.tsx` in `apps/web/src/features/connected`, `apps/api/src/media-policy.ts`.
- **Challenges.** Recordings made in the app failed because the browser's file had no length ([PR 135](https://github.com/WB-DevWorld/ContentDomains/pull/135)). Voice memos from iPhones were refused ([PR 96](https://github.com/WB-DevWorld/ContentDomains/pull/96)). The camera was blocked by our own site setting ([PR 114](https://github.com/WB-DevWorld/ContentDomains/pull/114)).
- **Better next time.** All three were found by using the real page. Keep sample files from real phones in the tests.

### 13. Photo storage and delivery (13–18 Dec)

- **What and why.** Every photo view asked the API for a new private link, so nothing could be cached. On 16 December the storage provider's daily limit blanked staging.
- **Approach.** First a copy on disk ([PR 189](https://github.com/WB-DevWorld/ContentDomains/pull/189)), then public copies on Cloudflare R2 at addresses that never change (M-118, [PR 193](https://github.com/WB-DevWorld/ContentDomains/pull/193)). Private files stay private.
- **Challenges.** The first R2 version made the API use all its processor time ([PR 196](https://github.com/WB-DevWorld/ContentDomains/pull/196)), and the worker repeated finished checks ([PR 198](https://github.com/WB-DevWorld/ContentDomains/pull/198)). [PR 189](https://github.com/WB-DevWorld/ContentDomains/pull/189) waited two days for a merge that had already been allowed.
- **Left.** More photo sizes, cost watching, and a rule for how long originals are kept.

### 14. Speed and size (14 Dec)

- **What and why.** Pages loaded their data twice, and nobody knew how many people the system could carry.
- **Approach.** Requests were counted on staging before and after (M-111, [PR 175](https://github.com/WB-DevWorld/ContentDomains/pull/175) to [PR 179](https://github.com/WB-DevWorld/ContentDomains/pull/179)). Then a local copy was filled with 1 million posts and 100,000 members (M-116, [PR 180](https://github.com/WB-DevWorld/ContentDomains/pull/180)).
- **Result.**

| Page | Requests before → after | Rounds before → after |
| --- | --- | --- |
| Feed | 15 → 8 | 3 → 1 |
| Post | 14 → 6 | 4 → 2 |

  Feed opens went from 4 to 72 a second on the local copy. Search had hit a 15-second limit; afterwards rare words took about 10 ms and common ones about half a second.
- **Left.** These capacity figures are from a local copy, not from production.

### 15. Installs, notices, invitations and email (12–18 Dec)

- **What.** App install (M-053), notices (M-061, M-086), invite codes and a waitlist (M-066, M-090, M-104), and email (M-120).
- **Challenges.** The staging access wall broke install and notices ([PR 146](https://github.com/WB-DevWorld/ContentDomains/pull/146)). The waitlist existed before Matlao could send any email ([PR 157](https://github.com/WB-DevWorld/ContentDomains/pull/157)). New servers often block normal mail ports, so mail goes through the provider's web address ([PR 197](https://github.com/WB-DevWorld/ContentDomains/pull/197)).
- **Left.** Nobody has checked a real waitlist email from start to finish.

### 16. Safety, privacy and policies (12–23 Dec)

- **What.** Reporting and blocking ([PR 75](https://github.com/WB-DevWorld/ContentDomains/pull/75)), download and deletion of an account (M-063), write limits (M-065), a browser security policy (M-085), returns and trust policies (M-147, M-152), a repository safe to be public (M-141).
- **Challenges.** Deletion and download missed tables that were added later ([PR 240](https://github.com/WB-DevWorld/ContentDomains/pull/240)). Handoff notes had published operational details; they were removed from the current files, but Git history keeps them ([security](../SECURITY.md)).
- **Left.** The owner decided on 23 December not to wait for a lawyer before using the policies (M-152). A review afterwards is still our advice.

### 17. Staff pages (12–14 Dec)

- **What and why.** 21 tabs in one long row were hard to use. They became six groups by job, with waiting work first ([admin doctrine](../design/07-ADMIN-DOCTRINE.md), M-101, [PR 154](https://github.com/WB-DevWorld/ContentDomains/pull/154), [PR 167](https://github.com/WB-DevWorld/ContentDomains/pull/167)).
- **Challenges.** The scrolling tab row ([PR 145](https://github.com/WB-DevWorld/ContentDomains/pull/145)) was built about half an hour before the grouped menu made most of it unnecessary here. Rankings still uses it.
- **Left.** Some staff text still shows decision numbers (EA-103).

### 18. New income features (21 Dec)

- **What.** Analytics and paid Insights (M-125), worldwide countries and currencies (M-129), a business ladder (M-131), bookings (M-133), surveys (M-134) and data plans (M-135), mostly in one day and by parallel threads.
- **Challenges.** Booking fee rules changed about four times in the afternoon after the first version was built ([PR 221](https://github.com/WB-DevWorld/ContentDomains/pull/221), [PR 227](https://github.com/WB-DevWorld/ContentDomains/pull/227)). A new database function that the app's role could not run made every post list fail on staging ([PR 224](https://github.com/WB-DevWorld/ContentDomains/pull/224)). Matlao's own error tracking was added and removed the same day, because the owner already ran one ([PR 209](https://github.com/WB-DevWorld/ContentDomains/pull/209), [PR 213](https://github.com/WB-DevWorld/ContentDomains/pull/213)).
- **Result.** Merged, tested by code.
- **Left.** The data plans describe reports that do not exist yet; their checkout is closed. None of these was used from start to finish by a signed-in person on staging, as far as the records show.

### 19. The quality standard (21–22 Dec)

- **What and why.** The owner made one standard of ease, care and trust permanent for every app (M-136, M-140).
- **Approach.** Ten questions in each pull request, a check that no file may get worse, an [experience audit](../quality/EXPERIENCE-AUDIT.md) and a second reviewer.
- **Challenges.** The first check only counted ticked boxes. [PR 230](https://github.com/WB-DevWorld/ContentDomains/pull/230) claimed to cover all 34 requirements when 4 were missing; the later review corrected it.
- **Left.** Browser tests, a screen-reader check, and watching a real first-time person.

### 20. Finishing what was started (22–23 Dec)

- **What and why.** A list of 95 features showed that 58 were complete. The count reached 69 (M-146, [PR 252](https://github.com/WB-DevWorld/ContentDomains/pull/252) to [PR 259](https://github.com/WB-DevWorld/ContentDomains/pull/259)).
- **Approach.** Work in small sets, then check staging, then update the list.
- **Challenges.** [PR 252](https://github.com/WB-DevWorld/ContentDomains/pull/252) merged before its last two checks had finished. Staging silently did not take [PR 253](https://github.com/WB-DevWorld/ContentDomains/pull/253) until someone looked.
- **Left.** Of the other 26: 7 have a missing part, 12 need a real test and 7 were not on staging.

### 21. Getting ready for launch (23 Dec)

- **What and why.** Five teams have to release in the right order.
- **Approach.** Each team keeps a public status page and says what it needs from the others. Clock times were dropped for an order of steps. A rehearsal took a copy of production's database version through all the new migrations.
- **Challenges.** Merges while others waited could force their branches to take in `main`, which needed new approvals. For that evening nothing was merged to `main`; the hold ended early on 24 December.
- **Left.** The release itself, and everything in the [live status](https://github.com/WB-DevWorld/ContentDomains/issues/264).

### 22. The night and day before launch (24 Dec)

- **What and why.** Finish what waited, so that the launch version could be fixed.
- **Released.** matlao.com moved from `84a21e7` to `27e41a1` at 13:23 UTC, on the owner's typed approval, after their staging sign-in worked and renewed. The number of migrations went from 68 to 98. Payments stayed off.
- **Done, all merged to `main`.** The first four are in the release, the rest were on staging only when this was written. Link-only posts that people with the link can take part in ([PR 273](https://github.com/WB-DevWorld/ContentDomains/pull/273)), plans that start only on real money in live mode ([PR 275](https://github.com/WB-DevWorld/ContentDomains/pull/275)), clean product descriptions ([PR 277](https://github.com/WB-DevWorld/ContentDomains/pull/277)), bag amounts taken from Medusa ([PR 281](https://github.com/WB-DevWorld/ContentDomains/pull/281)), shorter Help and a wallet tick tied to one amount ([PR 284](https://github.com/WB-DevWorld/ContentDomains/pull/284), [PR 286](https://github.com/WB-DevWorld/ContentDomains/pull/286)), and reports made only from real numbers ([PR 285](https://github.com/WB-DevWorld/ContentDomains/pull/285), [PR 287](https://github.com/WB-DevWorld/ContentDomains/pull/287)).
- **Built but switched off.** Prices in dollars and the seller's name ([PR 280](https://github.com/WB-DevWorld/ContentDomains/pull/280), [PR 283](https://github.com/WB-DevWorld/ContentDomains/pull/283), [PR 288](https://github.com/WB-DevWorld/ContentDomains/pull/288), M-157) and extra team seats ([PR 282](https://github.com/WB-DevWorld/ContentDomains/pull/282), M-156).
- **Knowledge.** The retrospective ([PR 279](https://github.com/WB-DevWorld/ContentDomains/pull/279)) and this knowledge base ([PR 289](https://github.com/WB-DevWorld/ContentDomains/pull/289), [PR 290](https://github.com/WB-DevWorld/ContentDomains/pull/290), M-159).
- **Proved later that day.** The owner signed in on matlao.com. One order on staging, with bus delivery and paid by card on Paystack's test page, went through Matlao, Medusa and ERPNext, where it was read in by hand.
- **Left.** Next-day delivery, Mobile Money and plans in a practice order, and opening payments.

### 23. An outage, an audit and the first roadmap package (24–25 Dec)

- **What and why.** The shared staging server lost its containers on the evening of 24 December, and a full audit asked what still stood between Matlao and a member who finds a stylist nearby.
- **Outage.** staging.matlao.com was down from about 20:01 to 20:25 UTC. matlao.com runs elsewhere and was not touched ([L-40](LESSONS_LEARNED.md#l-40)).
- **Audit.** It confirmed two serious faults: two clients could pay for the same time, and "braider osu" found nothing. The owner asked for both to be repaired at once ([PR 307](https://github.com/WB-DevWorld/ContentDomains/pull/307), [PR 310](https://github.com/WB-DevWorld/ContentDomains/pull/310)). Then the owner approved the main part of the roadmap for staging.
- **Merged, on staging only.** Product facts, the AI mark on photos, containers that come back, shared visit counting (switched off) ([PR 299](https://github.com/WB-DevWorld/ContentDomains/pull/299)); the reason when Mobile Money is refused ([PR 308](https://github.com/WB-DevWorld/ContentDomains/pull/308)); removals kept after a restore ([PR 301](https://github.com/WB-DevWorld/ContentDomains/pull/301)); bookings by the hour with teams, everyday search, "Ask for this look" and quicker posting ([PR 322](https://github.com/WB-DevWorld/ContentDomains/pull/322)).
- **Learning between teams.** Twelve repositories were read, and [what Matlao takes from them](FROM_OTHER_TEAMS.md) has its own page.
- **Left.** Signed-in checks of the new package on staging, and the open pull requests for places, alerts, erasing text, journeys and public pages.

### 24. The roadmap reaches staging, and the merge rules hold (25–26 Dec)

- **What and why.** Bring the approved part of the roadmap to staging, and find what blocks the first real sale.
- **Merged, on staging only.** Public pages that open with their content, and five browser journeys ([PR 324](https://github.com/WB-DevWorld/ContentDomains/pull/324)); places worldwide, WhatsApp after an order, closed days, erased text, alerts and a rehearsed recovery ([PR 328](https://github.com/WB-DevWorld/ContentDomains/pull/328)); chosen product words and pictures, faster photos, reminders and asking the shop ([PR 334](https://github.com/WB-DevWorld/ContentDomains/pull/334)); requests to purchasing, still switched off, and shop pages that don't wait for a silent store ([PR 336](https://github.com/WB-DevWorld/ContentDomains/pull/336)); removing a wrong upload where the post is made ([PR 340](https://github.com/WB-DevWorld/ContentDomains/pull/340)).
- **Approved for the night of 26 December.** Release 6 ([PR 337](https://github.com/WB-DevWorld/ContentDomains/pull/337)): guided pages for the shop's staff, the real delivery day before paying, sold out while paying, storage given back.
- **Rules.** GitHub enforces the merge rules since 26 December, 19:04 UTC, and scans for secrets.
- **Challenges.** One shared server for nine teams, with a limit on builds each day ([L-50](LESSONS_LEARNED.md#l-50)). A connected shop that stayed silent ([L-45](LESSONS_LEARNED.md#l-45)).
- **Learning between teams.** All teams now write on one noticeboard, and lessons of ours were taken over elsewhere for the first time that we know of ([list](FROM_OTHER_TEAMS.md#what-others-took-from-matlao)).
- **Left.** matlao.com is still at `27e41a1` with payments off. Practice orders signed in, a named person for alerts, and a new member's sign-up with a real confirmation email. The two faults that other teams' lessons showed here are repaired in source (M-188).

### 25. The January launch is prepared, and matlao.com moves (27–29 Dec)

- **What and why.** On 28 December the owner asked for everything that the January launch needs, and decided to open in all of Ghana at once.
- **Released to matlao.com.** `d4d79da` on 27 December, then `753f9af` on 29 December at 18:56 UTC, both on the owner's typed approval ([releases](../knowledge/RELEASES.md)). Shop and payments stay closed there.
- **Merged.** Every plan change is shown and confirmed first ([PR 346](https://github.com/WB-DevWorld/ContentDomains/pull/346)). Release 8 ([PR 363](https://github.com/WB-DevWorld/ContentDomains/pull/363)): a sold time can be moved when both sides agree, reviews after a visit, the maker's page to share, three plans first, faster lists and search, tighter limits after a security review, staff guides, invitations that say whether an email left. Release 9 ([PR 368](https://github.com/WB-DevWorld/ContentDomains/pull/368)): the servers for matlao.com, safer database connections and restores, and the last minute to order.
- **Moved.** matlao.com runs on three servers of its own, the work split for speed, with an hourly backup elsewhere. A design with spare copies that take over by themselves was built, rehearsed and dropped the same day, because the owner chose speed and accepted downtime (M-217, [PR 374](https://github.com/WB-DevWorld/ContentDomains/pull/374)).
- **Challenges.** Fourteen finished changes had to be joined for release 8, and the joining itself needed repairs (M-191). A person's text could reach the log of a failed restore ([L-57](LESSONS_LEARNED.md#l-57)).
- **Learning between teams.** DonLoft, AccessLobby and CashNarra repaired faults of their own after lessons that Matlao had passed on or added to ([list](FROM_OTHER_TEAMS.md#what-others-took-from-matlao)).
- **Left.** Practice orders and paid bookings signed in, two test accounts on staging, a named person for alerts, the first real content, and the date on which the shop opens.

### 26. Staff try staging, the pages get faster, and four countries are decided (30 Dec – 1 Jan)

- **What and why.** With matlao.com unchanged at `753f9af`, the days went into what people meet on staging before the opening.
- **On staging.** Releases 10 and 11 on 30 December: larger text, hiding the shop by country, photos and voice notes on phones ([PR 372](https://github.com/WB-DevWorld/ContentDomains/pull/372), [PR 376](https://github.com/WB-DevWorld/ContentDomains/pull/376)). On 31 December the repairs after the first staff test together with services in posts and a check before deletions ([PR 378](https://github.com/WB-DevWorld/ContentDomains/pull/378)), the booking fee of 7% above GHS 1,000 ([PR 385](https://github.com/WB-DevWorld/ContentDomains/pull/385)), and the repairs after the second test with faster pages ([PR 389](https://github.com/WB-DevWorld/ContentDomains/pull/389)). On 1 January the confirmed names of Accra places, corrected transcripts and faster profiles ([PR 393](https://github.com/WB-DevWorld/ContentDomains/pull/393)).
- **Tested by people.** Four of the staff without a guide on 30 December: 44 points, 40 of them repaired the next day ([L-64](LESSONS_LEARNED.md#l-64)). A second round on 31 December: about 34 points worked; most of the others were repaired the same evening, and a few were left on purpose or not built (M-231).
- **Measured.** Main content on a slow phone, on staging: home 1.8 seconds, Explore 1.7, a post 1.9, the shop 1.8, a product 1.0. The bag as a first page still needs 4.0, and the profile was repaired after the measuring ([L-68](LESSONS_LEARNED.md#l-68)).
- **Decided by the owner.** What was asked for, what exists and why are kept apart and compared regularly (M-230). One shared place ID beside each delivery address, after the opening (M-232). On 1 January: the social app opens free in Ghana, Nigeria, Kenya and South Africa on one day, and sales start in Ghana ([PR 397](https://github.com/WB-DevWorld/ContentDomains/pull/397), in review). This replaces "all of Ghana at once".
- **Challenges.** An import had filed places under a wrong town ([L-66](LESSONS_LEARNED.md#l-66)). An alert for a rightly refused file looked like a fault ([L-69](LESSONS_LEARNED.md#l-69)).
- **Left.** Everything after `753f9af` waits for a release of matlao.com. The work for the four countries is in review. Practice orders, a refund and a plan payment are still to be proven (TD-01 to TD-03).

## Things that were tried and dropped

| What | Why it ended |
| --- | --- |
| Browser-only preview mode | Two versions of every screen (M-016) |
| WooCommerce as the only payment route for plans | Replaced twice; still available as a setting (M-119, M-150) |
| Medusa inside this repository | Another team owns and runs it (M-122) |
| Paying each company at its own checkout | One bag needs one payment (M-124) |
| An "I've paid, check now" button | A buyer should not have to confirm a payment ([PR 200](https://github.com/WB-DevWorld/ContentDomains/pull/200)) |
| Error tracking of Matlao's own | The owner already had one (M-128) |
| Spare servers that take over by themselves (Patroni, a load balancer) | The owner chose speed over spare copies (M-217) |
| A separate ad server | Promote already did the work (M-125) |
| A separate production server from a new provider | The existing shared server was chosen (M-121), until matlao.com got servers of its own on 29 December (M-217) |
| Large library upgrades (for example TypeScript 7 in [PR 28](https://github.com/WB-DevWorld/ContentDomains/pull/28)) | Closed without merging; not needed for the pilot |
