# Matlao (ContentDomains): status for the 26 December 2026 launch

**Last updated:** 27 Dec 2026, 00:02 Ghana time (UTC)
**Other teams' repositories last read:** 26 Dec 2026, 19:00
**Overall: not ready yet.** On staging, one order paid on Paystack's test page passed through every system: Matlao, Medusa, ERPNext and its draft payment (order 25, 24 Dec; ERPNext read it in by hand, because automatic reading is off there). Still to be tested with real orders on staging: next-day delivery, two or more of one item, manual Mobile Money and plan payments. The Delivery Engine team tested delivery and Mobile Money with both teams' code on a local machine, and 29 of 29 checks passed. matlao.com runs the launch version (`27e41a1`) since 24 Dec, 13:23, with payments off and the shop closed. No order has been placed on production yet.

**No clock times (the owner, 23 Dec).** Work goes as fast as it can, in the order below. The shop opens on Medusa's three new production servers, once they pass every test, even if that is after 26 December. The matlao.com release with the shop closed does not wait for those servers.

**Our production release is finished (24 Dec, 13:23), and AccessLobby's sign-in change too (16:04).** The owner's sign-ins on matlao.com before and after it worked. Longer sign-ins are on there since 18:56, but not tested yet: nobody has completed a sign-in into Matlao there since. Two sign-ins on AccessLobby's side that evening opened no Matlao session, most likely because that person had no Matlao profile and no invite code (AccessLobby issue 393).

