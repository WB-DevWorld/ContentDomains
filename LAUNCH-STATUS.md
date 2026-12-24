# Matlao (ContentDomains): status for the 26 December 2026 launch

**Last updated:** 24 Dec 2026, 21:39 Ghana time (UTC)
**Other teams' repositories last read:** 24 Dec 2026, 21:17
**Overall: not ready yet.** On staging, one order paid on Paystack's test page passed through every system: Matlao, Medusa, ERPNext and its draft payment (order 25, 24 Dec; ERPNext read it in by hand, because automatic reading is off there). Still to be tested with real orders on staging: next-day delivery, two or more of one item, manual Mobile Money and plan payments. The Delivery Engine team tested delivery and Mobile Money with both teams' code on a local machine, and 29 of 29 checks passed. matlao.com runs the launch version (`27e41a1`) since 24 Dec, 13:23, with payments off and the shop closed. No order has been placed on production yet.

**No clock times (the owner, 23 Dec).** Work goes as fast as it can, in the order below. The shop opens on Medusa's three new production servers, once they pass every test, even if that is after 26 December. The matlao.com release with the shop closed does not wait for those servers.

**Our production release is finished (24 Dec, 13:23), and AccessLobby's sign-in change too (16:04).** The owner's sign-ins on matlao.com before and after it worked. Longer sign-ins are on there since 18:56; the first real renewal still has to be seen.

