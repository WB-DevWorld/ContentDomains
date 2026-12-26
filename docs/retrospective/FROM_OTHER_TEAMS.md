# Lessons from other teams

What Matlao learned from the owner's other projects, and how we tell them what we learn. Part of the [retrospective](README.md). A lesson from elsewhere is advice: Matlao's [decisions](../handoff/DECISIONS_LOG.md) come first.

## How we share

1. **Write** the lesson here in the pull request that taught it ([steps](README.md#keeping-it-current)).
2. **Tell** the others the same day if it can save them money, data or a day: one comment on the shared issue with one or two sentences, the link, and who it is for. If it concerns one team only, open an issue in its repository.
3. **Read** the shared issue and the other lists once a day while work is active. Check what is useful against our own code, and write the answer below, also when it is "we already have this".
4. **Thank** the team a lesson came from by telling them what we did with it.

All of these repositories are public. No keys, server details, names or customer information. A weakness that is still open on a running system goes to the team that owns it in private, never on a noticeboard.

**Shared issue:** [POII 446](https://github.com/WB-DevWorld/POII/issues/446) lists every team's lessons. The Delivery Engine opened [351](https://github.com/WB-DevWorld/cetech-woocommerce-delivery-engine/issues/351) for the same purpose on the same evening. Until the teams settle on one, read both.

## Where each team writes

| Team | Lessons | Read by Matlao on 25 December 2026 |
| --- | --- | --- |
| AccessLobby | [Lessons](https://github.com/WB-DevWorld/AccessLobby/blob/main/docs/handoff/LESSONS_LEARNED.md) | Most of it |
| CETECH shop (storefront) | [Lessons](https://github.com/WB-DevWorld/Complicated-Storefront/blob/main/LESSONS_LEARNED.md) | Money, tests and part of the rest |
| Delivery Engine | [Lessons](https://github.com/WB-DevWorld/cetech-woocommerce-delivery-engine/blob/batch/m3-m8-2026-11/LESSONS_LEARNED.md) | All titles, and 14 lessons |
| DonLoft | [Lessons](https://github.com/WB-DevWorld/DonLoft/blob/main/docs/knowledge/LESSONS_LEARNED.md) | Lessons 17 to 35 |
| ERPNext, PIM and Bridge | [Lessons](https://github.com/WB-DevWorld/CETECH-ERPNext/blob/main/docs/knowledge/LESSONS_LEARNED.md) | L-01 to L-39 |
| Medusa | [Lessons](https://github.com/WB-DevWorld/CETECH_Medusa/blob/main/docs/knowledge/LESSONS_LEARNED.md) | Most of it |
| POII | [Lessons](https://github.com/WB-DevWorld/POII/blob/main/docs/lessons/LESSONS_LEARNED.md) | L-01 to L-53 |
| Tool Tracker | [Lessons](https://github.com/WB-DevWorld/Tool-Tracker/blob/main/docs/knowledge/LESSONS_LEARNED.md) | From L-015 on |
| Open places, Monitoring Stack | No lessons page found | Their README and recent changes only |

## Checked against Matlao

**VERIFIED** means that we looked in our code or settings on 25 December 2026, at `d1c8eb2`. **To do** means that nobody has checked yet.

| Lesson | From | Does it apply here? | What we do |
| --- | --- | --- | --- |
| A switch or setting can be read by the code and never reach the server | [Medusa LL-061](https://github.com/WB-DevWorld/CETECH_Medusa/blob/main/docs/knowledge/LESSONS_LEARNED.md#ll-061), [POII L-16](https://github.com/WB-DevWorld/POII/blob/main/docs/lessons/LESSONS_LEARNED.md#l-16) | **VERIFIED, yes.** `DATABASE_POOL_MAX` is one | TD-75 in [known issues](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md) |
| A second browser engine finds other faults | [DonLoft 28](https://github.com/WB-DevWorld/DonLoft/blob/main/docs/knowledge/LESSONS_LEARNED.md#28-a-second-browser-engine-finds-other-faults) | **VERIFIED, yes.** The journeys in [PR 316](https://github.com/WB-DevWorld/ContentDomains/pull/316) use Chromium only | TD-76 |
| Tests are code too: check their types | [POII L-46](https://github.com/WB-DevWorld/POII/blob/main/docs/lessons/LESSONS_LEARNED.md#l-46) | **VERIFIED, yes.** The API's tests run with their types removed, and no check reads them | TD-77 |
| A check that is not required is only advice | [Tool Tracker L-032](https://github.com/WB-DevWorld/Tool-Tracker/blob/main/docs/knowledge/LESSONS_LEARNED.md) | **VERIFIED, yes.** GitHub still has no rule on `main` | TD-12, already known. [PR 318](https://github.com/WB-DevWorld/ContentDomains/pull/318) prepares it; the owner switches it on |
| A restore brings back what people ended | [DonLoft 26](https://github.com/WB-DevWorld/DonLoft/blob/main/docs/knowledge/LESSONS_LEARNED.md#26-a-restore-can-undo-a-decision), AccessLobby 66 | **VERIFIED, solved.** Three teams found it separately | [L-35](LESSONS_LEARNED.md#l-35), M-166 |
| Give every automatic step a time limit | AccessLobby 11 | **VERIFIED, we have it.** Every job in `.github/workflows` has one | Nothing |
| A test that no job runs looks like cover | [Delivery Engine 33](https://github.com/WB-DevWorld/cetech-woocommerce-delivery-engine/blob/batch/m3-m8-2026-11/LESSONS_LEARNED.md#33-a-test-that-no-job-runs-looks-like-cover) | **VERIFIED, we have it.** API and web tests run by pattern, so a new file is included | Nothing |
| Do not write full addresses to the logs | [DonLoft 18](https://github.com/WB-DevWorld/DonLoft/blob/main/docs/knowledge/LESSONS_LEARNED.md#18-logs-are-data-too) | **VERIFIED for the API's own request log:** it notes the route pattern and drops what follows the question mark (`observability.ts`). The proxies in front were not checked | Check them at the next server visit |
| An address somebody types is a way into your network | [DonLoft 30](https://github.com/WB-DevWorld/DonLoft/blob/main/docs/knowledge/LESSONS_LEARNED.md#30-an-address-a-customer-types-is-a-way-into-your-network) | **VERIFIED, not for connected stores today.** Their addresses come from server settings, not from members | Read this lesson before members may connect their own store |
| Copies of one model agree easily, so test instead | [Delivery Engine 44](https://github.com/WB-DevWorld/cetech-woocommerce-delivery-engine/blob/batch/m3-m8-2026-11/LESSONS_LEARNED.md#44-copies-of-one-model-agree-easily-so-test-instead) | **Yes, for our second AI reviews too** | Reviewers show a failing case or name the line they read |
| One file for each decision, so that nothing collides | AccessLobby 2 | **Yes.** Our two notes files collide at almost every merge ([L-42](LESSONS_LEARNED.md#l-42)) | Proposed in [R-05](RECOMMENDATIONS.md#r-05); the owner's memory rules would have to allow it |
| Prove an erase by searching everything | [Delivery Engine 52](https://github.com/WB-DevWorld/cetech-woocommerce-delivery-engine/blob/batch/m3-m8-2026-11/LESSONS_LEARNED.md#52-prove-an-erase-by-searching-everything) | **In work.** [PR 320](https://github.com/WB-DevWorld/ContentDomains/pull/320) fills every text column of a member, deletes the account and compares what is left | Nothing more |
| A customer can pay for a bag that changed in another tab | [Storefront](https://github.com/WB-DevWorld/Complicated-Storefront/blob/main/LESSONS_LEARNED.md#a-customer-can-pay-for-a-basket-that-has-changed) | **To do** | Try it on staging with two tabs, before payments open |
| Two choices of one product can sell the same stock twice | [Storefront](https://github.com/WB-DevWorld/Complicated-Storefront/blob/main/LESSONS_LEARNED.md#packs-and-single-pieces-can-sell-the-same-stock-twice) | **To do.** Only for products sold both as packs and as single pieces | Test before such products are sent to Matlao |
| Compare the price with the one on the screen | [Delivery Engine 59](https://github.com/WB-DevWorld/cetech-woocommerce-delivery-engine/blob/batch/m3-m8-2026-11/LESSONS_LEARNED.md#59-compare-a-price-with-what-is-on-screen-not-only-with-what-was-seen-first) | **To do** for delivery prices. Known for sponsorships (TD-22) | Try a delivery price that changes and changes back |
| An optional feature must not be able to stop the product | [POII L-17](https://github.com/WB-DevWorld/POII/blob/main/docs/lessons/LESSONS_LEARNED.md#l-17) | **To do** | Start the API once with each optional setting wrong, and see that only that feature is off |
| A page that shows one message shows the last one | [Delivery Engine 73](https://github.com/WB-DevWorld/cetech-woocommerce-delivery-engine/blob/batch/m3-m8-2026-11/LESSONS_LEARNED.md#73-a-page-that-shows-one-message-shows-the-last-one) | **To do** | Type one wrong value in each long Admin form |
| Rehearse the wrong key and the missing storage, not only the good restore | AccessLobby 67 | **To do** | Add both to the recovery rehearsal of PR 318 |

## What others took from Matlao

Read in their repositories on 25 December 2026. Other uses may exist that nobody wrote down.

| Team | What | Where |
| --- | --- | --- |
| PIM | Work that waits and carries on when the AI provider is busy, a check of the key, spending by use | Its decision D38 |
| AccessLobby | A switch and a monthly limit before each AI feature, a cost record, "Try again" | Its decision AIC-001 |
| DonLoft | The record "made with AI" | Its lesson 22 |
| CETECH shop | Four pages for people who build a storefront | [docs/lessons/matlao](https://github.com/WB-DevWorld/Complicated-Storefront/blob/main/docs/lessons/matlao/README.md) |
| Delivery Engine | What must stay ended after a restore | [Its pull request 365](https://github.com/WB-DevWorld/cetech-woocommerce-delivery-engine/pull/365), open |

We found no sign that another team has used the ease-of-use lessons (XL numbers) sent on 23 December.