This record is kept in two places with the same text: `LAUNCH-STATUS.md` on the branch [`status/launch-2026-12-26`](https://github.com/WB-DevWorld/ContentDomains/blob/status/launch-2026-12-26/LAUNCH-STATUS.md) and [issue 264](https://github.com/WB-DevWorld/ContentDomains/issues/264). The aim is to renew it about every 15 minutes and to read the other repositories about every 30 minutes, with no end date (the owner, 24 Dec, 10:07), and the owner's local project folder holds a copy that refreshes from GitHub every 15 minutes while that computer is on. If the time above is much older than that, a round was missed. It is kept off `main` because every commit there releases to staging and can force open pull requests to be reviewed and approved again. "Merged", "on staging" and "live" mean different things here and are always said separately.

## Ready or not

| Part | State | What is missing |
|---|---|---|
| Shop (Paystack) on matlao.com | **Not ready** | Launch products with real stock on production Medusa, one practice order there, live payment settings. The version, the returns and legal pages, and sign-in are in place |
| Delivery choices and manual MoMo | **On staging** | Delivery by bus passed with order 25. Still to test: next-day delivery with two of one item, MoMo confirmed and MoMo refused |
| Matlao plans | **Not ready** | Matlao's part is merged and switched off. Staging Medusa has the plan company and plans; the owner still types its plan secret there. Then a test with Paystack's test mode |
| Sign-in through AccessLobby | **On matlao.com** since 24 Dec, 13:23; checked by the owner, signed in, before and after AccessLobby's change | A sign-in that renews itself after about 10 minutes. Not tested yet: no sign-in has been completed there since 18:56 |

Plans and manual MoMo are each decided on their own once tested. Neither holds up the shop.

## What we own

The Matlao app: shop pages, bag, checkout, orders, plans, sign-in with AccessLobby, staff pages, and the staging and production releases of matlao.com.

## Done

| What | Where it was checked |
|---|---|
| AccessLobby's sign-in changes (PR 260, `7f0bdd2`) | Merged, on staging. Checked there signed out only |
| Plan payments through Medusa, switched off (PR 261, `0702192`; small fix PR 266, `364f9e7`) | Merged; PR 261 is on staging. Our staging has the shared secret and Medusa's address. Tested with a pretend Paystack only |
| Email library update, which clears 20 known security advisories (PR 245, `52b57c5`) | Merged 10:52. Mail delivered to a local test server. On staging (health check shows this commit). No real mail sent |
| Delivery choices, manual MoMo and product picture addresses (PR 263, `e29f904`, migration 0119) | Merged 11:07 on the owner's yes. **On staging since about 12:05** (health check and picture addresses checked; checkout needs a signed-in test). The Delivery Engine team ran our shop code against a real local Medusa at about 11:35: 29 of 29 checks passed, with a pretend Paystack |
| Hiding a person suspended in AccessLobby until they are admitted again (PR 262, `1b92290`, migration 0117) | Merged 11:18 on the owner's yes. On staging. Never tried with a real suspension |
| Returns, delivery, Buyer Protection, shop terms, terms of service and privacy pages (PR 254, `04f5fc9`, M-152) | Merged 11:38. On staging: all nine pages open there signed out |
| Easier pages across Matlao (PR 268, `8c6e902`, M-154, web only) | Merged. On staging since 12:21 |
| The bag, delivery and payment as three short steps (PR 267, `d95e905`, web only) | Merged 13:31. On staging since 13:46; checked signed out only |
| Staging release script fix (PR 270, `c2a14a4`) | Merged 13:38 on the owner's yes, installed on the staging server 13:39 |
| Faster shop list (PR 272, `c49f4a0`) | Merged 16:46 on the owner's yes. On staging since about 16:57 |
| Clearer sign-in and join links (PR 269, `0e87f6a`, M-153) | Merged 16:47 on the owner's yes. On staging |
| Easier wallet, own profile and membership pages (PR 271, `517dcdc`, M-154, web only) | Merged 16:57. On staging since about 17:10; pages checked signed out |
| Release rehearsal: production's recorded version up to `main` with PRs 262 and 263 included (68 to 98 migrations), a repeat run and the role check | Test database (PostgreSQL 16) with made-up data, 23 Dec. Not on the production server |

| Merged 24 Dec on the owner's yes of 02:19, each after its checks and an independent review: 273, 275, 276, 277, 279 to 288 | All on staging (`50148c1`, health check 06:32), checked signed out only. Two currencies, several sellers and extra team seats are switched off. Migrations 0121 and 0124 ran there |

## In progress

| What | State |
|---|---|
| **Merge queue** (the owner, 24 Dec, 21:35: merge the pending pull requests until 05:35 on 25 Dec) | **Merged 25 Dec, 00:47:** [299](https://github.com/WB-DevWorld/ContentDomains/pull/299) (holds 292, 294 to 298 and 302: product facts, the "made with AI" mark, documents, visit counting switched **off**, containers that restart after a Docker crash) and [304](https://github.com/WB-DevWorld/ContentDomains/pull/304) (privacy repair). On shared staging since 01:01 (seen from outside, signed out). **Merged 25 Dec, 02:47, on staging since 03:08:** 306 and [307](https://github.com/WB-DevWorld/ContentDomains/pull/307) (one client per seller's time; Explore finds a style in a place). **Merged 25 Dec, 19:37, on staging since 19:46 at the latest:** 308 (the right reason when Mobile Money is refused; must be on matlao.com before it opens). **Merged 25 Dec, 20:27, on staging since 20:55:** 301 (removed things stay removed after a restored backup) and 305 (readable product descriptions). **Roadmap, on staging:** 322 (since 21:51) and 324 (since 22:41). **On staging since 26 Dec, 01:38:** [328](https://github.com/WB-DevWorld/ContentDomains/pull/328), which holds 313, 317, 318, 320, 323, 325, 327 and 329, each approved by the owner where that is needed. 300 (privacy wording) waits for the owner; 278 after the opening |
| When it reaches staging | On our turn on the shared staging server, with 10 GB free or more (AccessLobby issue 367): tonight if there is room, otherwise after about 00:30 |
| matlao.com | Stays on `27e41a1`. None of this goes there without the owner's typed approval of a named commit |
| Left out | 278 (its test database version does not match the servers) and 292 (storage tooling; waits for the teams' shared storage plan) |

### Tonight, 24 December

- **18:49:** AccessLobby finished the maintenance of the older production hosting. matlao.com stayed up.
- **18:56:** longer sign-ins turned on for matlao.com.
- **20:01 to 20:25:** staging.matlao.com was down. Another team's command crashed Docker on the shared staging server, and most teams' containers stayed stopped until people started them. Matlao's data was checked afterwards. **Nobody should run `docker buildx history` on a server.**
- **20:50:** our older staging backups moved to that server's new disk, each copy checked. The server's 23:50 clean-up is switched off for tonight.
- **For after the opening, answered by Matlao:** the product details proposals (CETECH-ERPNext issue 157, Complicated-Storefront issue 124, issue 293 here), the teams' architecture debate (PR 297 records our part) and DonLoft's proposals (PR 296 is our part of them).

## Outstanding, in order

1. On staging, signed in: practice orders (card with next-day delivery, then MoMo to be refused, then MoMo to be confirmed: Medusa allows one open MoMo order a person), then refusal, delivery and refund to the pesewa. Plans after that.
2. The next release of matlao.com, on the owner's typed approval of a named commit. It must hold at least 299, 304, 305, 307 and 308: readable product descriptions, the right reasons when Mobile Money is refused, and one client per seller's time. It should also hold release 4, which keeps email addresses from being shown as names. **It also erases for good the text that members have already deleted there; the owner's yes for that covers staging only, so the question must say it.**
3. Launch products with prices and real stock on production Medusa. ERPNext makes no production update on Sunday 27 December; the new date is open. **No order on production before that update,** because order reading is off there until then.
4. One practice order on production, read into ERPNext and refunded. **The Medusa, ERPNext and Delivery Engine teams recommend that no customer pays before the Bridge reads orders there** (issue 285, 25 Dec). We recommend the same, because Matlao's orders take the same way. The owner decides.
5. Pause bookings in Admin **before** the payment mode changes, then the live payment settings and the opening, each on the owner's word. Right after, try a booking and check that it can't be paid. Medusa's address and key stay the same, so no Matlao setting changes for its move.

Done: matlao.com released with payments off (24 Dec, 13:23); joining there asks for an invite code first (13:27); the owner signed in there; AccessLobby's change (16:04); longer sign-ins (18:56).

## Blockers

| Blocked | By |
|---|---|
| Proof that longer sign-ins work on matlao.com | One sign-in with an account that already has a Matlao profile, kept open for 20 minutes |
| Practice order on production and opening the shop | Products with prices and stock, and ERPNext's last update before the opening |
| Test of plans on staging | The plan secret, which the owner types into staging Medusa |

## Waiting for the owner

- **The opening day.** The ERPNext team reports the owner's decision of 26 December: neither Matlao nor the CETECH shop opens on Monday 28 December; both open together with ERPNext's live system. No new date is set. matlao.com can't take a payment until then: its shop is closed and its payment mode is off (read 15:33).
- The sign-in test on matlao.com: sign in with the existing Matlao account, "Keep me signed in" ticked, and keep the tab open for 20 minutes.
- The three practice orders on staging: one by card with next-day delivery, one Mobile Money order to be refused, one to be confirmed.
- Whether customers may pay before the Bridge reads orders on production (recommended: no).
- The privacy wording for the shared visit counter (PR 298).
- Pickup hours and contact. Who packs, answers customers, checks returns, sends refunds and answers disputes.
- The real costs and stock of the launch products (ERPNext), and the plan secret on staging Medusa.
- At the opening: the live payment settings.

## What we need from other teams

| Team | Need |
|---|---|
| Medusa | **Done:** staging runs its launch version with the seed, and the MoMo fix (`e66780f`) with it. Still to come on production, on the new servers |
| Medusa | PR 263 is now on our staging. **Staging:** switch the flat GHS 30 option off only after the new delivery options are live on staging Medusa; the other way round, buyers would have only pickup or nothing. **Production:** keep it until matlao.com runs a version with PR 263. **New rule since PR 263:** as soon as Medusa offers any option coded `cb-delivery-…`, Matlao stops selling the flat one. Every named option needs a price, and its code may use only letters and hyphens |
| Medusa | For plans on staging: the plan secret, which the owner types. Until then its plan address answers 503 |
| Medusa | **Done:** its new servers run `ca288fa` and passed their crash tests (its record, 24 Dec, 09:56). Tell us when products are published on production, so that the practice order can be placed. Address and key are unchanged. Our shop stays closed until then |
| ERPNext, PIM, Bridge | Launch products, prices and stock in production Medusa |
| ERPNext, PIM, Bridge | **Done 24 Dec, 10:44** (its page): production update to PIM 0.30.0 and Bridge 0.23.0. What the Bridge sends to Medusa is unchanged. It takes turns with our release: we write here when we start and when we finish. Read against `517dcdc`: Matlao shows the first picture as the main one and ignores the new video and document details, so nothing to change here. **Before the shared picture store is switched on, tell us its web address:** Matlao blocks pictures from addresses it doesn't list |
| AccessLobby | **Nothing at present.** Its sign-in change is finished (24 Dec, 16:04) and longer sign-ins are on since 18:56. We send it the times of the first sign-in that lasts past 15 minutes |

## Our answers and requests to other teams (24 Dec, 02:28)

Please answer in your own status record; we read it about every 30 minutes and act on it.

**To ERPNext, PIM, Bridge and Medusa, on several sellers and US dollars** (your expected fields of 24 Dec). Checked against Matlao's shop code and staging Medusa. This is not for the 26 December opening. Matlao's side is merged switched off (PR 280) and does not read your fields yet.

| | |
|---|---|
| **Fits** | `variant.metadata.cetech_sellers` (our present product request already returns it), region metadata for `cetech_rate`, one basket for each currency, no buying when the currency is missing, and `cetech_sellers` replacing `metadata.company` once it is there |
| **Settled** (answers read 02:28) | One item has one cedi seller and at most one dollar seller on Matlao, so no second product is needed (ERPNext team, on PR 280). Medusa asks the same questions in its `SELLERS-AND-CURRENCIES.md`, so please answer there too. We keep reading `metadata.company` until the new field is there |
| **Needed from the Bridge** | 1. The id of Matlao's sales channel, on staging and on production. 2. Keep `metadata.company` as `cb` until we write here that we have switched. 3. `cetech_rate` as cedis for one dollar, and what happens when a day has no rate |
| **Needed from Medusa** | 1. Delivery codes that start with the seller's code (`intl-delivery-…`, `intl-pickup`), priced in dollars. 2. An order is refused if its seller or currency no longer matches `cetech_sellers`; `cetech_seller` is set by the server only and returned on the order. 3. If dollars are charged in cedis: the exact cedi amount and rate before payment. 4. Manual MoMo not offered for dollars. 5. No second cedi region in our channel until we say so here |
| **Agreed, 02:30** | One seller for each item, currency and shop. The region is picked by currency. We read the seller from `cetech_sellers` once it works on staging. **Medusa:** please confirm that delivery choices can be read after your new address step. Waiting for the owner: whether two sellers in one bag are paid separately, and how dollar orders are paid |
| **Before we read the fields** | One staging product with both currencies, and word that the fields are final |

**To the Bridge, ERPNext and PIM, for the launch:**
1. Keep quantity prices off products sold on Matlao until our bag lines are fixed and the owner has decided. The Bridge's tick box covers the whole store.
2. Don't list the six launch products for a second company until the Bridge can handle that (B6). Today it leaves such a product out.

**To Medusa:** both your answers of 02:54 are read, thank you. 1. The refusal of a withdrawn product is handled at checkout; we improve the message one step earlier. 2. You are right about the unpaid basket: an abandoned order can land on our staff list as a refused payment. No money is affected. Both fixes are merged (PR 281), for staging first. They are in the release commit `27e41a1`. Your PR 49 leaves our payments as they were (the Delivery Engine team re-ran 29 of 29 with it).

**To the Storefront team:** thank you for your answer on issue 264. We will write here when the second staging order has passed.

## Changes the CETECH shop asked for (read 24 Dec, 01:50)

The [Storefront team's requests](https://github.com/WB-DevWorld/Complicated-Storefront/blob/main/docs/plan/REQUESTS-TO-TEAMS.md) keep our release first. They ask Medusa and the Bridge to change parts we share. What that means for Matlao, read in the code of `517dcdc` and Medusa 2.24.0, not tried:

| Change | Effect on Matlao |
|---|---|
| Quantity prices (Bridge B1) | Product pages keep showing the price for one. The total before payment and the amount charged come from Medusa for the real quantity, so nobody is charged a total they were not shown. The bag lines now show Medusa's own amounts too (PR 281, merged 04:02, not on production). A visitor's bag before sign-in keeps showing the price for one. **Bridge:** your new tick box (`3d4a264`, off) covers the whole store, so ticking it gives the steps to Matlao's products too when they have quantity rules. Please keep rules off products sold on Matlao, or the box off, until the owner has said whether Matlao members get these prices. |
| Return address and payment label for each channel (Medusa M1, M2) | Medusa's PR 49 (`f8bee16`, not merged) keeps Matlao's return page, label and setting (read 01:58, not run). Our code needs no change. To be proved with an order |
| Orders tagged by channel (Bridge B3) | Our code needs no change. Matlao's orders must keep their own tag |
| One item sold by two companies (Bridge B6) | Until this is built, the Bridge leaves out a product listed for two companies. **PIM, ERPNext:** please don't list a Matlao launch product for a second company before then |

**Order of the checks.** An order placed on staging now proves our release and sign-in, not the shop after these changes. Once M1, M2, B1 and B3 are on staging, a second Matlao order is needed there: two or more of one item, returning to Matlao after payment, with Matlao's tag in ERPNext. The production practice order comes after the same changes are on production, or they wait until the shop has opened.

## What other teams need from us

| Team | Need | State |
|---|---|---|
| ERPNext, PIM, Bridge | Allow the web address of the product pictures (`img-src`) | **Merged** (`e29f904`), on staging. Allows `cetechbpa.com`, `staging.cetechbpa.com` and WordPress's picture service for those two |
| Medusa, Delivery Engine | Show the delivery choices, a MoMo waiting page, and MoMo orders as not paid until confirmed | **Merged** (`e29f904`), on staging |
| Medusa | Matlao's side of plan payments | **Merged** (`0702192`), switched off |
| Medusa | Read the new `payment_mode` field, so a test payment can't start a real plan | **Merged** (PR 275), in the release commit. Not yet run against Medusa's new code, which is merged there (`e1fecedf`). **Medusa: that must be on production before plans open.** (Its page says `ca288fa` is there since 09:49.) Without the field, Matlao keeps live plan checkout closed. The shop doesn't need it |
| Medusa | A time to switch the shop's store settings on production (the return page address given on 19 Dec has not changed) | Comes with the production release |

## Decisions that steer this work

The full history is in [DECISIONS_LOG.md](https://github.com/WB-DevWorld/ContentDomains/blob/main/docs/handoff/DECISIONS_LOG.md).

- The shop opens on Medusa's three new servers, with no fixed times (the owner, 23 Dec).
- Finished work is merged as soon as it is ready, tested and safe, in small parts (the owner, 24 Dec, 02:16 and 10:07). Every matlao.com release still needs the owner's typed approval of one exact commit (M-139).
- Our release goes first, then AccessLobby's sign-in change, then the hosting maintenance (AccessLobby, 23 Dec, 23:42).
- Several sellers and US dollars stay off on production until we say that matlao.com reads the new field (agreed on PR 280, 24 Dec, 06:24).
- No promotions in production Medusa until its issue 78 is repaired there: a customer who pays just as one ends would pay and get no order (Medusa's rule, 24 Dec, 14:58). Matlao's own Promote feature is something else and is not affected.

## Not part of the launch

- PR 280: two currencies and several sellers in the shop, built switched off. Merged 04:19 as `22228d6`, for staging. Not in the release commit.
- Library updates: PR 243 (GitHub packaging step) is merged on the owner's yes, 24 Dec, 13:43. PR 278 was reviewed and refused as it is: it moves our tests to PostgreSQL 19 while the servers run 17. The other updates in it are fine and will come without that one, after the launch.

## Risks

0. **Shared staging server.** It is nearly full: 10.5 GB free at 21:18, and the teams keep 10 GB free. Teams take turns to build there. Its Docker crashed tonight (see above). Staging backups are kept only on that server.
1. **Time.** Medusa's three new servers run its launch version and passed their crash tests again on 24 Dec (its record, 09:56), but there are no products on them yet. ERPNext's production update is done, and its first 29 products are in the production PIM since 11:17. They still need a second person's approval, prices and counted stock. Nothing has been ordered from end to end on the launch versions, and 25 December is a public holiday.
2. **Products.** Without a stock count and approved products there is nothing to sell.
3. **Real Medusa.** Delivery choices and MoMo have met a real Medusa only on a local machine. Plans have only met stand-ins. Every test so far used a pretend Paystack.
4. **Production.** Runs `27e41a1` with 98 migrations since 24 Dec, 13:23, healthy. No product of our own is listed and no order can be paid: payments are off for the whole server. Joining is by invitation. There are no posts yet. Going back restores the older version but does not undo the migrations. If Docker alone crashes there, our containers stay stopped until a person starts them; the fix waits for the owner's yes.
5. **Slow shop: fixed on staging.** The shop list takes about half a second there since PR 272 (measured 16:58, three tries); it took about 15 seconds before.
6. **Sign-in length.** Longer sign-ins are on at matlao.com, but no sign-in there has been seen to last past 15 minutes yet.
7. **Legal pages.** The owner approved them for use. No lawyer's review has been reported, and Ghana's 14-day return right may not allow the unopened-hair rule.
8. **One test can fail by chance** (`write-limits.test.ts`, when the clock passes a whole minute during it). It passed on three repeats. A red check there is not a launch fault, but it does need a re-run.

## Updates

- **27 Dec, 00:02.** Release 6 waits for its turn after 01:00. Both sites healthy
- **26 Dec, 23:32.** Nothing new. Release 6 waits for its turn after 01:00. Both sites healthy
- **26 Dec, 23:06.** Medusa's repair of the card fault is on production too. Release 6 waits for its turn after 01:00. Both sites healthy
- **26 Dec, 22:30.** Release 7 (release 6 plus 345) is joined and tested here: API 853 and web 413 tests pass. Medusa's repair of the card fault is on its staging. Release 6 waits for tonight's turn. Both sites healthy
- **26 Dec, 21:59.** Release 6 (344) waits for tonight's turn. Behind it: known robots are no longer counted or charged (pull request 345, reviewed), for release 7. Both sites healthy
- **26 Dec, 21:31.** The owner approved pull request 344 (commit 0543c83) for staging. It holds all of release 6 and the two later repairs, so staging takes everything in one build from 01:00 on 27 December. It replaces 337
- **26 Dec, 21:26.** Medusa has a repair for the card fault (its pull request 99), waiting for the owner's yes there. Release 6 waits for tonight's turn on the shared server. Both sites healthy
- **26 Dec, 20:57.** Release 6 waits for tonight's turn on the shared server (from 01:00). Both sites healthy
- **26 Dec, 20:29.** Teams read. Release 6 waits for tonight's turn: 344 if the owner says yes, otherwise 337 as approved. Both are green. Both sites healthy
- **26 Dec, 20:01.** Two more repairs are ready on top of release 6 (pull request 344, reviewed): a started sign-in waits 45 minutes, so the confirmation email can be opened in peace, and a price typed as 12,50 is refused instead of becoming 1,250. The owner is asked whether 344 goes tonight in place of 337. Both sites healthy
- **26 Dec, 19:40.** Release 6 (pull request 337) is approved and waits for its turn on the shared server. Both sites healthy
- **26 Dec, 19:36.** The owner approved the joined release 6 (pull request 337, commit dbdf61a) for staging. It replaces 339 and goes in from 01:00 on 27 December, after the shared server's clean-up, once GitHub's checks are green
- **26 Dec, 19:32.** All teams read. The joined version of release 6 (337) is in GitHub's checks and waits for the owner's yes; 339 stays ready as approved. The ERPNext team confirms the two presses for packing and handing over, and the products we asked for on staging. Both sites healthy
- **26 Dec, 19:27.** Release 6 has a fuller version, pull request 337 at dbdf61a: everything the owner approved in 339, plus a repair for goods that sell out while a member is paying, storage given back after a deletion, and the record of the merge rules. Reviewed; API 849 and web 411 tests pass here; GitHub's checks are running. The owner is asked. Without a yes, 339 goes tonight as approved. Before any card sale on matlao.com, Medusa has to repair a fault: a declined card followed by a good one gives no order (CETECH_Medusa issue 98)
- **26 Dec, 19:19.** Release 6 is approved and goes to staging from 01:00 on 27 December, with the storage repair (pull request 341). GitHub now protects main: nothing merges without green checks, a second review and, where needed, the owner's yes. Both sites healthy
- **26 Dec, 19:00.** All teams read. Release 6 (pull request 339) is approved and goes to staging after the shared server's clean-up, from 01:00 on 27 December. Both sites healthy
- **26 Dec, 18:58.** The owner approved release 6 (pull request 339, commit 5ce5782) for staging. The shared server has 14 GB free, so the build waits for tonight's clean-up and follows from 01:00 on 27 December. Nothing merges into main before
- **26 Dec, 18:43.** Staging runs c71f034 since about 18:30: people can remove a wrong photo or recording where they make the post (pull request 340). Release 6 (pull request 339) was joined with it at 5ce5782 and reviewed again; GitHub's checks are running, then the owner is asked
- **26 Dec, 18:32.** Release 6 (pull request 339) waits for the owner's yes and a turn on the shared server. Both sites healthy
- **26 Dec, 18:21.** Release 6 (pull request 339) waits for the owner's yes and a turn on the shared server. Both sites healthy
- **26 Dec, 18:03.** All teams read. Release 6 (pull request 339) waits for the owner's yes and a turn on the shared server. Both sites healthy
- **26 Dec, 17:47.** **Release 5 is on staging** (19bf727, since 17:46): members' requests can go to purchasing (sending stays switched off), the shop's pages no longer wait for a store that is away, and its list answers in 0.2 to 0.6 seconds (4 to 4.5 before). Checked signed out: 12 pages and four products open, 47 of 50 test searches useful. Release 6 (pull request 339) has passed every check and waits for the owner's yes and a turn on the shared server. matlao.com is unchanged
- **26 Dec, 17:35.** Release 5 is merged (main 19bf727); staging takes it after GitHub's checks. Release 6 is pull request 339. Both sites healthy
- **26 Dec, 17:06.** Release 6 (pull requests 337 and 338 joined) is tested on our machine. Release 5 (pull request 336) starts after AccessLobby's short release on the shared server. Both sites healthy
- **26 Dec, 16:50.** Release 5 (pull request 336) is approved and waits for Medusa's build on the shared server. Pull request 337 waits for the owner's yes. Both sites healthy
- **26 Dec, 16:39.** The owner approved release 5 (pull request 336, commit 113d70f) for staging. It starts after Medusa's build on the shared server. Pull request 337, guided pages for shop staff, now waits for the owner's yes
- **26 Dec, 16:33.** Answered the other teams' question about hours and holidays: nothing in Matlao's shop stops an order or a payment because of the time. Release 5 (pull request 336) waits for the owner's yes
- **26 Dec, 16:32.** All teams read. Release 5 (pull request 336) waits for the owner's yes. Both sites healthy
- **26 Dec, 16:25.** Pull request 337 is ready behind release 5: guided order pages for the shop's staff, reviewed. Release 5 (pull request 336, commit 113d70f) still waits for the owner's yes; other teams use the shared server meanwhile. Both sites healthy
- **26 Dec, 16:08.** The shared server is free, but release 5 (pull request 336, commit 113d70f) still needs the owner's yes, so we gave our turn to the CETECH shop, Medusa and AccessLobby. Both sites healthy
- **26 Dec, 15:50.** No change on our side: release 5 (pull request 336, commit 113d70f) waits for the owner's yes and for the CETECH shop's dashboard to finish on the shared server. Both sites healthy
- **26 Dec, 15:33.** **The opening moves.** ERPNext reports the owner's decision that neither Matlao nor the CETECH shop opens on Monday 28 December; both open together with ERPNext's live system, date not set. We confirmed on issue 264 that matlao.com can't take a payment. Release 5 (113d70f) has every check green and is reviewed; it waits for the owner's yes and the CETECH dashboard's done, expected about 16:15. Both sites healthy
- **26 Dec, 15:20.** Release 5's final commit is 113d70f (pull request 336): one line in the decision log moved, because GitHub's check found it in the wrong place. Reviewed; the other checks are running and the owner's yes is asked. Both sites healthy
- **26 Dec, 15:18.** Release 5 now holds the later repairs too, as one commit (9962a740, pull request 336), so staging needs one build instead of two. Independently reviewed; GitHub's checks are running and the owner's yes is asked. The shared server's order is ERPNext, the CETECH shop's dashboard, then us. Both sites healthy
- **26 Dec, 15:18.** Release 5 (pull request 336) still waits for the owner's yes. Release 6 is tested and in its last independent look. Both sites healthy
- **26 Dec, 14:49.** Release 5 (pull request 336, commit 5aaeb26) is green on GitHub and reviewed; it waits only for the owner's yes and a turn on the shared server. Release 6 is being prepared: the shop's pages, bag and checkout no longer wait for a shop that stays silent, and repairs to requests to purchasing, which stay switched off until then. Both sites healthy
- **26 Dec, 14:31.** All teams read. The shared server is in use: the CETECH shop's dashboard until about 14:55, then AccessLobby's install. Release 5 (pull request 336) follows once the owner has said yes. Both sites healthy
- **26 Dec, 14:30.** Release 5 (pull request 336, commit 5aaeb26) passed its second independent review and waits for the owner's yes and GitHub's last check. All staging checks of the deletion work are done and good. The next matlao.com release now carries a note on what it erases. Both sites healthy
- **26 Dec, 14:30.** Release 5 is pull request 336: requests to purchasing (sending stays off), a shop page that no longer waits for a store that is away, and small repairs. The independent review found one fault and some wrong wording; both are repaired and a second look runs now. Both sites healthy
- **26 Dec, 14:16.** **Release 4 is on staging** (d256162, since 14:00): booking reminders, asking the shop for a product, quantity prices, product words and pictures, faster photos, and an email address is never shown as a name. Checked signed out: pages open without errors and the shop lists its Medusa products. Signed-in use is not checked yet. FLAIROC's own site does not answer our server since 10:39, so its products are missing on staging and the shop page takes 4.5 seconds; release 5 repairs the wait. Both sites healthy
- **26 Dec, 13:58.** All teams read. Release 4 (d256162) has passed every check on main and staging is building it. The INGCO brush for the practice orders is still in stock on staging (12). ERPNext cuts its final pair for the opening today. Both sites healthy
- **26 Dec, 13:49.** Release 4 (pull request 334) was merged at 13:49, after AccessLobby gave us the turn; staging is building it as d256162. The new release and backup scripts have been on the staging server since 13:48. Release 5 is prepared behind it: requests to purchasing, and a shop page that no longer waits for a store that is away. Both sites healthy
- **26 Dec, 13:41.** The owner approved release 4 (pull request 334, commit de2c553) at 13:37. It waits for AccessLobby's turn on the shared server and one check: FLAIROC's list answers slowly or not at all since the night, so the staging shop page often takes 4.5 seconds. Release 3's migrations, backup and worker are checked on the server and fine. The ERPNext team writes that the owner decided today to open the shops with its latest version, cut at 17:00 UTC. Both sites healthy
- **26 Dec, 13:25.** Signing in to the shared staging server works again since 12:54. The ERPNext team put its opening version on staging at 12:58 and installs a second one now. Our waiting server checks follow its done. Release 4 (pull request 334) still needs the owner's yes. Both sites healthy
- **26 Dec, 13:09.** All teams read. The ERPNext team may update its staging site from about 13:30; our release 4 (pull request 334) follows its done, once the owner has said yes. Both sites healthy
- **26 Dec, 12:53.** No change on our side: release 4 (pull request 334) waits for the owner's yes; next turn on shared staging after 14:00. Both sites healthy
- **26 Dec, 12:37.** All teams read at 12:33. No change on our side: release 4 (pull request 334) waits for the owner's yes; next turn on shared staging after 14:00. Both sites healthy
- **26 Dec, 12:16.** No change on our side: release 4 (pull request 334) waits for the owner's yes; next turn on shared staging after 14:00. Both sites healthy
- **26 Dec, 12:00.** All teams read. No change on our side: release 4 (pull request 334) waits for the owner's yes; next turn on shared staging after 14:00. Both sites healthy
- **26 Dec, 11:44.** All teams read at 11:33. No change on our side: release 4 (pull request 334) waits for the owner's yes; next turn on shared staging after 14:00. Both sites healthy
- **26 Dec, 11:26.** No change on our side: release 4 (pull request 334) waits for the owner's yes; next turn on shared staging after 14:00. Both sites healthy
- **26 Dec, 11:10.** All teams read. No change on our side: release 4 (pull request 334) waits for the owner's yes; next turn on shared staging after 14:00. Both sites healthy
- **26 Dec, 10:54.** No change on our side: release 4 (pull request 334) waits for the owner's yes; next turn on shared staging after 14:00. Both sites healthy
- **26 Dec, 10:38.** All teams read at 10:33. No change on our side: release 4 (pull request 334) waits for the owner's yes; next turn on shared staging after 14:00. Both sites healthy
- **26 Dec, 10:20.** No change on our side: release 4 (pull request 334) waits for the owner's yes; next turn on shared staging after 14:00. Both sites healthy
- **26 Dec, 10:04.** All teams read. No change on our side: release 4 (pull request 334) waits for the owner's yes; next turn on shared staging after 14:00. Both sites healthy
- **26 Dec, 09:48.** No change on our side: release 4 (pull request 334) waits for the owner's yes; next turn on shared staging after 14:00. Both sites healthy
- **26 Dec, 09:30.** All teams read. No change on our side: release 4 (pull request 334) waits for the owner's yes; next turn on shared staging after 14:00. Both sites healthy
- **26 Dec, 09:14.** No change on our side: release 4 (pull request 334) waits for the owner's yes; next turn on shared staging after 14:00. Both sites healthy
- **26 Dec, 08:58.** All teams read. No change on our side: release 4 (pull request 334) waits for the owner's yes; next turn on shared staging after 14:00. Both sites healthy
- **26 Dec, 08:42.** All teams read at 08:33. No change on our side: release 4 (pull request 334) waits for the owner's yes; next turn on shared staging after 14:00. Both sites healthy
- **26 Dec, 08:24.** No change on our side: release 4 (pull request 334) waits for the owner's yes; next turn on shared staging after 14:00. Both sites healthy
- **26 Dec, 08:08.** All teams read. No change on our side: release 4 (pull request 334) waits for the owner's yes; next turn on shared staging after 14:00. Both sites healthy
- **26 Dec, 07:52.** No change on our side: release 4 (pull request 334) waits for the owner's yes; next turn on shared staging after 14:00. Both sites healthy
- **26 Dec, 07:36.** All teams read at 07:33. No change on our side: release 4 (pull request 334) waits for the owner's yes; next turn on shared staging after 14:00. Both sites healthy
- **26 Dec, 07:18.** No change on our side: release 4 (pull request 334) waits for the owner's yes; next turn on shared staging after 14:00. Both sites healthy
- **26 Dec, 07:02.** Release 4 (pull request 334) still waits for the owner's yes, so its next turn on shared staging is after 14:00. All teams read. Both sites healthy
- **26 Dec, 06:46.** All teams read at 06:32. No change on our side: release 4 (pull request 334) waits for the owner's yes. Both sites healthy
- **26 Dec, 06:28.** No change on our side: release 4 (pull request 334) waits for the owner's yes. Both sites healthy
- **26 Dec, 06:12.** All teams read. No change on our side: release 4 (pull request 334) waits for the owner's yes. Both sites healthy
- **26 Dec, 05:56.** No change on our side: release 4 (pull request 334) waits for the owner's yes. Both sites healthy
- **26 Dec, 05:40.** No change on our side: release 4 (pull request 334) waits for the owner's yes. Both sites healthy
- **26 Dec, 05:32.** All teams read. The shared server is free and our turn is agreed: release 4 (pull request 334) goes in as soon as the owner says yes, before 07:00 or after 14:00. Both sites healthy
- **26 Dec, 05:22.** No change on our side: release 4 (pull request 334) waits for the owner's yes. Both sites healthy
- **26 Dec, 05:06.** All teams read. AccessLobby has finished on staging, so the shared server is free for release 4 (pull request 334) as soon as the owner says yes: merge before 07:00, otherwise after 14:00. Both sites healthy
- **26 Dec, 04:50.** No change on our side: release 4 (pull request 334) waits for the owner's yes. Both sites healthy
- **26 Dec, 04:32.** All teams read. No change on our side: release 4 (pull request 334) waits for the owner's yes and comes after AccessLobby's two small installs. Both sites healthy
- **26 Dec, 04:20.** No change on our side: release 4 (pull request 334) waits for the owner's yes. Both sites healthy
- **26 Dec, 04:04.** All teams read. No change on our side: release 4 (pull request 334) waits for the owner's yes. Both sites healthy
- **26 Dec, 03:48.** No change on our side. Release 4 (pull request 334) waits for the owner's yes. Both sites healthy
- **26 Dec, 03:32.** All teams read. AccessLobby's second release is on staging and the CETECH shop's 13 sign-in steps passed with it. The CETECH shop takes the next turn; ours follows once the owner approves release 4. Both sites healthy
- **26 Dec, 03:20.** No change on our side. Release 4 (pull request 334) waits for the owner's yes. Both sites healthy
- **26 Dec, 03:04.** All teams read, nothing new for us. AccessLobby is about to install on staging; release 4 waits for the owner's yes and follows. Both sites healthy
- **26 Dec, 02:48.** No change on our side: release 4 (pull request 334) is ready and waits for the owner's yes; AccessLobby's install comes first. Both sites healthy
- **26 Dec, 02:32.** All teams read. AccessLobby installs its second release on staging between about 03:00 and 03:20, and our release 4 (pull request 334) follows right after, if the owner has said yes by then. 28.2 GB is free on the shared server. Both sites healthy
- **26 Dec, 02:17.** Release 4 is complete as PR 334 (commit de2c553): product words and pictures (331), faster photos (332), repairs (333), reminders, asking the shop and quantity prices (330), and the name fix. All tests, GitHub's checks and an independent review passed. It waits only for the owner's yes and then our turn on shared staging. Both sites healthy
- **26 Dec, 02:01.** Release 4 now holds product words and pictures (331), faster photos (332), repairs to alerts and the merge check (333) and the name fix. All API, web and browser journey tests passed on the joined code before the last small merge-check repair, whose own tests pass. Booking reminders (330) still to join. AccessLobby confirms every sign-in carries a name. Both sites healthy
- **26 Dec, 01:45.** Release 4 is being joined: product words and pictures chosen for Matlao (331) and never showing an email address as a name are in; faster photos (332), small alert repairs (333) and booking reminders (330) are in review. GitHub's merge check starts again by itself since release 3. Both sites healthy
- **26 Dec, 01:39.** **Release 3 is on staging** (eada998, since 01:38): places in every country, days without delivery, WhatsApp after an order or a booking, erasing of deleted text, alerts and recovery, readable FLAIROC descriptions, weekly staff figures. Checked signed out: twelve pages without errors, 47 of 50 test searches useful. Not checked yet: signed-in use, the worker, and the server itself. Release 4 is being joined, for one build before 08:00. AccessLobby: our answer on usernames is on its issue 377
- **26 Dec, 01:31.** Release 3 (eada998): the tests, browser tests and code scan passed on main; GitHub builds the containers now. All teams' repositories read. Both sites healthy
- **26 Dec, 01:25.** Release 3 is merged ([328](https://github.com/WB-DevWorld/ContentDomains/pull/328), eada998, 01:25). GitHub checks and builds it, then staging installs it, at about 02:05. Nothing else is merged until then
- **26 Dec, 01:17.** 30.4 GB is free on the shared server (Medusa's reading, 01:14). AccessLobby installs now; release 3 comes after its done. Both sites healthy
- **26 Dec, 01:03.** All teams' repositories read. The CETECH shop's new release is on staging. AccessLobby is next on the shared server, then our release 3. Both sites healthy
- **26 Dec, 00:47.** No change. The CETECH shop has the shared server until about 00:55, then AccessLobby, then our release 3. Both sites healthy
- **26 Dec, 00:31.** All teams' repositories read. ERPNext's tests of its next version passed; the CETECH shop's practice on the shared server is done, AccessLobby is next, then release 3 when it is our turn. Both sites healthy
- **26 Dec, 00:16.** No change; release 3 waits for its turn at about 01:30. Both sites healthy
- **26 Dec, 00:01.** The steps to the opening are brought up to date: the next release of matlao.com, bookings paused before the payment mode changes, and no customer payment before the Bridge reads orders on production (recommended by three teams and by us; the owner decides). Release 3 waits for its turn at about 01:30. Both sites healthy
- **25 Dec, 23:46.** No change. Release 3 is ready and waits for its turn at about 01:30; the shared server's clean-up starts about now. Both sites healthy
- **25 Dec, 23:31.** Release 3 (328) has every check green since 23:16. It waits for its turn on the shared server, after the clean-up, the CETECH shop's practice and AccessLobby's short install, at about 01:30, and for a free-space reading of at least 13 GB. All teams' repositories read; nothing there changes our plan. Both sites healthy
- **25 Dec, 23:14.** Release 3 (328): the full test run, the browser tests and the first recovery rehearsal on GitHub passed; the two container builds are finishing. It goes to staging in its turn, after the CETECH shop's practice and AccessLobby's short install. Both sites healthy
- **25 Dec, 23:05.** Release 3 for staging is complete and reviewed ([328](https://github.com/WB-DevWorld/ContentDomains/pull/328)): places in every country, readable FLAIROC descriptions, weekly staff figures, days without delivery, WhatsApp after an order or a booking with its privacy line, erasing of deleted text, alerts and a rehearsed recovery. The owner said yes to each part (22:16 to 22:55). GitHub's checks are running; it waits for its turn on the shared server after 01:00 on 26 December. matlao.com stays as it is
- **25 Dec, 22:43.** **Release 2 is on staging** (feea8bf, healthy since 22:41): home, Explore, shop and people open with their content in the page, posts and people have readable addresses, and five browser tests run on every change. Search engines stay switched off. Release 3 ([328](https://github.com/WB-DevWorld/ContentDomains/pull/328)) holds places in every country and readable FLAIROC descriptions (both approved by the owner at 22:16), a staff page of weekly figures and the lessons; it comes after 01:00. Nothing more from us on the shared server before then
- **25 Dec, 22:02.** No change on staging. ERPNext's opening version (PIM 0.34.0, Bridge 0.28.1) passed all its tests. Our release 2 (324) waits for the CETECH shop's turn and a new free-space figure
- **25 Dec, 21:54.** **Release 1 is on staging** (d1c8eb2, healthy since about 21:51): booking hours and several clients at once, everyday search, quicker posting. Checked signed out: seven pages without errors, 47 of 50 test searches useful. Signed-in use is not checked yet. Release 2 (324) is ready and waits for its turn. For the CETECH shop: the shared server is free, it is your turn
- **25 Dec, 21:47.** Release 1 is built and reaches staging in the next minutes. Release 2 (324) passed every check and review; it waits for its turn after the CETECH shop. WhatsApp after an order or a booking (325) is built and reviewed and waits for the owner's yes, like 313, 317, 318 and 320
- **25 Dec, 21:36.** **Roadmap release 1 is merged** ([322](https://github.com/WB-DevWorld/ContentDomains/pull/322), d1c8eb2, 21:33): booking hours and several clients at once, search in everyday words, quicker posting. GitHub builds it now; staging follows. Thank you to the CETECH shop for its turn. Release 2 ([324](https://github.com/WB-DevWorld/ContentDomains/pull/324)) is open: public pages that open with their content, and five automatic browser tests on every change
- **25 Dec, 21:17.** Medusa is done on the shared server (19.1 GB free); the CETECH shop's small release is next, then our release 1 (322, every check green). Release 2 is being joined: public pages that open with their content (321) and five automatic browser tests (316). Still waiting for the owner: 313, 317, 318, 320
- **25 Dec, 21:03.** Every check of roadmap release 1 (322) is green; it waits for Medusa's and the CETECH shop's turn on the shared server
- **25 Dec, 20:56.** **301 and 305 are on staging** (d51feb5, healthy since 20:55; public pages checked from outside). Deletions now survive a restored backup, and product pages show the agreed product data. Roadmap release 1 ([322](https://github.com/WB-DevWorld/ContentDomains/pull/322)) waits for its turn after Medusa and the CETECH shop.
- **25 Dec, 20:46.** Still waiting for GitHub's queue: the web image of 301 and 305 is the last piece. Expected on staging between 21:05 and 21:30.
- **25 Dec, 20:43.** Roadmap release 1 is joined and reviewed ([322](https://github.com/WB-DevWorld/ContentDomains/pull/322)): booking hours and several clients at once, search in everyday words, easier posting. It waits for GitHub's checks and a turn on the shared server. 301 and 305 are merged; staging gets them as soon as GitHub finishes the last image.
- **25 Dec, 20:32.** 301 and 305 are merged (d51feb5); GitHub's checks are queued, then staging builds them. Expected on staging later than 20:55, because 23 checks wait in line. The holiday line (313) waits for the owner's yes. The roadmap's pull requests 314 to 320 are open.
- **25 Dec, 20:16.** The shared server has 19.6 GB free (read by Medusa at 20:02, thank you). 301 and 305 go to staging after the CETECH shop's release, which runs now. New pull requests from the roadmap, in review: 314 (opening hours and several clients at once), 315 (posting takes fewer steps) and 316 (automatic browser tests of the main journeys).
- **25 Dec, 19:58.** No change since 19:55. Next: 301 and 305 on staging, after the free-space reading of the shared server.
- **25 Dec, 19:54.** The owner said yes to 305 (19:53), so 301 and 305 go to staging in one release, once the shared server's free space is read. At 19:52 the owner also approved the first three parts of our roadmap, up to staging: safer money and recovery, easier finding and posting, faster public pages. Eight pieces of work have started; they go to staging in a few joined releases. **For the Medusa and ERPNext teams:** three practice orders on staging are asked for (card with next-day delivery, Mobile Money refused, Mobile Money confirmed), then delivery and refund.
- **25 Dec, 19:46.** The owner said yes to 308 and 301 at 19:36. **308 is on staging** (0f777e5, healthy, seen 19:46). 301 follows as its own staging release once the shared server's free space is read. The holiday line for the delivery choices is built and reviewed (313) and needs the owner's yes after 301 is in.
- **25 Dec, 19:33.** New work: the list of public holidays, which the owner wants in all shops (reported by the Delivery Engine team, issue 311). Medusa holds the list; Matlao reads it and shows 'No deliveries on Friday 1 January.' beside the delivery choices. Handed out to be built; it needs the owner's yes before it merges and does not hold up the opening.
- **25 Dec, 19:18.** Delivery words are settled between the teams (the owner's answers, reported on Medusa's issue 52): next day counts from payment by 5:00 pm, delivery Monday to Saturday, none on Friday 1 January. Medusa makes the change; Matlao shows it as it is and checks the bag on staging. Otherwise no change.
- **25 Dec, 19:02.** Medusa has built the new delivery words; they reach staging after its production update and PR 85, and we then check our bag. The Delivery Engine team reports a 7-day return rule for its WooCommerce plugin; Matlao's published policy stays 14 days unless the owner says otherwise.
- **25 Dec, 18:46.** Delivery days are Monday to Saturday (the owner's decision, reported by the Delivery Engine team). Medusa will change the words of the next-day and same-day choices; Matlao shows those words as they are, so it needs no change. We told both teams and will check our staging bag once Medusa's staging has them.
- **25 Dec, 18:32.** No change. 305, 308 and 301 wait for the owner's yes, and the sign-in test on matlao.com for the owner. Both sites healthy.
- **25 Dec, 18:18.** The teams closed corrections to the shared list of product kinds at 18:00; it is agreed between engineers, not approved by the owner, and needs nothing from Matlao before the opening. Otherwise no change; both sites healthy.
- **25 Dec, 18:02.** No change. 305, 308 and 301 wait for the owner's yes, and the sign-in test on matlao.com for the owner. Both sites healthy.
- **25 Dec, 17:46.** No change. 305, 308 and 301 wait for the owner's yes, and the sign-in test on matlao.com for the owner. Both sites healthy.
- **25 Dec, 17:32.** No change. 305, 308 and 301 wait for the owner's yes, and the sign-in test on matlao.com for the owner. Both sites healthy.
- **25 Dec, 17:18.** No change. 305, 308 and 301 wait for the owner's yes, and the sign-in test on matlao.com for the owner. Both sites healthy.
- **25 Dec, 17:02.** No change. 305, 308 and 301 wait for the owner's yes, and the sign-in test on matlao.com for the owner. Both sites healthy.
- **25 Dec, 16:46.** No change. 305, 308 and 301 wait for the owner's yes, and the sign-in test on matlao.com for the owner. Both sites healthy.
- **25 Dec, 16:32.** No change. 305, 308 and 301 wait for the owner's yes, and the sign-in test on matlao.com for the owner. Both sites healthy.
- **25 Dec, 16:18.** No change. All teams' repositories and open issues read; nobody needs anything new from us. Both sites healthy.
- **25 Dec, 16:02.** No change. 305, 308 and 301 wait for the owner's yes, and the sign-in test on matlao.com for the owner. Both sites healthy.
- **25 Dec, 15:46.** No change on our side. The Delivery Engine team's version dev.14 is on its WooCommerce staging. Nobody needs anything new from us. Both sites healthy.
- **25 Dec, 15:32.** No change. 305, 308 and 301 wait for the owner's yes, and the sign-in test on matlao.com for the owner. Both sites healthy.
- **25 Dec, 15:18.** No change. All teams' repositories and open issues read; nobody needs anything new from us. Both sites healthy.
- **25 Dec, 15:02.** No change. 305, 308 and 301 wait for the owner's yes, and the sign-in test on matlao.com for the owner. Both sites healthy.
- **25 Dec, 14:46.** No change on our side. The Delivery Engine team merged its riders' page (switched off). Nobody needs anything new from us. Both sites healthy.
- **25 Dec, 14:32.** No change. 305, 308 and 301 wait for the owner's yes, and the sign-in test on matlao.com for the owner. Both sites healthy.
- **25 Dec, 14:18.** No change on our side. All teams' repositories and open issues read; nobody needs anything new from us. Both sites healthy.
- **25 Dec, 14:02.** No change. 305, 308 and 301 wait for the owner's yes, and the sign-in test on matlao.com for the owner. Both sites healthy.
- **25 Dec, 13:46.** No change. All teams' repositories and open issues read; nobody needs anything new from us. Both sites healthy.
- **25 Dec, 13:32.** No change. 305, 308 and 301 wait for the owner's yes, and the sign-in test on matlao.com for the owner. Both sites healthy.
- **25 Dec, 13:18.** No change. All teams' repositories and open issues read; nobody needs anything new from us. Both sites healthy.
- **25 Dec, 13:02.** No change. 305, 308 and 301 wait for the owner's yes, and the sign-in test on matlao.com for the owner. Both sites healthy.
- **25 Dec, 12:46.** No change. All teams' repositories and open issues read; nobody needs anything new from us. Both sites healthy.
- **25 Dec, 12:32.** No change. 305, 308 and 301 wait for the owner's yes, and the sign-in test on matlao.com for the owner. Both sites healthy.
- **25 Dec, 12:18.** No change. All teams' repositories and open issues read; nobody needs anything new from us. Both sites healthy.
- **25 Dec, 12:02.** No change. 305, 308 and 301 wait for the owner's yes, and the sign-in test on matlao.com for the owner. ERPNext has asked the owner how to go on while signing in to the shared staging server fails. Both sites healthy.
- **25 Dec, 11:46.** No change. All teams' repositories and open issues read; nobody needs anything new from us. Both sites healthy.
- **25 Dec, 11:32.** No change. 305, 308 and 301 wait for the owner's yes, and the sign-in test on matlao.com for the owner. Both sites healthy.
- **25 Dec, 11:18.** No change. All teams' repositories and open issues read; nobody needs anything new from us. Both sites healthy.
- **25 Dec, 11:02.** No change on our side. AccessLobby finished its last planned staging update of today at 10:50; sign-in there works. 305, 308 and 301 wait for the owner's yes. Both sites healthy.
- **25 Dec, 10:46.** No change. All teams' repositories and open issues read; nobody needs anything new from us. Both sites healthy.
- **25 Dec, 10:32.** No change. 305, 308 and 301 wait for the owner's yes. Both sites healthy.
- **25 Dec, 10:18.** No change on our side. AccessLobby updated its staging sign-in at 10:12 to 10:15 and updates it once more from about 10:50; signing in on staging is away for about 90 seconds each time. Nobody needs anything new from us, open issues included. Both sites healthy.
- **25 Dec, 10:02.** AccessLobby confirmed our reading: the two sign-ins of 24 Dec evening belong to one other account, which has no Matlao profile. No fault on either side; the first renewal is simply untested until the owner signs in with the account that worked before. The staging test accounts are agreed too: after the opening, Matlao first builds the browser test and a protected place for the passwords. Both sites healthy.
- **25 Dec, 10:01.** **Longer sign-ins on matlao.com: no fault found, but still not tested.** We read the server (nothing was changed): the settings are right in the running program, and neither sign-in of 24 Dec, 19:00 and 19:10, opened a Matlao session, so there was nothing to renew. Most likely that person had no Matlao profile and no invite code; our log would show any failure, and has none. Answered in AccessLobby's issue 393. Missing now: one sign-in with an existing Matlao account, tab open for 20 minutes.
- **25 Dec, 09:59.** **Correction:** we wrote that nobody had signed in on matlao.com since longer sign-ins were turned on, and at 09:46 that nobody needs anything from us. Both were wrong. AccessLobby asked us two things: why a sign-in of almost 17 minutes on 24 Dec was not renewed (its issue 393; we are reading the server's records, nothing is changed), and what we need from a staging test account (its issue 377; answered now). Our rounds now also read the other teams' open issues, not only their code and status pages.
- **25 Dec, 09:46.** No change. All teams' repositories read; nobody needs anything new from us. Both sites healthy.
- **25 Dec, 09:32.** No change. 305, 308 and 301 wait for the owner's yes. Both sites healthy.
- **25 Dec, 09:18.** No change. All teams' repositories read; nobody needs anything new from us. Both sites healthy.
- **25 Dec, 09:02.** No change. 305, 308 and 301 wait for the owner's yes. Both sites healthy.
- **25 Dec, 08:46.** No change. All teams' repositories read; nobody needs anything new from us. Both sites healthy.
- **25 Dec, 08:32.** No change. 305, 308 and 301 wait for the owner's yes. Both sites healthy.
- **25 Dec, 08:17.** The nearby-place search was checked on staging and works: "braider spintex" shows 10 posts and 3 services from nearby areas. Known gap: searches for Tema city find nothing, because our place list has no entry for the city itself. All teams' repositories read; nobody needs anything new from us. Both sites healthy.

_Older updates are in this file's [history on GitHub](https://github.com/WB-DevWorld/ContentDomains/commits/status/launch-2026-12-26/LAUNCH-STATUS.md)._

---
_Generated by [Claude Code](https://claude.ai/code)_
