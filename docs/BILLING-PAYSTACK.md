# Plan payments through Paystack

> **Superseded for plans, 23 December 2026 (M-150):** the owner decided plan payments go through Medusa ([BILLING-MEDUSA.md](BILLING-MEDUSA.md)). This stays in use on staging until that has passed there.

**18 December 2026 · M-119.** The owner decided "Paystack live from day one" for the invite-only pilot. Plan payments can now go straight to Paystack's hosted checkout instead of headless WooCommerce. WooCommerce stays available as a provider ([BILLING-WOOCOMMERCE.md](BILLING-WOOCOMMERCE.md), M-052), and Matlao stays the only subscription scheduler. Reasons and limits are in the [decision log](handoff/DECISIONS_LOG.md).

This covers **plans only**. The shop already pays through CETECH's Medusa Paystack provider (M-117, `services/commerce`), which is unchanged. Wallet top-ups (M-100) use Paystack too when `MATLAO_BILLING_PROVIDER=paystack` (M-142), and in test mode also when it is `medusa` (M-150): each top-up is one Paystack transaction with the reference `mtl-wallet-<top-up id>`, Paystack sends the member back to `/api/wallet/paystack/callback`, the shared webhook passes the reference on, and the worker checks waiting ones every 5 minutes and closes unpaid ones after a day. The wallet is credited only after Matlao verified the transaction (status success, same amount, currency and mode). With Paystack as the provider, Promote (M-058) and Matlao Ads (M-132) are paid from the wallet; Promote's direct card checkout stays WooCommerce-only, and declined or unspent campaign money comes back to the wallet as before.

## How it works

| Step | Who | What happens |
| --- | --- | --- |
| Choose | Member, `/plans/` | Same quotes as before (`GET /api/plans`, `POST /api/billing/quote`). The member confirms a review of the change, and `choose` accepts it only as it was shown (M-190). |
| Invoice | Matlao API | `POST /api/billing/choose` makes one invoice (`provider='paystack'`) and one row in `paystack_transactions` (migration 0072) with reference `mtl-plan-<invoice id>`. It then calls `POST https://api.paystack.co/transaction/initialize` with the amount in pesewas, `currency: GHS`, the member's sign-in email, the reference, `channels: ["card","mobile_money"]`, `callback_url` and metadata (invoice, account, environment, plan, interval). The answer's `authorization_url` is returned as `paymentUrl`. |
| Pay | Member, Paystack | Card or Mobile Money on Paystack's own page. Matlao never sees card details. |
| Return | Paystack → Matlao | Paystack sends the browser to `/api/billing/paystack/callback?reference=…`. Matlao calls `GET /transaction/verify/:reference` and, if the payment is verified, applies it. It then sends the member to `/plans/?payment=paid` (or `pending` / `review`). |
| Confirm | Paystack → Matlao | Paystack's `charge.success` webhook arrives at `/api/billing/paystack/webhook`. Matlao checks `x-paystack-signature` (hex HMAC-SHA512 of the raw body with the secret key) and records the delivery in `billing_events`. It then verifies the transaction with Paystack, as the return does. |
| Check | Matlao worker | Every five minutes the worker verifies waiting Paystack invoices. After 14 days unpaid, it closes the invoice. |

**The plan changes only on a verified payment.** It needs a verify answer of `status: success` with the invoice's exact amount in pesewas, the same currency, and the same mode as the keys (`domain` test or live). This is the same rule as the WooCommerce read-back. Neither a webhook body nor the browser's return is proof. A paid amount that does not match goes to **Payments that need a person** with status `mismatch` and is never applied. So does a payment for a replaced or cancelled invoice, or a payment reversed after the plan started. Refunds are made in the Paystack dashboard. Refund and cancellation progress stay separate from the plan. Booking refunds are the exception (EA-051): Matlao asks Paystack for them, and the same webhook's `refund.*` events (by `data.transaction_reference`) settle the booking after Matlao has read Paystack's refund list (`GET /refund?transaction=`); the worker re-checks refunds still waiting after 6 hours.

**Renewals.** Members pay each renewal themselves after the usual reminders (M-052). Card auto-renew (Paystack authorizations or Paystack Subscriptions) is **not built**. Do not create Paystack Plans or Subscriptions: two schedulers would bill the same period twice.

**Manual MoMo.** Paystack's checkout takes Mobile Money directly. If a member sends MoMo by hand instead, staff confirm it and give the plan on Admin › Users (M-040). Staff can also switch the provider back to WooCommerce, whose on-hold manual method still works.

## Settings

