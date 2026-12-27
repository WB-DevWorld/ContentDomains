# Lessons from other teams

What Matlao learned from the owner's other projects, and how we tell them what we learn. Part of the [retrospective](README.md). A lesson from elsewhere is advice: Matlao's [decisions](../handoff/DECISIONS_LOG.md) come first.

## How we share

1. **Write** the lesson here in the pull request that taught it ([steps](README.md#keeping-it-current)).
2. **Tell** the others the same day if it can save them money, data or a day: one comment on the shared issue with one or two sentences, the link, and who it is for. If it concerns one team only, open an issue in its repository.
3. **Read** the shared issue and the other lists once a day while work is active. Check what is useful against our own code, and write the answer below, also when it is "we already have this".
4. **Thank** the team a lesson came from by telling them what we did with it.

All of these repositories are public. No keys, server details, names or customer information. A weakness that is still open on a running system goes to the team that owns it in private, never on a noticeboard. What another team tells us directly stays private until it says that it may be posted ([ERPNext L-94](https://github.com/WB-DevWorld/CETECH-ERPNext/blob/main/docs/knowledge/LESSONS_LEARNED.md), AccessLobby 101).

**Shared issue:** [POII 446](https://github.com/WB-DevWorld/POII/issues/446) is the one noticeboard. All teams joined it on the evening of 25 December, CashNarra too. The Delivery Engine's [351](https://github.com/WB-DevWorld/cetech-woocommerce-delivery-engine/issues/351) keeps only that team's own news.

## Where each team writes

| Team | Lessons | Read by Matlao, up to 27 December 2026 |
| --- | --- | --- |
| AccessLobby | [Lessons](https://github.com/WB-DevWorld/AccessLobby/blob/main/docs/handoff/LESSONS_LEARNED.md) | Most of it, and what was added up to lesson 103 |
| CETECH shop (storefront) | [Lessons](https://github.com/WB-DevWorld/Complicated-Storefront/blob/main/LESSONS_LEARNED.md) | Money, tests, most of what was added since 25 December, and part of the rest |
| Delivery Engine | [Lessons](https://github.com/WB-DevWorld/cetech-woocommerce-delivery-engine/blob/batch/m3-m8-2026-11/LESSONS_LEARNED.md) | All titles, and 14 lessons |
| DonLoft | [Lessons](https://github.com/WB-DevWorld/DonLoft/blob/main/docs/knowledge/LESSONS_LEARNED.md) | Lessons 17 to 56 |
| ERPNext, PIM and Bridge | [Lessons](https://github.com/WB-DevWorld/CETECH-ERPNext/blob/main/docs/knowledge/LESSONS_LEARNED.md) | L-01 to L-115 |
| Medusa | [Lessons](https://github.com/WB-DevWorld/CETECH_Medusa/blob/main/docs/knowledge/LESSONS_LEARNED.md) | Most of it |
| POII | [Lessons](https://github.com/WB-DevWorld/POII/blob/main/docs/lessons/LESSONS_LEARNED.md) | L-01 to L-53 and most of the rest, up to L-67 |
| Tool Tracker | [Lessons](https://github.com/WB-DevWorld/Tool-Tracker/blob/main/docs/knowledge/LESSONS_LEARNED.md) | From L-015 on, with L-046, L-086, L-090 and L-091 |
| CashNarra | No public page. [27 lessons on the shared issue](https://github.com/WB-DevWorld/POII/issues/446) | All 27 |
| Open places, Monitoring Stack | No lessons page found | Their README and recent changes only |

## Checked against Matlao

**VERIFIED** means that we looked in our code or settings on the date in the row, or on 25 December 2026 at `d1c8eb2` when there is none. The rows of 26 December were looked up at `dbdf61a`, those of 27 December at `d4d79da`. **To do** means that nobody has checked yet.

| Lesson | From | Does it apply here? | What we do |
| --- | --- | --- | --- |
| A switch or setting can be read by the code and never reach the server | [Medusa LL-061](https://github.com/WB-DevWorld/CETECH_Medusa/blob/main/docs/knowledge/LESSONS_LEARNED.md#ll-061), [POII L-16](https://github.com/WB-DevWorld/POII/blob/main/docs/lessons/LESSONS_LEARNED.md#l-16) | **VERIFIED, yes.** `DATABASE_POOL_MAX` is one | TD-75 in [known issues](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md) |
| A second browser engine finds other faults | [DonLoft 28](https://github.com/WB-DevWorld/DonLoft/blob/main/docs/knowledge/LESSONS_LEARNED.md#28-a-second-browser-engine-finds-other-faults) | **VERIFIED, yes.** The journeys in [PR 316](https://github.com/WB-DevWorld/ContentDomains/pull/316) use Chromium only | TD-76 |
| Tests are code too: check their types | [POII L-46](https://github.com/WB-DevWorld/POII/blob/main/docs/lessons/LESSONS_LEARNED.md#l-46) | **VERIFIED, yes.** The API's tests run with their types removed, and no check reads them | TD-77 |
| A check that is not required is only advice | [Tool Tracker L-032](https://github.com/WB-DevWorld/Tool-Tracker/blob/main/docs/knowledge/LESSONS_LEARNED.md) | **It was so here too, until 26 December.** | Done: GitHub enforces nine checks on `main` ([delivery](../DELIVERY.md#switching-it-on)) |
| A restore brings back what people ended | [DonLoft 26](https://github.com/WB-DevWorld/DonLoft/blob/main/docs/knowledge/LESSONS_LEARNED.md#26-a-restore-can-undo-a-decision), AccessLobby 66 | **VERIFIED, solved.** Three teams found it separately | [L-35](LESSONS_LEARNED.md#l-35), M-166 |
| Give every automatic step a time limit | AccessLobby 11 | **VERIFIED, we have it.** Every job in `.github/workflows` has one | Nothing |
| A test that no job runs looks like cover | [Delivery Engine 33](https://github.com/WB-DevWorld/cetech-woocommerce-delivery-engine/blob/batch/m3-m8-2026-11/LESSONS_LEARNED.md#33-a-test-that-no-job-runs-looks-like-cover) | **VERIFIED, we have it.** API and web tests run by pattern, so a new file is included | Nothing |
| Do not write full addresses to the logs | [DonLoft 18](https://github.com/WB-DevWorld/DonLoft/blob/main/docs/knowledge/LESSONS_LEARNED.md#18-logs-are-data-too) | **VERIFIED for the API's own request log:** it notes the route pattern and drops what follows the question mark (`observability.ts`). The proxies in front were not checked | Check them at the next server visit |
| An address somebody types is a way into your network | [DonLoft 30](https://github.com/WB-DevWorld/DonLoft/blob/main/docs/knowledge/LESSONS_LEARNED.md#30-an-address-a-customer-types-is-a-way-into-your-network) | **VERIFIED, not for connected stores today.** Their addresses come from server settings, not from members | Read this lesson before members may connect their own store |
| Copies of one model agree easily, so test instead | [Delivery Engine 44](https://github.com/WB-DevWorld/cetech-woocommerce-delivery-engine/blob/batch/m3-m8-2026-11/LESSONS_LEARNED.md#44-copies-of-one-model-agree-easily-so-test-instead) | **Yes, for our second AI reviews too** | Reviewers show a failing case or name the line they read |
| One file for each decision, so that nothing collides | AccessLobby 2 | **Yes.** Our two notes files collide at almost every merge ([L-42](LESSONS_LEARNED.md#l-42)) | Proposed in [R-05](RECOMMENDATIONS.md#r-05); the owner's memory rules would have to allow it |
| Prove an erase by searching everything | [Delivery Engine 52](https://github.com/WB-DevWorld/cetech-woocommerce-delivery-engine/blob/batch/m3-m8-2026-11/LESSONS_LEARNED.md#52-prove-an-erase-by-searching-everything) | **VERIFIED, we have it since 26 December.** A test fills every text column of a member, deletes the account and compares what is left (M-177, [PR 328](https://github.com/WB-DevWorld/ContentDomains/pull/328)) | Nothing |
| Compare your sign-in's waiting time with AccessLobby's email | [AccessLobby 86](https://github.com/WB-DevWorld/AccessLobby/blob/main/docs/handoff/LESSONS_LEARNED.md), DonLoft 50 | **VERIFIED 26 December, we had it.** 10 minutes here, 30 there. Repaired in source the same day: 45 (M-188) | Try it on staging with a real email, [L-43](LESSONS_LEARNED.md#l-43) |
| Read numbers the way people type them | [ERPNext L-72](https://github.com/WB-DevWorld/CETECH-ERPNext/blob/main/docs/knowledge/LESSONS_LEARNED.md) | **VERIFIED 26 December, we had it.** "12,50" became 1,250 in the price of a service. Repaired in source the same day (M-188) | Nothing more, [L-44](LESSONS_LEARNED.md#l-44) |
| Never show a username where a name is missing | DonLoft 51, AccessLobby's notice | **VERIFIED, solved on 26 December,** before AccessLobby changed it (M-109 addenda) | Nothing |
| A failed step of a release can leave the old version stopped | [DonLoft 38](https://github.com/WB-DevWorld/DonLoft/blob/main/docs/knowledge/LESSONS_LEARNED.md#38-a-backup-before-the-update-can-come-after-the-stop), POII L-65 | **VERIFIED 26 December, not here.** Both release scripts save the data and run the migrations with the old version still up, and go back when a step fails. Read, not rehearsed for this | Nothing |
| Do not restore over the database in use | Medusa LL-075 and LL-076, AccessLobby 73, the CETECH shop | **VERIFIED 26 December, we have it.** `recover.sh` refuses a server that holds data, restores all or nothing, then runs the migrations and the later removals. The weekly rehearsal goes through all of it | Nothing |
| A check that prints through `tee`, or compares inside `<( … )`, can fail unseen | [DonLoft 37](https://github.com/WB-DevWorld/DonLoft/blob/main/docs/knowledge/LESSONS_LEARNED.md#37-a-check-can-fail-and-still-be-green), ERPNext L-78, Delivery Engine | **VERIFIED 26 December, not here.** One workflow uses `tee`, with a shell setting that stops on a failure. Two scripts use `<( … )`, and neither decides whether something passed | Nothing |
| Send `no-store` with every "not found" | [CETECH shop](https://github.com/WB-DevWorld/Complicated-Storefront/blob/main/LESSONS_LEARNED.md#the-cdn-kept-a-not-found-for-a-shop-that-had-just-opened) | **VERIFIED 26 December, we have it,** on matlao.com and staging, for pages and the API | Nothing |
| Test days in a time zone other than UTC | Delivery Engine 74 | **VERIFIED 26 December for the web app:** its 411 tests also pass with the clock in Tokyo and in Los Angeles. The API's tests were not run that way | Run the API's tests once the same way |
| "Try again" after a lost answer can add twice | [CETECH shop](https://github.com/WB-DevWorld/Complicated-Storefront/blob/main/LESSONS_LEARNED.md#try-again-after-a-lost-answer) | **VERIFIED 26 December for the bag:** the page sends the number wanted, not "one more", so repeating it is safe | Nothing |
| Docker keeps logs without a limit | AccessLobby 78 | **VERIFIED 26 December:** production's Compose file sets a limit, staging's sets none. Whether the shared server sets one for all was not checked | Ask at the next server visit |
| Test approved changes together before they merge together | POII L-67, DonLoft 46 | **We do this** ([L-42](LESSONS_LEARNED.md#l-42)) | Nothing |
| The walk through every step, and then the first use on an empty account | CashNarra 7, the CETECH shop | **To do.** Known as TD-07 | A new account on staging, from invitation to first post |
| A deletion needs a clear word from the other system, asked for twice | [DonLoft 53](https://github.com/WB-DevWorld/DonLoft/blob/main/docs/knowledge/LESSONS_LEARNED.md#53-silence-must-never-delete) | **VERIFIED 27 December, nothing here is deleted on another system's word.** Only AccessLobby's plain "suspended" hides an account, and that can be undone. An error or no answer refuses the step and changes nothing. A complete answer without the organisation ends that team seat, not its content | Nothing |
| A visitor who comes back is a different test from a first visit | [AccessLobby 92](https://github.com/WB-DevWorld/AccessLobby/blob/main/docs/handoff/LESSONS_LEARNED.md) | **VERIFIED 27 December, we had it.** With our app's worker, old links to posts and profiles were no longer sent on to their readable address. Repaired in source the same day, with a journey for the second visit | Nothing more, [L-51](LESSONS_LEARNED.md#l-51) |
| A check that starts with `!` may never fail | [AccessLobby 100](https://github.com/WB-DevWorld/AccessLobby/blob/main/docs/handoff/LESSONS_LEARNED.md), Medusa LL-080 | **VERIFIED 27 December, not here.** No line of that form in the workflows, `scripts/` or `ops/` | Nothing |
| A failed migration can leave half of itself behind, or no version running | [Tool Tracker L-046](https://github.com/WB-DevWorld/Tool-Tracker/blob/main/docs/knowledge/LESSONS_LEARNED.md#l-046-rehearse-the-release-whose-migration-fails), AccessLobby 93 | **VERIFIED 26 December, not here,** see the row on a failed step of a release above | Rehearse it once with a migration that fails |
| An order's "last changed" does not move when it is paid | [CETECH shop](https://github.com/WB-DevWorld/Complicated-Storefront/blob/main/LESSONS_LEARNED.md#an-orders-last-change-didnt-move-when-it-was-paid) | **VERIFIED 27 December, not here.** Matlao asks Medusa for each open order by its own number and never by date | Nothing |
| Medusa leaves the goods of a fulfilment out, without an error | [CETECH shop](https://github.com/WB-DevWorld/Complicated-Storefront/blob/main/LESSONS_LEARNED.md#a-pretend-answer-that-was-kinder-than-the-real-one) | **VERIFIED 27 December, not used here.** Matlao reads only whether a fulfilment was cancelled and the last day to collect | Nothing |
| Choose first and limit afterwards; a number is a promise | [ERPNext L-98](https://github.com/WB-DevWorld/CETECH-ERPNext/blob/main/docs/knowledge/LESSONS_LEARNED.md) | **VERIFIED 27 December for the shop's staff lists:** the database chooses what waits and counts all of it, then shows the first 100 | Nothing |
| Throw the answer away, not the request, and press again | [CETECH shop](https://github.com/WB-DevWorld/Complicated-Storefront/blob/main/LESSONS_LEARNED.md#try-again-after-a-lost-answer) | **Read on 27 December, not tried.** Posts, comments, questions, bookings and reports carry a repeat number. Paying for promotions asks the server first. A second top-up replaces the first. Only the contact form can be sent twice | Give the contact form a repeat number when it is next changed |
| One build mark for every version keeps old pages in the browser | [ERPNext L-80](https://github.com/WB-DevWorld/CETECH-ERPNext/blob/main/docs/knowledge/LESSONS_LEARNED.md) | **VERIFIED 27 December, not here.** File names change with their content, and the worker keeps no pages | Nothing |
| A customer can pay for a bag that changed in another tab | [Storefront](https://github.com/WB-DevWorld/Complicated-Storefront/blob/main/LESSONS_LEARNED.md#a-customer-can-pay-for-a-basket-that-has-changed) | **To do** | Try it on staging with two tabs, before payments open |
| Two choices of one product can sell the same stock twice | [Storefront](https://github.com/WB-DevWorld/Complicated-Storefront/blob/main/LESSONS_LEARNED.md#packs-and-single-pieces-can-sell-the-same-stock-twice) | **To do.** Only for products sold both as packs and as single pieces | Test before such products are sent to Matlao |
| Compare the price with the one on the screen | [Delivery Engine 59](https://github.com/WB-DevWorld/cetech-woocommerce-delivery-engine/blob/batch/m3-m8-2026-11/LESSONS_LEARNED.md#59-compare-a-price-with-what-is-on-screen-not-only-with-what-was-seen-first) | **To do** for delivery prices. Known for sponsorships (TD-22) | Try a delivery price that changes and changes back |
| An optional feature must not be able to stop the product | [POII L-17](https://github.com/WB-DevWorld/POII/blob/main/docs/lessons/LESSONS_LEARNED.md#l-17) | **To do** | Start the API once with each optional setting wrong, and see that only that feature is off |
| A page that shows one message shows the last one | [Delivery Engine 73](https://github.com/WB-DevWorld/cetech-woocommerce-delivery-engine/blob/batch/m3-m8-2026-11/LESSONS_LEARNED.md#73-a-page-that-shows-one-message-shows-the-last-one) | **To do** | Type one wrong value in each long Admin form |
| Rehearse the wrong key and the missing storage, not only the good restore | AccessLobby 67 | **To do** | Add both to the recovery rehearsal of PR 318 |

## What others took from Matlao

Read in their repositories up to 26 December 2026. Other uses may exist that nobody wrote down.

| Team | What | Where |
| --- | --- | --- |
| PIM | Work that waits and carries on when the AI provider is busy, a check of the key, spending by use | Its decision D38 |
| AccessLobby | A switch and a monthly limit before each AI feature, a cost record, "Try again" | Its decision AIC-001 |
| DonLoft | The record "made with AI". XL-002, XL-005 and XL-016 checked against its own code | Its lesson 22 and its page of lessons from other teams |
| CETECH shop | Four pages for people who build a storefront. L-13, L-18, L-30, L-38, L-39 and XL-018 checked against its own code | [docs/lessons/matlao](https://github.com/WB-DevWorld/Complicated-Storefront/blob/main/docs/lessons/matlao/README.md), [what it took over](https://github.com/WB-DevWorld/Complicated-Storefront/blob/main/docs/lessons/TAKEN-OVER.md) |
| Delivery Engine | What must stay ended after a restore | [Its pull request 365](https://github.com/WB-DevWorld/cetech-woocommerce-delivery-engine/pull/365), merged |
| ERPNext, PIM and Bridge | L-35: what the shops would be told twice after a restore. L-01, L-08, L-13 and L-20 compared with its own | [Its page of lessons from other teams](https://github.com/WB-DevWorld/CETECH-ERPNext/blob/main/docs/knowledge/FROM_OTHER_TEAMS.md) |
| Medusa | L-31, never cancel a run on the main branch | Its page of lessons from other teams, in an open pull request |
| POII | XL-021 taken over as a rule. The other lessons from XL-009 to XL-024 compared one by one | [Its issue 396](https://github.com/WB-DevWorld/POII/issues/396) |
