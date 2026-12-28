# Matlao wallet (M-100)

The owner asked on 13 December 2026 to "build the wallet now and activate it fully even before launch".

## What it is
- A closed credit balance per account, in GHS. It pays for **plans** (`POST /api/billing/choose` with `payWith: "wallet"`) and **Promote** campaigns (`POST /api/promotions/:id/wallet`).
- It cannot be withdrawn, sent to other members or spent in the **shop**, and money in it is not refunded. The shop does not accept it, so a shop return can never turn wallet money into cash.
- Money Matlao owes on Promote goes to the wallet: a campaign staff decline (full budget) and budget a payer can no longer use because the post cannot be promoted any more. An account holding a wallet balance can't be deleted (owner, 13 December 2026): it can be deactivated instead (`POST /api/me/deactivation`; profile hidden, public posts made private, reversible with `DELETE /api/me/deactivation`). The member can still sign in, contact support and spend the balance promoting other members' posts. If money reaches the wallet after a deletion request, the purge deactivates the account instead and tells the member.
- The balance is the sum of `wallet_entries` (append-only, one entry per kind and reference, so retries never pay twice). Spending locks the account row first.

## Top-ups
- `POST /api/wallet/top-ups { amount, acceptRules: true }`. The member must tick "I understand that this money can't be withdrawn or refunded".
- A WooCommerce order with `_matlao_wallet_topup` meta (`createWalletOrder`). Credit is added only after Matlao reads the order back as paid (webhook via the billing endpoint's other-order handlers, the worker's `wallet.tick()`, or the member's page). Wrong amount, wrong meta or a late payment for a replaced top-up go to `needs_review` for staff.
- Through CETECH's Medusa when `MATLAO_WALLET_TOPUPS` is set (M-150, [how it works](../BILLING-MEDUSA.md#wallet-top-ups)), or Paystack's page when Paystack is the provider (M-142).
- Staging: `MATLAO_BILLING_MODE=simulate` records a labelled simulated top-up (refused on matlao.com, M-056). Simulated money is marked `simulated` on every entry and invoice it pays.
- Production: real top-ups through Medusa open only with `MATLAO_WALLET_TOPUPS=live`, a switch of their own, after the legal check and the owner's yes. WooCommerce and Matlao's own Paystack key follow the plan payment switches.

## Admin (Admin › Wallet, admin role)
- Totals per currency (held now, topped up, spent, credits), top-ups to check, latest entries.
- Corrections: add or remove money with a reason the member sees (recent password, audited as `wallet.adjusted`). Nothing is ever paid out.
- Settings (`commercial_settings` key `wallet`): on/off, pay plans, pay promotions, currency, min/max top-up (GHS 5 / 2,000), maximum balance (GHS 5,000), quick amounts.

## Accounting
- Top-ups are money held for future service, not income. Income is counted when wallet money pays a plan or campaign (those invoices and campaigns are recorded as paid, with payment method "Matlao wallet"). Admin › Revenue counts declined-and-credited campaigns as refunded.

## Open legal points
- Bank of Ghana: whether a closed wallet used only for Matlao's own services needs an e-money licence.
- Consumer law (Ghana's Electronic Transactions Act, Act 772): whether "not refundable" credit is enforceable. A lawyer must review before production top-ups.

## Spending a balance down (M-108)

An account with a balance can't be deleted (M-100). The member is told why and how to reach zero: pay for a plan, or promote posts. **Promote several at once** (Promote page, any member) pays for up to 20 campaigns in one payment, from the wallet or by card or mobile money in one WooCommerce checkout: up to 10 posts (own or other members' where allowed) in up to 5 places, one budget each, all or nothing.
