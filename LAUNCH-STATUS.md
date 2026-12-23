# Matlao (ContentDomains): status for the 26 December 2026 launch

**Last updated:** 23 Dec 2026, 10:41 Ghana time (UTC)
**Other teams' repositories last read:** 23 Dec 2026, 10:35
**Overall: not ready yet.** Matlao's shop code is built, but delivery choices and manual MoMo are not merged, matlao.com has not been updated for the launch, and no order has gone through all the teams' systems from end to end.

This record is kept in two places with the same text: `LAUNCH-STATUS.md` on the branch [`status/launch-2026-12-26`](https://github.com/WB-DevWorld/ContentDomains/blob/status/launch-2026-12-26/LAUNCH-STATUS.md) and [issue 264](https://github.com/WB-DevWorld/ContentDomains/issues/264). The aim is to renew it about every 15 minutes and to read the other repositories about every 30 minutes, until the launch. If the time above is much older than that, a round was missed. It is kept off `main` because every commit there releases to staging and can force open pull requests to be reviewed and approved again. "Merged", "on staging" and "live" mean different things here and are always said separately.

## Ready or not

| Part | State | What is missing |
|---|---|---|
| Shop (Paystack) on matlao.com | **Not ready** | Production release, live settings, launch products and stock, practice order |
| Delivery choices and manual MoMo | **Not ready** | PR 263 review, owner's approval, test with real staging Medusa |
| Matlao plans | **Not ready** | PR 261 owner's approval, Paystack test on staging, ERPNext and Medusa set-up |
| Sign-in through AccessLobby | **On staging** | Signed-in checks on staging, then production |

Plans and manual MoMo are each decided on their own on Thu 24 Dec, 18:00. Neither holds up the shop.

## What we own

The Matlao app: shop pages, bag, checkout, orders, plans, sign-in with AccessLobby, staff pages, and the staging and production releases of matlao.com.

## Done

| What | Where it was checked |
|---|---|
| AccessLobby's sign-in changes: organisation choice, true refusal reasons, two-step reminder, seller named in the privacy notice (PR 260, `7f0bdd2`) | Merged, on staging. Checked there signed out only |
| Release rehearsal on a test database: 27 migrations from production's recorded version to `a0b751e`, and the old app still starts on the new database | Test copy with made-up data. Not on the production server |

## In progress

| What | State |
|---|---|
| PR 263: delivery choices, manual MoMo, product picture addresses for the CETECH shop site (M-151, migration 0119) | Built, `0ca508f`. Third review and checks running. Tried only against a stand-in Medusa |

## Outstanding, in order

1. Merge PR 261, then PR 263, each after the owner's approval of its exact commit.
2. Test delivery choices and MoMo on staging with the real Medusa.
3. Repeat the release rehearsal for the final commit and do a dry run on the production server.
4. Release matlao.com with the shop closed (planned Thu 24 Dec), with the owner's typed approval.
5. Turn on longer sign-ins with AccessLobby, step by step.
6. One practice order on production, then open the shop on the owner's go.

## Waiting for the owner

- Approval of PR 261 (`b956fb0`, plan payments, off until switched on). Checks and second review passed.
- Later: approval of PR 263 once its review has finished, the production release, and the live payment settings.
- Signed-in checks of the new sign-in on staging.
- Which 5 to 20 products to sell, who checks MoMo payments on the day, pickup hours and contact, and the refund rule.

## What we need from other teams

| Team | Need |
|---|---|
| Medusa | Staging running the `staging` branch with the seed, and PR 33 merged and released there |
| Medusa | Three answers about MoMo: does repeating "complete" on a finished cart return the same order? Can an order whose money was captured still expire? Is the money captured at once when staff confirm? |
| Medusa | Keep the flat GHS 30 delivery option on until PR 263 is on staging. We will say here when it can go |
| Medusa | For plans: the shared secret and addresses set on staging, and the plan products created |
| ERPNext, PIM, Bridge | Launch products, prices and stock in production Medusa, and the plan seller's set-up |
| AccessLobby | Confirm that used renewal tokens are refused before we turn on longer sign-ins |

## What other teams need from us

| Team | Need | State |
|---|---|---|
| ERPNext, PIM, Bridge | Allow the web address of the product pictures (`img-src`) | Built in PR 263, **not merged**. Allows `cetechbpa.com`, `staging.cetechbpa.com` and WordPress's picture service for those two |
| Medusa, Delivery Engine | Show the delivery choices, a MoMo waiting page, and MoMo orders as not paid until confirmed | Built in PR 263, **not merged** |
| Medusa | Matlao's side of plan payments | Built in PR 261, **not merged** |
| Medusa | Production return page address, and a time to switch the shop's store settings | Not given yet. It comes with the production release |

## Not part of the launch

- PR 262 (hide a person suspended in AccessLobby, migration 0117): built. Its second review passed at `655b854`; one fix was added since, so the final commit needs a new review. Held until after PRs 261 and 263.
- PR 254 (shop policy drafts): needs the owner and a lawyer.
- PRs 243, 244 and 245 (library updates): checks pass. Held until after the launch so that what is tested is what goes live.

## Risks

1. **Time.** Nothing has been ordered from end to end on the launch versions.
2. **Products.** Without a stock count and approved products there is nothing to sell.
3. **Real Medusa.** Delivery choices and MoMo have only met a stand-in.
4. **Production.** Matlao's production server has not been checked for this release.
5. **Sign-in length.** Until step 5 is done, people on matlao.com are signed out after about 15 minutes.

## Updates

- **23 Dec, 10:41.** The status is now also a file on its own branch, as the ERPNext and Delivery Engine teams do. No launch part changed.
- **23 Dec, 10:40.** PR 262: one more fix pushed after its review (public photo copies of accounts deactivated earlier). Nothing else changed.
- **23 Dec, 10:40.** First version. All six other repositories read. PR 262 passed its second review. The picture address fix was added to PR 263.

---
_Generated by [Claude Code](https://claude.ai/code)_