| Variable | Where | Meaning |
| --- | --- | --- |
| `MATLAO_BILLING_PROVIDER` | API and worker | `paystack`, or empty/`woocommerce` (today's behaviour, the default). |
| `PAYSTACK_SECRET_KEY` | API and worker, server only | `sk_test_…` in test mode, `sk_live_…` in live mode. Never sent to the browser or shown in the admin. |
| `PAYSTACK_PUBLIC_KEY` | API and worker, optional | `pk_test_…` / `pk_live_…`. Not used by hosted checkout. If set, it must match the mode. |
| `MATLAO_BILLING_MODE` | API and worker | Unchanged. `off` means no purchases. `simulate` works on staging only, is refused on matlao.com, and never calls Paystack. `test` needs test keys. `live` needs live keys. |

A key that does not fit the mode is refused: a live key in test mode, a test key in live mode, or anything that is not a Paystack key. At startup the API and the worker each write one log line, `event: paystack_refused`, with the reason. Plan checkout then stays closed, with "The payment service is not connected yet". The rest of Matlao runs normally. `ops/compose.yml` passes the three variables to the API and the worker with empty defaults.

Admin › Plans › Payments shows the following. It never shows the keys themselves.

- which provider takes plan payments
- whether each Paystack key is set (yes or no)
- whether Paystack is ready, or why not
- each invoice's Paystack reference

## Connect Paystack (owner or operator)

1. **Keys.** In the Paystack dashboard, go to Settings › API Keys & Webhooks and copy the test secret key (and optionally the public key). Put them in the server env file, never in the repository: `MATLAO_BILLING_PROVIDER=paystack`, `PAYSTACK_SECRET_KEY=sk_test_…`, `MATLAO_BILLING_MODE=test`.
2. **Webhook URL.** On the same page, under test mode, add `https://<matlao host>/api/billing/paystack/webhook`, for example the staging host, and leave every address that is already there. An account can have several webhook addresses, separately for test and live ([Paystack's guide](https://paystack.com/docs/payments/webhooks/), read 31 December 2026; until then this page said one for each mode). Never replace an address: other shops may use the same account. The secret key is shared too, so ask before renewing it.
3. **Callback URL.** Nothing to set. Each transaction sends its own `callback_url` (`<APP_ORIGIN>/api/billing/paystack/callback`), which overrides the dashboard value.
4. **Access gates.** If staging is behind Cloudflare Access, bypass the exact path `/api/billing/paystack/webhook` only. The callback is a normal member page visit.
5. **Switch on.** Restart the API and worker. Admin › Plans should show *Plan payments by: Paystack* and *Paystack: Ready*. Then turn on **Let members buy plans**.
6. **Live.** The owner puts `sk_live_…` in the production env file with `MATLAO_BILLING_MODE=live`, adds `https://matlao.com/api/billing/paystack/webhook` to the live webhook addresses without touching the others, and restarts. A live key is refused in test mode, and a test key is refused in live mode.

## Test mode end to end (staging)

1. Set the test keys and webhook as above. In Admin › Plans, confirm *Paystack: Ready* and turn checkout on.
2. As a member with an email on the sign-in, choose Basic monthly on `/plans/`, confirm the review and choose **Open checkout**. Paystack's test page opens.
3. Pay with Paystack's test card or test Mobile Money number (listed in Paystack's "Test payments" docs). After you are sent back, `/plans/` should say "Payment received" and show Basic. The invoice is `paid` with method "Paystack (card)" or "Paystack (Mobile Money)".
4. In the Paystack dashboard, open the transaction's webhook log. The delivery should have answered 200. Resend it from the dashboard. Nothing changes. The API answers `duplicate`, and `billing_events` keeps one row for that delivery.
5. Start another payment and close Paystack's page without paying. `/plans/?payment=pending` shows "not had confirmation". The plan is unchanged.
6. With `curl`, post a body with a wrong `x-paystack-signature` to the webhook. It should answer 403.
7. Record the run (date, revision, outcome) in `docs/handoff/IMPLEMENTATION_STATUS.md`. Live charging needs the owner to set the live keys.

## Tests

`apps/api/test/paystack.test.ts` runs against a fake Paystack (initialize and verify, as in Paystack's API reference). It covers:

- the provider default
- key and mode mismatches, and the startup message
- simulation refused on matlao.com
- the initialize request (pesewas, GHS, channels, callback, metadata)
- the return and the webhook, verified before applying
- good and bad signatures, and a duplicate webhook
- an unconfirmed `charge.success`
- an amount, currency or mode mismatch
- money for a replaced invoice
- Paystack being down (checkout and webhook retry)
- a member with no email
- worker reconciliation and the 14-day close
- the admin view showing only whether keys are set

Nothing here has been run against real Paystack yet.