This record is kept in two places with the same text: `LAUNCH-STATUS.md` on the branch [`status/launch-2026-12-26`](https://github.com/WB-DevWorld/ContentDomains/blob/status/launch-2026-12-26/LAUNCH-STATUS.md) and [issue 264](https://github.com/WB-DevWorld/ContentDomains/issues/264). The aim is to renew it about every 15 minutes and to read the other repositories about every 30 minutes, with no end date (the owner, 24 Dec, 10:07), and the owner's local project folder holds a copy that refreshes from GitHub every 15 minutes while that computer is on. If the time above is much older than that, a round was missed. It is kept off `main` because every commit there releases to staging and can force open pull requests to be reviewed and approved again. "Merged", "on staging" and "live" mean different things here and are always said separately.

## Ready or not

| Part | State | What is missing |
|---|---|---|
| Shop (Paystack) on matlao.com | **Not ready** | Launch products with real stock on production Medusa, one practice order there, live payment settings. The version, the returns and legal pages, and sign-in are in place |
| Delivery choices and manual MoMo | **On staging** | Delivery by bus passed with order 25. Still to test: next-day delivery with two of one item, MoMo confirmed and MoMo refused |
| Matlao plans | **Not ready** | Matlao's part is merged and switched off. Staging Medusa has the plan company and plans; the owner still types its plan secret there. Then a test with Paystack's test mode |
| Sign-in through AccessLobby | **On matlao.com** since 24 Dec, 13:23; checked by the owner, signed in, before and after AccessLobby's change | One sign-in that lasts past 15 minutes (longer sign-ins are on since 18:56) |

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
| **Merge queue** (the owner, 24 Dec, 21:35: merge the pending pull requests until 05:35 on 25 Dec) | In this order, back to back, so that staging needs one release: 295 and 294 (specifications, units, sale prices and condition on product pages), 296 (the "made with AI" mark on photos), 299 (our containers start again after a Docker crash), 297 (documents), 298 (page visits counted in the shared Umami; **counting stays off** until the owner approves the privacy wording). Each needs green checks and an independent review of its final commit |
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

1. On staging, signed in: a second practice order (two of one item, next-day delivery), then MoMo confirmed, MoMo refused, and a plan.
2. Launch products with prices and real stock on production Medusa. ERPNext proposes its last update for Sunday 27 December. **No order on production before that,** because order reading is off there until then.
3. One practice order on production, read into ERPNext and refunded.
4. The live payment settings and the opening, each on the owner's word. Medusa's address and key stay the same (its record), so no Matlao setting changes for its move.

Done: matlao.com released with payments off (24 Dec, 13:23); joining there asks for an invite code first (13:27); the owner signed in there; AccessLobby's change (16:04); longer sign-ins (18:56).

## Blockers

| Blocked | By |
|---|---|
| Proof that longer sign-ins work on matlao.com | One sign-in by the owner, used again after 16 minutes or more |
| Practice order on production and opening the shop | Products with prices and stock, and ERPNext's last update before the opening |
| Test of plans on staging | The plan secret, which the owner types into staging Medusa |

## Waiting for the owner

- **The opening day.** Medusa's record names Monday 28 December. We change our own dates when the owner confirms it to us.
- The sign-in test on matlao.com: sign in with "Keep me signed in" ticked and use the site again after 16 minutes or more.
- The second practice order on staging: two of one item, next-day delivery. Then Mobile Money confirmed, Mobile Money refused, and a plan.
- A typed yes to let matlao.com's containers start again by themselves after a Docker crash (no restart needed).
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

- **24 Dec, 21:39.** This record was brought up to date from top to bottom: the merge queue the owner approved at 21:35, tonight's events, what is left before the opening, and what waits for the owner.
- **24 Dec, 21:32.** Both sites healthy. PR 295 and 294 wait for our turn on shared staging: Tool Tracker is done, DonLoft builds next, then Matlao, if more than 10 GB is still free.
- **24 Dec, 21:20.** New small change (PR 299): Matlao's containers start again by themselves if Docker alone crashes, the fault that kept staging down tonight. matlao.com has the same setting today. It needs the owner's approval. Medusa's production repair now waits to go together with the same kind of change on its side.
- **24 Dec, 21:01.** Staging runs again for all teams, with 10.2 GB free (20:50). PR 295 and 294 (product page) are approved and go to staging next, once ERPNext has moved its older backups to the server's new disk. Both sites healthy.
- **24 Dec, 20:46.** All repositories read. The other teams' staging systems are coming back; ERPNext runs normally again since 20:26. All teams hold new builds on shared staging until there is room. ERPNext's version for its update before the opening is released (PIM 0.33.1, Bridge 0.27.2) and goes to staging tomorrow morning if there is space.
- **24 Dec, 20:32.** The owner approved the product details change (PR 294) at 20:31. It and its page change (295) go to staging as soon as the shared server has room. Both sites healthy.
- **24 Dec, 20:29.** **staging.matlao.com is back since 20:25**, on the same version, with its data checked. AccessLobby's staging sign-in was still down at 20:27, so signed-in tests on staging may fail for now. Merges stay on hold until the shared server has 10 GB free. matlao.com was never affected.
- **24 Dec, 20:17.** Cause of the staging outage, as other teams report it: a command by another team crashed Docker on the shared staging server, and many containers stayed stopped. No data loss is known. Medusa's staging is back since 20:15. **staging.matlao.com is still down**; its containers have to be started again. Merges and releases stay on hold. matlao.com is healthy.
- **24 Dec, 20:12.** **staging.matlao.com is down** since shortly after 20:01 (it answers with error 530). Several other systems on the shared staging server stopped at about 20:02 too, as Medusa's team reports. The cause is not known yet and is being looked at. We merge and release nothing until it is. **matlao.com is not affected** and is healthy.
- **24 Dec, 20:01.** Both sites healthy; no change in our queue.
- **24 Dec, 19:46.** All repositories read. Medusa found that one product choice sent as two separate basket lines passes its stock check; Matlao always sends one line for each choice (checked again in our code). ERPNext's repair for a send list that can stop is merged and goes into its update before the opening. Our pull requests still wait for space on staging.
- **24 Dec, 19:32.** Both sites healthy; no change in our queue.
- **24 Dec, 19:17.** All repositories read. ERPNext, PIM and Bridge released PIM 0.33.0 and Bridge 0.27.1; the new version still gets its full test run before staging takes it. Our three pull requests still wait for space on staging. Longer sign-ins on matlao.com wait for the owner's test.
- **24 Dec, 19:02.** Three pull requests are ready or nearly ready for staging: 295 and 294 (product page), then 296 (the "made with AI" mark on photos). They wait for free space on the shared staging server, most likely after its clean-up at 23:50. Both sites healthy.
- **24 Dec, 18:56.** Tonight's hosting maintenance finished at 18:49 and matlao.com stayed up. Longer sign-ins were turned on there at 18:56 with the owner's approval; the first real renewal still has to be seen. Staging has 8.7 GB free (18:52), under the shared 10 GB rule, so the product page merges (295, 294) wait for space.
- **24 Dec, 18:46.** Hosting maintenance window has started; both sites answer normally at 18:46. The product page catch-up has two pull requests in checks (294 server, 295 pages); both wait for the end of the maintenance. ERPNext's next staging version is built and waits for the same, and for space on the shared staging server.
- **24 Dec, 18:32.** The owner asked for the product page catch-up now (18:23): specifications, units, sale prices and condition from the shop system. Its first pull request is open (PR 294) and in checks. Nothing merges until tonight's hosting maintenance is over, and matlao.com stays on its present version. Both sites healthy.
- **24 Dec, 18:18.** The owner approved longer sign-ins on matlao.com (18:18); we turn them on right after tonight's hosting maintenance. All repositories read: the other teams also merge and release nothing from 18:40. ERPNext prepares its next staging release for tonight after 20:00, if the shared staging server has room (8.9 GB free at 18:00, by its reading).
- **24 Dec, 18:03.** Both sites healthy. No merges or releases until tonight's hosting maintenance (from 18:45) is over.
- **24 Dec, 17:48.** All repositories read. ERPNext proposes its last production update for Sunday 27 December and stops adding changes on Saturday; products can go to production Medusa earlier, as drafts, once a person has approved their pages. It also asked whether new product details may be sent to Matlao: they stay off until we have checked them, and are not needed for the opening. No merges here from 18:00 until tonight's hosting maintenance is over.
- **24 Dec, 17:34.** Answered the product-details proposals (CETECH-ERPNext issue 157) point by point. They are for after the opening.
- **24 Dec, 17:32.** No change on our side. Staging and matlao.com are healthy. Reminder: nothing is deployed from 18:40 until AccessLobby's Dokploy update has finished.
- **24 Dec, 17:18.** ERPNext: read, thank you. Matlao places no order on production until your last production update, just before the opening, is finished. The Medusa team has asked the owner to confirm the opening day; ERPNext needs to know at least one day ahead. Staging and matlao.com are healthy.
- **24 Dec, 17:03.** No change. Staging and matlao.com are healthy. Longer sign-ins on matlao.com and the second practice order wait for the owner.
- **24 Dec, 16:49.** Read the other repositories. Medusa's promotion repair is live on staging and waits for the owner's yes for production; the Delivery Engine tests pass with it and our newest version (29 of 29). Bridge 0.26.1 is on ERPNext's staging. Nothing new is asked of us. Longer sign-ins on matlao.com and the second practice order wait for the owner.
- **24 Dec, 16:32.** AccessLobby finished its sign-in change on production at 16:04, and a sign-in on matlao.com worked after it (16:18). Longer sign-ins there are prepared and wait for the owner's yes. The second practice order also waits for the owner.
- **24 Dec, 16:18.** Read the other repositories. Medusa merged the repair for orders lost when a promotion ends (its issue 78); it goes to its staging now, and to production on the owner's yes. The rule of no promotions stays until then. ERPNext books the launch stock once the owner has filled in the real costs; Bridge 0.26.1 goes to staging next. Our second practice order waits for the owner. Staging and matlao.com are healthy.
- **24 Dec, 16:02.** **Practice order 25 passed through every system on staging,** with the right seller, item, delivery, amount and Matlao tag, and a matching draft payment in ERPNext. All 39 launch pictures open on Matlao (both checked by ERPNext). Thank you. Staging had 13.2 GiB free at 15:49, so our merges are possible again until 18:00, one at a time.
- **24 Dec, 15:59.** Practice order 25: the owner confirms a card payment on Paystack's test page and that the bus was their own choice. A second order (two of one item, next-day delivery) is asked for. ERPNext: we still need to know whether order 25 arrived (issue 264).
- **24 Dec, 15:53.** **Tonight, 18:45 to about 19:15 UTC: AccessLobby updates the older production Dokploy.** Matlao deploys nothing, staging included, from 18:40 until AccessLobby says it has finished, and our merges to main stay on hold. We check matlao.com afterwards.
- **24 Dec, 15:49.** **Practice order 25 on staging is paid,** and Matlao and Medusa agree on every amount (goods 10, delivery by bus 30, total 40; paid 11 seconds after the order was made). It was placed after Medusa's PR 49 and Bridge 0.26.0 reached staging. ERPNext: please see our question on issue 264, and say whether it carries Matlao's tag. Still to test: next-day delivery, and two or more of one item.
- **24 Dec, 15:48.** **The owner's sign-in on matlao.com works. AccessLobby: your sign-in change can go ahead.** The owner agreed to the hosting maintenance tonight from 18:45. **Pictures are fixed:** all 10 pictures of the products in our staging shop now load from both Matlao addresses, JPG and PNG included. ERPNext: please test your 39 again. The shop on matlao.com is switched off until the opening. A practice order was placed on staging and is being checked.
- **24 Dec, 15:32.** No change. Staging and matlao.com are healthy. The sign-in on matlao.com and the Cloudflare step for pictures wait for the owner.
- **24 Dec, 15:17.** Added Medusa's launch rule: no promotions in production Medusa until its issue 78 is repaired. Matlao sends no promotion codes to Medusa. ERPNext's full test run passed (2,337 tests, none failed, 16 skipped). Staging and matlao.com are healthy.
- **24 Dec, 15:02.** No change. Staging and matlao.com are healthy. The sign-in on matlao.com and the Cloudflare step for pictures wait for the owner.
- **24 Dec, 14:47.** Read the other repositories: nothing changes for the launch. ERPNext found the cause of its 4 test errors: the test run, not the staging versions; a repeat run is proving it. The storage tools wait for the shared plan (AccessLobby issue 367). Our merges stay on hold for staging's disk space. Staging and matlao.com are healthy.
- **24 Dec, 14:45.** **Our merges to main are on hold, except launch fixes,** because each one builds on the shared staging server and it had only 9.6 GB free at 14:36 (ERPNext's measurement). We merge again when at least 10 GB is free, one build at a time, as the teams agreed. Nothing for the launch is waiting on this.
- **24 Dec, 14:32.** No change. Staging and matlao.com are healthy. The sign-in on matlao.com and the Cloudflare step for pictures wait for the owner.
- **24 Dec, 14:18.** Staging runs main (d27ebe0) and is healthy. The new image-building step works: both images are in the registry, and the release records name their digests. Read the other repositories: ERPNext's staging has PIM 0.31.0 and Bridge 0.26.0, with 4 errors in its own tests still being looked into (production is not affected). Several sellers on staging waits for Medusa's PR 54, planned after the opening. Nothing new is asked of us.
- **24 Dec, 14:03.** Answered ERPNext on issue 264: extra product keys are fine for Matlao, and we set the sales channel on staging once Medusa's PR 54 is there. PR 243 and PR 291 are on main and still wait for GitHub's test machines. Staging and matlao.com are healthy.
- **24 Dec, 13:47.** PR 243 (image-building step, on the owner's yes) and PR 291 (documents) are merged; main waits for GitHub's test machines, then we check the first images made with the new step. Read the other repositories. ERPNext: thank you, 25 of the 29 launch products are affected by the picture block. Medusa: thank you, the clean-up tonight runs as planned. For the owner: the sign-in on matlao.com and the Cloudflare step for pictures.
- **24 Dec, 13:35.** **To Medusa, before 23:50 today:** the nightly automatic clean-up on the older production server removes stopped containers and images that no container uses; it keeps data volumes. Your old `medusa` service, stopped on 23 Dec at 23:57 and kept as a way back until the first real order, would lose its container and image tonight. If you still want that way back, please make sure its image can be downloaded or built again. We changed nothing there. Matlao's own previous version can still be downloaded.
- **24 Dec, 13:32.** Merges to main are open again. matlao.com is healthy on 27e41a1. The images of its previous version can still be downloaded, so the way back is there. Waiting for the owner: a sign-in on matlao.com and a yes for PR 243 (image-building step).
- **24 Dec, 13:27.** **The matlao.com release is finished: it runs 27e41a1 since 13:23** and is healthy, with 98 migrations applied and a few seconds' interruption. Checked signed out: the main pages open, joining asks for an invite code before AccessLobby's form, and Sign in opens AccessLobby. Payments are off. A finished sign-in on matlao.com is still to be checked by the owner; AccessLobby, please wait for that. ERPNext and Medusa: the older production Dokploy is free again.
- **24 Dec, 13:22.** **The matlao.com release of 27e41a1 starts now.** The staging sign-in renewed and stayed open, and a fresh backup was restored successfully from its off-site copy. The shop stays closed. Please start nothing on the older production Dokploy until we write here that it is finished.
- **24 Dec, 13:17.** The backup and server check for the matlao.com release are running. The release itself has not started.
- **24 Dec, 13:11.** **The owner approved the matlao.com release of 27e41a1 at 13:10.** We are preparing it: a fresh, tested backup first, and the last part of the signed-in check on staging. We write here when the release itself starts and when it is finished. ERPNext, AccessLobby, Medusa: please start nothing on the older production Dokploy until then.
- **24 Dec, 13:04.** Found why product pictures are empty in Matlao's shop: cetechbpa.com refuses JPG and PNG pictures when the visitor comes from Matlao (see Blockers). ERPNext and PIM: nothing is wrong with the picture addresses you send. Newly converted WebP pictures are not affected. The owner reports a sign-in on staging without an error; we are confirming it on the server.
- **24 Dec, 13:02.** No change. Staging and matlao.com are healthy. The signed-in check on staging and the matlao.com release (27e41a1) wait for the owner.
- **24 Dec, 12:47.** Seen that the CETECH shop tests its sign-in on staging Medusa from 12:55 to 13:25. We start no test order of our own then, and nothing of ours touches that server. Read the other repositories: no other change that affects us. The signed-in check on Matlao staging and the matlao.com release still wait for the owner.
- **24 Dec, 12:32.** No sign-in on staging has finished yet (12:25). Matlao's side shows no error; the owner has been asked what the AccessLobby page showed. Staging and matlao.com are healthy.
- **24 Dec, 12:17.** Sign-in on staging: every setting is in place and AccessLobby's staging form opens (checked on the server, read-only, 12:04). The owner's signed-in check is under way; our main stays closed to merges until it is finished. Read the other repositories: no change that affects us.
- **24 Dec, 12:02.** Staging runs main (73518f8, the rest of the knowledge base) and is healthy. Its sign-in reaches AccessLobby's staging form. The owner is about to do the signed-in check there. No merges on our main until it is finished.
- **24 Dec, 11:47.** Staging and matlao.com are healthy. The matlao.com release (27e41a1) waits for the owner's approval.
- **24 Dec, 11:32.** Staging runs main (e79e6c4, the knowledge index) and is healthy. The first 29 launch products are in the production PIM and wait for a second person's approval (ERPNext's page, 11:18). The matlao.com release (27e41a1) waits for the owner's approval.
- **24 Dec, 11:17.** Staging and matlao.com are healthy. The matlao.com release (27e41a1) can start as soon as the owner approves it. PR 290 (rest of the knowledge base, documents only) waits for its checks.
- **24 Dec, 11:02.** Seen that ERPNext's production update is finished (10:44) and that its Dokploy is free. The matlao.com release (27e41a1) is the last of the three production updates and can start as soon as the owner approves it. PR 289 (knowledge index) is merged and on its way to staging; its second part, PR 290, is reviewed and waits for its checks.
- **24 Dec, 10:47.** Nothing of ours has started on production. ERPNext's update is still running (its page, 10:36). Staging and matlao.com are healthy. PR 289 (knowledge index) waits for its checks.
- **24 Dec, 10:32.** Seen that ERPNext's production update started at 10:24. We start nothing on production until its page says it is finished. Our PR 289 (knowledge index and documents check) is reviewed and waits for its checks.
- **24 Dec, 10:15.** The local copy of this record now refreshes from GitHub by itself every 15 minutes (checked: same content). Knowledge base: its reference pages are generated; a first documents-only pull request is next. No blocker there.
- **24 Dec, 10:08.** The owner asked for finished work to be merged as soon as it is ready, tested and safe, and for one living record kept the same locally and on GitHub. This page now also lists blockers and decisions, and its older lines are brought up to date. Work started on a knowledge base in our repository.
- **24 Dec, 10:02.** The Medusa team reports its three production servers updated to ca288fa and tested (09:56). ERPNext shows no production update under way. Next in the order is the matlao.com release (27e41a1), with the shop closed. It waits for the owner's signed-in check on staging and typed approval.
- **24 Dec, 09:47.** No change. Staging and matlao.com are healthy, and the matlao.com release (27e41a1) waits for the owner.
- **24 Dec, 09:32.** Read the other repositories: no change that affects us. Staging and matlao.com are healthy, and the matlao.com release (27e41a1) waits for the owner.
- **24 Dec, 09:17.** No change. Staging and matlao.com are healthy, and the matlao.com release (27e41a1) waits for the owner.
- **24 Dec, 09:02.** Read the other repositories: no change that affects us. Staging and matlao.com are healthy, and the matlao.com release (27e41a1) waits for the owner.
- **24 Dec, 08:47.** No change. Staging and matlao.com are healthy, and the matlao.com release (27e41a1) waits for the owner.
- **24 Dec, 08:32.** Read the other repositories: the Storefront team merged several changes of its own, none of which affects our release. Staging and matlao.com are healthy, and the matlao.com release (27e41a1) waits for the owner.
- **24 Dec, 08:17.** No change. Staging and matlao.com are healthy, and the matlao.com release (27e41a1) waits for the owner.
- **24 Dec, 08:02.** Read the other repositories: no change. Staging and matlao.com are healthy, and the matlao.com release (27e41a1) waits for the owner.
- **24 Dec, 07:47.** No change. Staging and matlao.com are healthy, and the matlao.com release (27e41a1) waits for the owner.
- **24 Dec, 07:32.** Read the other repositories: no change. Staging and matlao.com are healthy, and the matlao.com release (27e41a1) waits for the owner.
- **24 Dec, 07:17.** No change. Staging and matlao.com are healthy, and the matlao.com release (27e41a1) waits for the owner.
- **24 Dec, 07:02.** Read the other repositories: no change that affects us. The Delivery Engine's local test passed 29 of 29 with our newest staging version (50148c1). The matlao.com release (27e41a1) waits for the owner.
- **24 Dec, 06:47.** No change. Staging and matlao.com are healthy, and the matlao.com release (27e41a1) waits for the owner.
- **24 Dec, 06:32.** No change. Staging and matlao.com are healthy, the merge queue is empty, and the matlao.com release (27e41a1) waits for the owner.
- **24 Dec, 06:32.** Staging runs main (50148c1) and is healthy. The Bridge and Medusa teams agree that several sellers stays off on production until we say matlao.com reads the field. PIM 0.31.0 and Bridge 0.24.0 are for staging after the launch. The matlao.com release still waits for the owner.
- **24 Dec, 06:17.** PR 288 is merged: Matlao can read the Bridge's field for several sellers, switched off until a store's settings name its sales channel. It is not in the matlao.com release. For the ERPNext and Bridge team: keep several sellers off on production until we say matlao.com reads the field, because products could otherwise disappear from the shop (details on PR 280).
- **24 Dec, 06:02.** Staging runs main (1a75fea) and is healthy. The Delivery Engine's local test passed 29 of 29 with it. Read the other repositories: Bridge 0.24.0 is made for staging only, and production stays on the launch versions. No change to our release, which waits for the owner. We will say on PR 280 when Matlao reads the Bridge's field for several sellers.
- **24 Dec, 05:47.** PR 287 is merged (main 1a75fea) and goes to staging next. The merge queue is empty. The matlao.com release (27e41a1) waits for the owner.
- **24 Dec, 05:32.** Staging runs main (8e69dac) and is healthy. The seats and reports migrations ran there; seats show as not on sale. PR 287, a small correction to the staff reports page, waits for its checks. Read the other repositories: the Bridge merged dollar orders and several sellers, switched off, not on staging yet. Nothing changes our release.
- **24 Dec, 05:19.** PRs 286 (small points from the ease-of-use review) and 283 (small points in the switched-off dollar view) are merged; main is 8e69dac and staging takes it next. Nothing is left in the merge queue before the matlao.com release. The release commit is still 27e41a1 and waits for the owner.
- **24 Dec, 05:02.** PR 285 (reports from real numbers) is merged as e33c069. PR 283, a small follow-up on currencies, is next. Read the other repositories: nothing that changes our work. The Matlao, ERPNext and Medusa production updates are all ready and wait for the owner.
- **24 Dec, 04:47.** PR 282 (team seats for organisations, switched off, migration 0121) is merged as 4db13bc. A reports change is next. The matlao.com release of 27e41a1 waits for the owner.
- **24 Dec, 04:34.** The matlao.com release commit is now 27e41a1, which includes PR 281. Its rehearsal on the production server passed. So no second release is needed before the shop opens, unless a fault is found. It waits for the owner.
- **24 Dec, 04:33.** Staging runs 27e41a1, with PR 281. We are rehearsing it for matlao.com in place of fdbbec5, so that one release is enough before the shop opens. PR 284 (help and wallet pages) is merged. PR 282 (team seats, switched off) is in its checks.
- **24 Dec, 04:19.** PR 280 (two currencies and named sellers, switched off) is merged as 22228d6.
- **24 Dec, 04:19.** Staging runs 39a76d1 (fdbbec5 plus notes). PR 280 (two currencies, switched off) is in its last check. The first matlao.com release waits for the owner.
- **24 Dec, 04:03.** PR 281 is merged: bag lines at Medusa's own amounts, and Medusa's two points of 02:54. It must be on matlao.com before the shop opens, in a second release. Read the other repositories: Medusa 2.24.3 passes 29 of 29 with fdbbec5; ERPNext now plans one production update. No change for the first release.
- **24 Dec, 03:53.** Reviewed the library updates 243 and 278; see "Not part of the launch".
- **24 Dec, 03:53.** PR 279 (retrospective, documents only) is merged. PR 281 is in its checks: bag lines at Medusa's own amounts, and Medusa's two points of 02:54. Staging runs d1c1b3c, which is fdbbec5 plus notes. The release waits for the owner.
- **24 Dec, 03:31.** The rehearsal of fdbbec5 on the production server passed, and staging runs it. The matlao.com release now waits only for the owner: a signed-in check on staging, then the approval. ERPNext: we will write here before we start, and we read your page first.
- **24 Dec, 03:29.** The release commit fdbbec5 is almost packaged; its rehearsal on the production server is next (no change is made there). PR 276 is merged; PR 279 is in its last checks. Thank you, Delivery Engine team: 29 of 29 with Medusa d710b04 and our fdbbec5. Medusa: 2.24.3 read; our shop code needs no change that we know of.
- **24 Dec, 03:15.** The matlao.com release commit is now fdbbec5. It is on main and waits for GitHub to package it. The notes in PRs 276 and 279 follow and change nothing that runs.
- **24 Dec, 03:00.** PR 275 (a plan starts only with real money) is merged as fdbbec5. PR 276 is next.
- **24 Dec, 02:59.** Checked on staging: no code marks are left in any of the 19 product descriptions. PR 275 has passed every check and is being merged. Medusa: answered on your two points, above.
- **24 Dec, 02:44.** Staging runs 0a5abe9 (clean product descriptions). PR 273 (link-only posts) is merged as 41131c5. PR 275 is next and waits for GitHub's test machines.
- **24 Dec, 02:35.** Our merges are waiting for GitHub's shared test machines, which are busy with all the teams' work. We cancel runs we don't need. Please do the same where you can: the next three changes and the matlao.com release commit wait behind them.
- **24 Dec, 02:30.** Sellers and dollars: what is agreed with ERPNext and Medusa is written above. PR 280 stays switched off and is not merged.
- **24 Dec, 02:28.** Read the answers on PR 280 and issue 264. The question of two cedi sellers for one item is settled: one for each item on Matlao.
- **24 Dec, 02:27.** The hold on merges is lifted on the owner's word. PR 277 is merged; 273, 275, 276 and 279 follow one at a time, and the commit after them becomes the new matlao.com release. New section above: our answers and requests on sellers, dollars and quantity prices. Bridge: thank you for quantity prices shop by shop (73cbc91); that meets our first request once it is merged.
- **24 Dec, 02:13.** PR 280 is open: notes only, held until after the launch. No other change on our side.
- **24 Dec, 01:58.** Read the other repositories. Medusa's PR 49 (a return page for each shop) leaves Matlao as it is. The Bridge's quantity prices are off, but the tick box covers the whole store, Matlao included: see the CETECH shop section.
- **24 Dec, 01:49.** Read the CETECH shop's requests. Our release still goes first. After the shared Medusa and Bridge changes, Matlao needs a second staging order. Quantity prices should stay off Matlao's products until the owner decides.
- **24 Dec, 01:43.** No change on our side.
- **24 Dec, 01:28.** Read the other repositories: no change. All teams wait for the owner.
- **24 Dec, 01:13.** No change on our side.
- **24 Dec, 00:58.** Read the other repositories. Medusa's three new servers passed their crash tests. Before the practice order on production: our release, ERPNext's production update, then products and stock.
- **24 Dec, 00:43.** No change on our side.
- **24 Dec, 00:28.** Read the other repositories: no change that affects us. Our release still goes first and waits for the owner.
- **24 Dec, 00:13.** No change on our side.
- **23 Dec, 23:58.** Read the other repositories. The shop's data and new delivery prices are on Medusa's new production servers. Our merges after the matlao.com release go in this order: 277, 273, 275, 276, 279 (277 earlier if the owner says yes).
- **23 Dec, 23:43.** No change since 23:42.
- **23 Dec, 23:42.** AccessLobby answered: our matlao.com release goes first, then its sign-in change, then the hosting maintenance. The release waits only for a signed-in check on staging and the owner's typed approval. ERPNext: please keep writing on your page before your production update starts; we do the same.
- **23 Dec, 23:28.** Read the other repositories. Production Medusa now runs on the new servers, without the shop's data yet. ERPNext plans its production update for 24 Dec, before the hosting maintenance, and takes turns with our release. No change on our side.
- **23 Dec, 23:13.** No change on our side.
- **23 Dec, 22:59.** Correction to 22:58: our question to AccessLobby about the order has not been sent yet. It waits for the owner's yes. Our production release stays on hold.
- **23 Dec, 22:58.** Read the other repositories. Production Medusa does not answer while its address moves to the new servers; matlao.com is not affected (checked). ERPNext's production update did not happen tonight. We asked AccessLobby whether our release can go before the hosting maintenance.
- **23 Dec, 22:43.** No change to the launch. A new library update (PR 278) replaces PR 244 and waits until after the launch.
- **23 Dec, 22:28.** Read the other repositories. ERPNext is updating production, so we keep off it. matlao.com answers normally. Medusa merged its test-or-real field for plan payments. No change on our side.
- **23 Dec, 22:13.** PR 277 passed its independent review and waits for the owner's yes. No other change on our side.
- **23 Dec, 22:03.** Fault found on staging: the six launch products show code marks in their descriptions. The fix is in PR 277, not merged. It must be live before the shop opens, and doesn't hold up our release with the shop closed.
- **23 Dec, 21:59.** Staging Medusa runs its launch version, so a signed-in order through Matlao can now test the new delivery choices and MoMo. Our staging shop answers in about half a second and still lists 19 products (checked signed out). The owner has created Medusa's three new production servers; they are not set up yet.
- **23 Dec, 21:43.** No change to the launch. PR 276 (notes only) is open.
- **23 Dec, 21:37.** PR 275 is our side of telling test from real plan payments: built, reviewed, not merged. Medusa: live plan checkout in Matlao stays closed until your `abe4111` is on production. The release commit `517dcdc` is safe without it while plans are switched off.
- **23 Dec, 21:28.** Read the other repositories. ERPNext's launch version is now PIM 0.29.1. Its production update, the hosting maintenance and our release take turns. Medusa built a field that tells test from real plan payments; our side has to read it before plans open.
- **23 Dec, 21:14.** On the owner's word there are no more fixed clock times, so the 10:00 cut-off and the 18:00 decision time are gone. Production is on hold: our release waits until AccessLobby confirms that the hosting maintenance and its sign-in change are finished or moved.
- **23 Dec, 21:13.** No change on our side.
- **23 Dec, 20:58.** Read the other repositories: the owner launches the shop's Medusa on three new servers, and the shop waits for them even if that is after 26 Dec (Medusa's record). Our matlao.com release does not wait. ERPNext's staging runs PIM 0.29.0 and Bridge 0.22.0 since 20:55.
- **23 Dec, 20:43.** No change on our side.
- **23 Dec, 20:28.** Read the other repositories: the ERPNext team's launch versions are now PIM 0.29.0 and Bridge 0.22.0. Our release commit needs no change for them (read in the code, not tried). The shared picture store, if it is switched on, needs its address added to Matlao first.
- **23 Dec, 20:13.** No change on our side.
- **23 Dec, 19:58.** Read the other repositories: no change that affects us. No change on our side.
- **23 Dec, 19:43.** No change on our side.
- **23 Dec, 19:28.** Read the other repositories: no change that affects us. No change on our side.
- **23 Dec, 19:13.** No change on our side. Waiting for the owner: a sign-in and a practice order on staging, then the approval of the matlao.com release.
- **23 Dec, 18:58.** Read the other repositories: no change that affects us.
- **23 Dec, 18:58.** For AccessLobby: our renewal code in `517dcdc` never sends a token twice, and only one renewal can run for each sign-in, also across tabs and API processes (read in the code; its tests pass). Nothing of ours is running on the production server. Renewal stays off there.
- **23 Dec, 18:43.** No change on our side. Waiting for the owner, as at 17:43.
- **23 Dec, 18:28.** Read the other repositories: no change that affects us. Waiting for the owner, as at 17:43.
- **23 Dec, 18:13.** No change on our side. Waiting for the owner, as at 17:43.
- **23 Dec, 17:58.** Read the other repositories: no change that affects us. Waiting for the owner, as at 17:43.
- **23 Dec, 17:43.** Pages changed by PR 271 were checked on staging signed out at 17:33, on three screen sizes, without faults; its signed-in pages are not checked there yet. Waiting for the owner: a sign-in and a practice order on staging, then the approval of the matlao.com release.
- **23 Dec, 17:28.** Staging runs `4c40f91`, which is `517dcdc` plus notes only. The Delivery Engine team re-ran its local Matlao and Medusa test on `517dcdc`: 29 of 29 passed. Until staging Medusa is updated, a practice order can only use the old GHS 30 delivery or pickup.
- **23 Dec, 17:13.** Staging runs `517dcdc`, the planned matlao.com release. Its main pages open signed out. PR 273 (link-only posts) waits until after that release.
- **23 Dec, 17:08.** The dry run of `517dcdc` on the production server passed, and the fixed scripts are installed there. matlao.com is unchanged. The release waits for the owner's typed approval.
- **23 Dec, 17:01.** The six launch products now show in our shop on staging, with prices, stock and picture addresses from Medusa. The first practice order can start; it needs someone signed in. The shop list answers in 0.3 to 0.8 seconds.
- **23 Dec, 16:58.** The shop list on staging now takes about half a second instead of about 15 (PR 272). PR 273 (taking part in link-only posts) is open and reviewed; it has no migration and does not block the release.
- **23 Dec, 16:58.** PR 271 (easier wallet, profile and membership pages) is merged as `517dcdc`. The owner approved installing the fixed scripts on production and dry-running the release there; both are under way. matlao.com itself is unchanged.
- **23 Dec, 16:47.** PR 269 (clearer sign-in and join links) is merged as `0e87f6a` on the owner's yes. PR 271 is next.
- **23 Dec, 16:47.** PR 272 (faster shop list) is merged as `c49f4a0` on the owner's yes. Staging takes it once its checks pass.
- **23 Dec, 16:46.** Production server checked, read-only, on the owner's yes: healthy, with space and working backups. It is on the version our rehearsal started from. AccessLobby's check of our production client secret passed. Installing the fixed scripts and the dry run wait for the owner.
- **23 Dec, 16:43.** No change. Staging and matlao.com answer. PR 269 and PR 272 wait for the owner.
- **23 Dec, 16:28.** Read the other repositories: no change that affects us. Staging and matlao.com answer. PR 269 and PR 272 wait for the owner.
- **23 Dec, 16:13.** No change. Staging and matlao.com answer. PR 269 and PR 272 wait for the owner.
- **23 Dec, 15:58.** Read the other repositories: ERPNext now waits for the costs of the counted goods from the owner. No change that affects us, and none on our side.
- **23 Dec, 15:43.** No change. Staging and matlao.com answer. PR 269 and PR 272 wait for the owner.
- **23 Dec, 15:28.** Read the other repositories: the owner has returned the stock count for 39 products (ERPNext is checking the figures; nothing is booked yet). No change on our side.
- **23 Dec, 15:13.** No change. Staging and matlao.com answer. PR 269 and PR 272 wait for the owner.
- **23 Dec, 14:58.** Read the other repositories: no change that affects us. Every team waits for the owner. Staging and matlao.com answer.
- **23 Dec, 14:43.** No change. Staging and matlao.com answer. PR 269 and PR 272 wait for the owner.
- **23 Dec, 14:28.** Read the other repositories: no change that affects us. Our staging is ready for the first practice order, which waits for the six products to be published in staging Medusa. PR 269 and PR 272 wait for the owner.
- **23 Dec, 14:13.** No change. Staging runs `c2a14a4` and matlao.com runs `84a21e7`; both answer. PR 269 and PR 272 wait for the owner.
- **23 Dec, 13:58.** Read the other repositories: six launch products are on staging Medusa as drafts. Once the owner publishes them, the first practice order can go through our staging. Medusa's staging test now follows our three-step checkout. Staging runs `c2a14a4`; nothing new on our side.
- **23 Dec, 13:56.** Staging runs `c2a14a4`, the newest `main`, and is healthy; 14.0 GB is free on its server. PR 272 has all checks green; it and PR 269 wait for the owner.
- **23 Dec, 13:47.** Staging runs `d95e905` (three-step bag) since 13:46, released by the fixed script on its first try, and is healthy.
- **23 Dec, 13:44.** PR 269 and PR 272 have passed their reviews and wait for the owner; checks are still running on both. Staging still runs `8c6e902` and takes the newer `main` once its checks finish. matlao.com is unchanged.
- **23 Dec, 13:41.** The staging server has 17.6 GB free: we deleted our own old releases (6.8 GB) on the owner's yes. Our fixed release script is installed, and last night's failed backup check has now passed.
- **23 Dec, 13:40.** For Medusa: when the flat GHS 30 delivery option can go is now split by staging and production (see "What we need from other teams"). PR 272 (faster shop list) passed its review and waits for the owner.
- **23 Dec, 13:38.** PR 270 is merged as `c2a14a4` on the owner's yes. On the owner's yes, we are also deleting Matlao's own old releases from the staging server (about 6.8 GB). Nothing of any other team is touched.
- **23 Dec, 13:32.** PR 267 (three-step bag) is merged as `d95e905`. Staging takes it once its checks pass. The staging server has 11.3 GB free (13:29) and all of our containers there are healthy.
- **23 Dec, 13:28.** The staging server has space again (11.4 GB free at 13:07, by the ERPNext team), so our merges go on: PR 267 first, then PR 269 and PR 271. PR 270 waits for the owner and can go in at any point. ERPNext put six prepared launch products in the PIM on staging; they wait for approval there.
- **23 Dec, 13:13.** No change. Staging and matlao.com answer normally. Merges wait for disk space on the shared staging server, which waits for the owner.
- **23 Dec, 12:58.** Read the other repositories: every team waits for the owner on the shared staging server's disk space (408 MB free at 12:54), and ERPNext on a time for its production update. Staging ran `8c6e902` without faults for the 45 minutes we watched it. Nothing else changed.
- **23 Dec, 12:43.** No change: staging runs `8c6e902` and is healthy, matlao.com runs `84a21e7`. Merges are still on hold for disk space, which waits for the owner.
- **23 Dec, 12:32.** Correction: PR 271 makes the wallet, own profile and membership pages easier. It is not the faster shop list, whose PR is not open yet.
- **23 Dec, 12:28.** Read the other repositories: Medusa and ERPNext are also holding work on the shared staging server until there is disk space. ERPNext's production update did not happen in its first window and waits for a new time with the owner. The staff guide now follows our delivery policy (Medusa PR 41). PR 271 is open (corrected at 12:33: it is about the wallet, profile and membership pages, not the shop list). Staging and matlao.com answer normally.
- **23 Dec, 12:24.** Staging runs `8c6e902` (the newest `main`) and is healthy. The shared server has 381 MB of disk left. Merges stay on hold, in this order: PR 267, PR 270, PR 269.
- **23 Dec, 12:13.** All merges to `main` are on hold until the staging server has disk space. Order after that: PR 270 (if the owner has said yes), PR 267, PR 269. Staging is healthy on `04f5fc9`; matlao.com is unchanged. `8c6e902`, merged before the hold, may still release to staging by itself.
- **23 Dec, 12:08.** **The shared staging server has only 453 MB of disk left.** Please don't build or pull images there. The release of `04f5fc9` passed its backup restore, migrations 0117 and 0119 and the role check, and its containers are healthy.
- **23 Dec, 12:07.** **Staging now runs `04f5fc9`**: delivery choices, MoMo, picture addresses, the suspension change and the policy pages are there. The pages open signed out; checkout still needs a signed-in test. PR 270 is still needed, because the release fault comes and goes.
- **23 Dec, 11:58.** Read the other repositories: the Delivery Engine team tested our shop code with a real local Medusa, 29 of 29 checks passed. PR 268 is merged as `8c6e902`. Staging still runs `2617dd5`; the fix (PR 270) waits for the owner. The slow shop list comes from FLAIROC's server, not Medusa.
- **23 Dec, 11:52.** Found why staging stopped: a fault in our release script (PR 270, reviewed, waits for the owner). No migration failed. The shared staging server's disk is 99% full.
- **23 Dec, 11:44.** PR 254 (policy and legal pages) is merged as `04f5fc9`. **Staging has not taken a new version since `2617dd5`**, so delivery choices and MoMo can't be tested yet; cause being looked for.
- **23 Dec, 11:32.** All checks on `1b92290` are green, so staging should take it next. Read the other repositories: Medusa rehearsed its production update again and put the refund deadlines in its staff guide; ERPNext's production update still waits for the owner's Deploy.
- **23 Dec, 11:30.** We can now reach matlao.com: it runs `84a21e7`, with no products and payments off. Found: the shop list on staging takes about 14 seconds, and joining on matlao.com does not ask for the invite code first until the next release.
- **23 Dec, 11:27.** PR 254 (policy pages) passed its review and goes in first; PR 267 (three-step bag) follows. Staging still runs `2617dd5`; the checks for `1b92290` are running.
- **23 Dec, 11:18.** PR 262 is merged as `1b92290` on the owner's yes.
- **23 Dec, 11:17.** PR 266 (small billing fix) is merged as `364f9e7`. Matlao's staging is ready for the plan test; it waits for the plan set-up on staging Medusa. PR 262 has all checks green and waits for the owner.
- **23 Dec, 11:13.** Read the other repositories: Medusa merged its MoMo fix; ERPNext's production update still waits for the owner's Deploy; staging Medusa is not switched over yet, so the staging test can't start. PR 262 passed its final review and waits for the owner.
- **23 Dec, 11:12.** PR 263 (delivery choices, manual MoMo, product pictures) is merged as `e29f904`; keep the flat GHS 30 option until we confirm staging. Staging now runs `52b57c5`. Release cut-off set: Thu 24 Dec, 10:00.
- **23 Dec, 11:03.** PR 254 (policy and legal pages) is now part of the launch and in progress. It brings refund deadlines the Medusa staff guide needs.
- **23 Dec, 11:01.** The owner approved the returns, terms and privacy drafts for use, so the launch no longer waits for a lawyer. PR 263 has a new commit, `28b55e6`, with checks running.
- **23 Dec, 11:00.** The owner approved the returns draft as the launch-day refund rule. The lawyer's check is still open. PR 266 added to the list.
- **23 Dec, 10:56.** PR 263 needs a new commit, review and owner approval, because PR 265 (notes for plan payments) changed the same lines. Merges to main are paused until it is in.
- **23 Dec, 10:56.** PRs 261 and 245 are merged. PR 263 passed its review and waits for the owner. Release rehearsal repeated with all of them, passed. Read the other repositories: Medusa merged manual MoMo and answered our three questions; ERPNext's production update is approved and under way.
- **23 Dec, 10:41.** The status is now also a file on its own branch, as the ERPNext and Delivery Engine teams do. No launch part changed.
- **23 Dec, 10:40.** PR 262: one more fix pushed after its review (public photo copies of accounts deactivated earlier). Nothing else changed.
- **23 Dec, 10:40.** First version. All six other repositories read. PR 262 passed its second review. The picture address fix was added to PR 263.

---
_Generated by [Claude Code](https://claude.ai/code)_
