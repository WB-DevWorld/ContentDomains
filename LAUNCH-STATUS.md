# Matlao (ContentDomains): status for the 26 December 2026 launch

**Last updated:** 25 Dec 2026, 05:32 Ghana time (UTC)
**Other teams' repositories last read:** 25 Dec 2026, 05:17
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
| **Merge queue** (the owner, 24 Dec, 21:35: merge the pending pull requests until 05:35 on 25 Dec) | **Merged 25 Dec, 00:47:** [299](https://github.com/WB-DevWorld/ContentDomains/pull/299) (holds 292, 294 to 298 and 302: product facts, the "made with AI" mark, documents, visit counting switched **off**, containers that restart after a Docker crash) and [304](https://github.com/WB-DevWorld/ContentDomains/pull/304) (privacy repair). On shared staging since 01:01 (seen from outside, signed out). **Merged 25 Dec, 02:47, on staging since 03:08:** 306 and [307](https://github.com/WB-DevWorld/ContentDomains/pull/307) (one client per seller's time; Explore finds a style in a place). **Waiting for the owner's yes:** 305 (readable product descriptions), 308 (the right reason when Mobile Money is refused; needed before it opens), 301 (removed things stay removed after a restored backup). 300 (privacy wording) waits for the owner; 278 after the opening |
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

- **25 Dec, 05:32.** No change. 309 and 310 still wait for a turn on staging. The Delivery Engine team merged its first group of plugin improvements; they are not on its staging yet. Both sites healthy.
- **25 Dec, 05:17.** No change. 309 and 310 still wait for a turn on staging. All teams' repositories read; nobody needs anything new from us. Both sites healthy.
- **25 Dec, 05:01.** No change on our side or in what other teams need from us. 309 and 310 still wait for a turn on staging. Both sites healthy.
- **25 Dec, 04:46.** No change on our side: 309 and 310 wait for a turn on staging, which needs a fresh reading of the free space there. The Storefront team merged its new checkout and phone alerts. ERPNext's audit repairs are drafts and merge after the opening. Both sites healthy.
- **25 Dec, 04:32.** 310 is reviewed, so 309 and 310 are both ready for the next staging build; 305, 308 and 301 wait for the owner's yes. All five join without conflict in a local test. ERPNext's staging update no longer starts at 06:00: it waits until signing in to the shared staging server works again. We asked whether our build can go before it. Both sites healthy.
- **25 Dec, 04:11.** All teams' repositories read at 04:11; both sites healthy. (No updates here between 03:09 and 04:11.) Our next staging build comes after ERPNext's morning update, with 309, 310 and what the owner has approved of 305, 308 and 301 by then. The Delivery Engine team tested 308 together with Medusa's Mobile Money limits on their own computer: all passed. Medusa's limits are approved and wait for its production update, which needs one setting from the owner.
- **25 Dec, 03:09.** **Staging runs 9d6eb7e (307 and 306) since 03:08 at the latest,** healthy, pages checked from outside. The search is being checked by the people who built it. The shared server is free for the next team.
- **25 Dec, 03:01.** Both sites healthy; other teams' repositories read. GitHub is still checking main (9d6eb7e) for the staging release. 301 has main in it again and waits for the owner. New and small: 309, the last rule for visit counting (still off).
- **25 Dec, 02:47.** **Merged to main: 306 (c311214) and 307 (9d6eb7e).** GitHub checks main; staging then builds 9d6eb7e once, with migrations 0127 and 0128. matlao.com does not change.
- **25 Dec, 02:46.** Both sites healthy. PRs 307, 306, 305, 301 and 308 have every check green and an independent review. 307 (asked for by the owner) and 306 go to staging as soon as Tool Tracker's build there is done. 305, 301 and 308 wait for the owner's yes.
- **25 Dec, 02:37.** **New: PR 308, needed before Mobile Money opens.** CETECH Medusa will limit manual Mobile Money (at most 10 pieces of one product, one unpaid order for each person). Our checkout would have answered with the wrong reason; now the customer reads the right one and can pay the same bag with Paystack. Its review is running; then it needs the owner's yes. PR 307 merges cleanly beside all others; its full tests are running. Medusa merged its PRs 82, 75 and 83, and its staging runs f57be45.
- **25 Dec, 02:23.** **New and next: PR 307, asked for by the owner at 02:09.** Two people can no longer pay for the same time with one seller, and Explore finds who does a style in a place ("braider osu"). Its review and checks are running; it goes to staging with 306 after Tool Tracker's build. matlao.com doesn't change until its next approved release.
- **25 Dec, 02:16.** Both sites healthy. Tool Tracker builds next on shared staging. Our next release (305 with 306) has every check green and waits only for the owner's yes to 305; if it comes after 05:00, we go after ERPNext's morning release.
- **25 Dec, 02:01.** Both sites healthy; the other teams' repositories read. Bookings with payment stay closed at the opening: an audit found that two people can pay for the same time with one seller. It is repaired before they open; the shop is not affected.
- **25 Dec, 01:46.** Both sites healthy; no change since 01:32.
- **25 Dec, 01:33.** All teams' repositories read at 01:32; both sites healthy. PRs 305, 306 and 301 have every check green and an independent review; 305 and 301 wait for the owner's yes, and all three for a slot on shared staging. ERPNext holds back formatted descriptions until 305 is live on matlao.com, so its Sunday update doesn't wait for us.
- **25 Dec, 01:17.** **matlao.com's four programs start again by themselves after a Docker crash, since 01:16** (the owner's yes, 01:15). Nothing restarted, and the site is healthy on 27e41a1. Not tested by crashing Docker there; it was tested on a throwaway computer. Nobody has signed in on matlao.com since 30-day sign-ins were switched on, so a real renewal is still unseen.
- **25 Dec, 01:16.** Both sites healthy. The owner said yes to one setting on matlao.com: its programs start again by themselves after a Docker crash. The change is being made without a restart; its result follows here. Staging's slot for 305 and 306 is asked for on AccessLobby issue 367. 301 now holds 303 too and waits for the owner.
- **25 Dec, 01:07.** **Staging runs the new main (f51d548) since 01:01 at the latest.** Checked from outside, signed out: 11 pages answer, the sign-in redirect works, the shop shows its 19 staging products, and a product page looks right at phone width. Visit counting is off. Still to check on the server: the restart setting, the photo worker and the count for the privacy repair (304).
- **25 Dec, 01:01.** Both sites healthy. GitHub is checking main (f51d548) for the staging release. Next in the queue: PR 305 (readable product descriptions, waits for the owner's yes) and PR 306 (small finish of visit counting, still off), in one release.
- **25 Dec, 00:48.** **Merged to main: PR 299 (e5bf6a5) and PR 304 (f51d548).** GitHub now checks main; shared staging then builds f51d548 once. Nothing else is merged until staging shows it. matlao.com does not change with this.
- **25 Dec, 00:46.** Both sites healthy; no change since 00:32.
- **25 Dec, 00:32.** All teams' repositories read at 00:32; both sites healthy. ERPNext updates staging today from 06:00 (PIM 0.33.1, Bridge 0.27.2). PRs 299 and 304 still wait for Tool Tracker's build on shared staging.
- **25 Dec, 00:16.** Both sites healthy. The nightly clean-up freed about 19 GB: shared staging has 29 GB free. Tool Tracker builds first; PRs 299 and 304 follow.
- **25 Dec, 00:01.** Both sites healthy; all teams' repositories read at 00:01. Ready behind PRs 299 and 304: a repair so that ERPNext's new formatted descriptions read well on our product pages; it needs the owner's yes and should reach matlao.com before ERPNext's update on Sunday.
- **24 Dec, 23:46.** Both sites healthy; no change since 23:32. PRs 299 and 304 wait for the count on shared staging at 00:07.
- **24 Dec, 23:32.** PRs 299 and 304 are fully green, reviewed and approved where needed; they wait only for our turn on shared staging after ERPNext's count at 00:07. All teams' repositories read at 23:32. ERPNext's product system can now send formatted descriptions in a later version; we are checking that our product pages show them properly.
- **24 Dec, 23:16.** Both sites healthy. New in the queue: PR 304, a small privacy repair (a deactivated account could make its posts public again by changing a collection). It merges right after PR 299, so staging needs one release for both; matlao.com gets it with its next approved release. Then PRs 301 and 303.
- **24 Dec, 23:01.** All teams' repositories read at 23:01; nothing new is asked of us. Shared staging order tonight: ERPNext's count at 00:07, then Tool Tracker, Matlao and CETECH Medusa, one at a time, done by 05:35. PR 299: only the container builds are left.
- **24 Dec, 22:46.** Both sites healthy. The merge package (PR 299) passed the full tests, CodeQL, the quality gate and the memory check; its two container builds are queued. PR 303 (hidden things stay hidden after a restored backup) joins PR 301 in the queue behind it.
- **24 Dec, 22:33.** All teams' repositories read at 22:32. The full tests of the merge package (PR 299) are running. Shared staging: DonLoft measured 9.6 GB free, so our release waits for the 23:50 clean-up and ERPNext's count at 00:07. ERPNext's version for the opening (PIM 0.33.1, Bridge 0.27.2) passed its rehearsal on a copy of production and goes to staging on 25 December from 06:00.
- **24 Dec, 22:17.** Both sites healthy. The merge package (PR 299 at 82a3eb9) waits for GitHub's checks; the queue holds 28 runs, and outdated ones are being cleared by the people who started them. PR 301 (removals stay removed after a restored backup) comes next, in its own staging release.
- **24 Dec, 22:03.** The merge package (PR 299) now includes the repair of the visit-counting fault. Review and owner approval are recorded; it waits for GitHub's checks, whose queue is busy, and for its turn on the shared staging server.
- **24 Dec, 22:01.** Both sites healthy. The checks of the merge package (PR 299) are queued at GitHub.
- **24 Dec, 21:56.** The merge queue is now one tested package (PR 299); its independent review passed and its checks are running. The review found one fault to repair before visit counting may ever be switched on; counting is off. All repositories read at 21:51. ERPNext: work for its update before the opening closes on 25 December, 20:00.
- **24 Dec, 21:40.** The oldest updates moved out of this page into its history on GitHub, because the page had almost reached GitHub's size limit. The copy on the owner's computer was checked at 21:39 and refreshes every 15 minutes.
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

_Older updates are in this file's [history on GitHub](https://github.com/WB-DevWorld/ContentDomains/commits/status/launch-2026-12-26/LAUNCH-STATUS.md)._

---
_Generated by [Claude Code](https://claude.ai/code)_
