# Plan payments through Medusa

**23 December 2026 · M-150.** The owner decided that members pay for Matlao plans through CETECH's Medusa, like the shop. BPA CETECH GLOBAL LTD sells the plans, and the money goes into the same Paystack account as the shop's. Medusa's side and the full contract are in [`docs/handover/MATLAO-PLAN-PAYMENTS.md`](https://github.com/WB-DevWorld/CETECH_Medusa) of `WB-DevWorld/CETECH_Medusa` (CM-032).

Matlao still decides who is on which plan, what it costs, when it ends and when to remind. Medusa takes one exact amount and keeps the order. It is **off** until `MATLAO_BILLING_PROVIDER=medusa`. Wallet top-ups can go the same way: see [Wallet top-ups](#wallet-top-ups). Bookings and Data & Intelligence plans charge Paystack directly whenever Matlao has its own Paystack key, so **leave `PAYSTACK_SECRET_KEY` empty on production**.

## How it works

| Step | What happens |
| --- | --- |
| Choose | `POST /api/billing/choose` makes one invoice (`provider='medusa'`) and asks Medusa to take its amount in pesewas (`POST /matlao/plan-payments`). If the answer is lost, Matlao asks once more; Medusa never makes a second payment page for an invoice. |
| Pay | The member pays by card or Mobile Money on Paystack's page. Any other address is refused. |
| Confirm | Paystack tells Medusa, which makes the order and sends Matlao a signed message at `/api/billing/medusa/webhook`. Paystack sends the browser to `/api/billing/medusa/return?reference=…`. The worker also checks every five minutes. |
| Start | On any of the three, Matlao reads the payment back (`POST /matlao/plan-payments/:invoice/check`). The plan starts, once, only on `paid` with the invoice's exact amount, captured amount and currency, and only when the payment is in Matlao's own mode (below). |

**What Medusa's answer means here**

| Answer | Matlao |
| --- | --- |
| `awaiting_payment` | Waits. Closed after 14 days unpaid. |
| `confirming` | The money has arrived. The payment link is removed, the member is told not to pay again, and paying, changing or cancelling is refused until it settles. Never closed for being unpaid. After a day without an order it goes to staff review. |
| `paid` | The plan starts. If the invoice was replaced or closed, it goes to staff review instead. |
| `refused`, or any other amount or currency | Staff review. The plan is not changed. |
| `paid`, but test money in live mode, real money in test mode, or `payment_mode` unknown | Staff review, with the reason. The plan is not started. |
| `partially_refunded`, `refunded`, `cancelled` | Staff review. **The plan is not changed automatically**; staff decide on Admin › Users. |

**Test or real money (`payment_mode`).** Medusa says for each payment whether it was `test` or `live`. In live mode Matlao shows a payment page, and starts a plan, only for `live`. In test mode it needs `test`; an older Medusa that does not send the field is accepted in test mode only. So **Medusa's `payment_mode` change must be on production before plans open there**; until then checkout answers that nothing was charged. A plan that has already started is sent to staff only in live mode, when Medusa clearly says it was test money.

**When Medusa does not answer** and a payment is waiting, Matlao changes nothing: choosing, cancelling and paying from the wallet are refused, because the member may already have paid. After a day without an answer the payment goes to staff review and the member can choose again. Staff then check it in Paystack.

If Medusa's message is lost, the worker still finds it: closed invoices are asked about until 30 days after they were made, and paid ones while their period runs, at most every six hours each.

**The member confirms first (M-190).** `choose` needs the stamp of the review the member saw. Its id is the invoice's id, so a repeated request returns the first payment. Every change, also a scheduled one or a move to Free, closes a waiting payment after asking Medusa about it.

**Renewals** are paid by the member after the usual reminders. Each is a new invoice and a new order. No card is charged automatically.

**Refunds** are made in Medusa Admin, on the order whose number Admin › Plans shows. Once staff have resolved a payment that had arrived, later refunds of the same order are not reported again, so finish the refund before resolving. After an outage, a payment that staff settled by hand can come back once as "Paid after staff closed it", with their note: check what was done before refunding it, because the plan may already have been given. A `refused` payment has no Medusa order, so refund it in Paystack.

## Settings (API and worker)

| Variable | Meaning |
| --- | --- |
| `MATLAO_BILLING_PROVIDER=medusa` | New plan payments go through Medusa. Payments already started with another provider are still finished. |
| `MATLAO_PLANS_MEDUSA_URL` | Medusa's https address. |
| `MATLAO_PLANS_SECRET` | At least 32 characters (`openssl rand -hex 32`). The same value in Medusa. Never in the repository or the browser. |
| `MATLAO_WALLET_TOPUPS` | `test` or `live`, equal to the mode: wallet top-ups go through Medusa too. Empty: they do not. |
| `MATLAO_BILLING_MODE` | `test` or `live`. Set it to match Medusa's Paystack key: `test` while Medusa has a test key. If they differ, no payment page is shown. |

A missing or wrong setting keeps plan checkout closed, logs `medusa_plans_refused` once at startup, and is named on Admin › Plans. Never the secret.

## Wallet top-ups

The owner chose on 28 December 2026 that wallet top-ups, which pay for Promote, sponsorships and extra team seats, are paid through Medusa like plans. `MATLAO_WALLET_TOPUPS` opens it and names the money allowed: `test` or `live`. It must equal `MATLAO_BILLING_MODE`, so opening plans for real money never opens the wallet. **Leave it empty on production until a lawyer has checked the wallet rules ([WALLET.md](commerce/WALLET.md)) and the owner has said yes.**

- One top-up is one Medusa payment: the plan calls above, with the top-up's id as `invoice_id`, `plan` "Wallet", `interval` "once" and `kind` "top_up". The return and message addresses are the same; Matlao finds out by the id or reference whether it is a plan or a top-up.
- The wallet is credited once, only for `paid`, the exact amount and the right kind of money. Anything else goes to Admin › Wallet, with the Medusa order's number. Staff credit or refund it by hand.
- Matlao asks Medusa before a waiting top-up is cancelled or replaced. The worker finds lost messages, late payments and refunds for 30 days. An unpaid top-up closes after a day.
- **Medusa needs** those three values accepted and a "Wallet" item (`MATLAO-PLAN-WALLET`). Until then it refuses, nothing is charged, and the member is asked to try later.
- **Open with ERPNext and the accountant:** a top-up is money held, not yet income, so its item must not be booked as a sale, and whether tax is due at the top-up or when it is spent.

Empty `MATLAO_WALLET_TOPUPS` keeps the older routes: WooCommerce if connected, and in test mode Matlao's own Paystack test key.

## Switching it on (staging first)

1. Merge and release this change (migration 0118). Nothing changes for members.
2. Medusa's side is released, its plans are set up (section 6 of the contract), and the same new secret is typed in both. In Medusa: `MATLAO_PLANS_RETURN_URL=https://<matlao host>/api/billing/medusa/return` and `MATLAO_PLANS_WEBHOOK_URL=https://<matlao host>/api/billing/medusa/webhook`.
3. Matlao: set the three values above and recreate the API, then the worker. Admin › Plans must say *Plan payments by: Medusa* and *Medusa plan payments: Ready*.
4. Paystack's webhook address stays Medusa's. Matlao needs none.
5. Production only after the owner's typed yes and a pass on staging. `check-env --production` refuses a staging address or a short secret.

**To switch off:** untick *Let members buy plans* on Admin › Plans. It works at once, and payments already started still finish. Keep the address and the secret until they have.

**Shop first, plans later.** The shop needs `MATLAO_BILLING_MODE=live` on production, and that same setting serves plans. To keep plans closed until their own yes, leave `PAYSTACK_SECRET_KEY` and the `WOOCOMMERCE_*` settings empty, leave `MATLAO_BILLING_PROVIDER` unset, keep *Let members buy plans* unticked on Admin › Plans, and untick *Members can pay for plans from the wallet* on Admin › Wallet: the wallet does not follow the first tick, so a member with wallet money could still buy a plan. The empty Paystack and WooCommerce settings also keep wallet top-ups, bookings and Data & Intelligence payments closed.

## Accept on staging, with Paystack's test card

Pass needs every line:

1. Buy a plan. The member returns to "Payment received", and Admin › Plans shows the Medusa order number.
2. Upgrade part-way. The amount on Paystack's page equals the one on `/plans/`.
3. Renew early. The end date moves on by one period.
4. Pay, then close the browser before returning. The plan starts by itself.
5. Refund part of one order and all of another in Medusa Admin. Both appear under *Payments that need a person*.
6. ERPNext has one draft Sales Order per payment for BPA CETECH GLOBAL LTD.

## Tests

`apps/api/test/medusa-plans.test.ts` plays Medusa. On 23 December Matlao was also run against the Medusa team's own code (`72ff383`) on one machine, with a pretend Paystack: purchase, upgrade, renewal with every message lost, wrong amount, late payment, part and full refund, wrong secret. The whole run was repeated on the reviewed commit `b956fb0`; Medusa's plan code has not changed since (its PR 34 is merged as `18c88d1`). On 24 December it was repeated with Matlao's PR 275 and Medusa's `6a3b246`, which says test or live: all passed, and Matlao in live mode refused Medusa's test key before any payment page. A real-money purchase was not run end to end, because Medusa refuses a live key outside production; `medusa-plans.test.ts` covers it. On 28 December it was run again with Matlao's `c88c0a64` (the confirmation before every change, M-190) and Medusa's `80c54d5`, now also with a declined card followed by a good one on the same page, the same confirmation pressed three times, and a move to Free just after paying an upgrade: all passed. Top-ups were run the same day against `80c54d5` with the small addition proposed to the Medusa team, also with a pretend Paystack: a declined then a good card, lost messages, wrong amount, late payment and refund all passed. **No plan has been paid through the real Paystack yet, not even in test mode.**
