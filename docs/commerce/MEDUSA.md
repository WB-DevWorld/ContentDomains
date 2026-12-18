# Medusa shop backend: now CETECH_Medusa (M-117, M-122)

The Medusa backend behind the Matlao shop for CETECH's own goods is owned and run by CETECH
in its own repository, **[WB-DevWorld/CETECH_Medusa](https://github.com/WB-DevWorld/CETECH_Medusa)**
(owner decision M-122, 18 December 2026). The copy that used to live here in
`services/commerce`, with `ops/Dockerfile.commerce`, `ops/compose.commerce.yml` and
`.github/workflows/commerce.yml`, was removed; its history is in this repository's Git
history (M-117 session handoffs in [the tracker](../handoff/IMPLEMENTATION_STATUS.md)).

- **What Matlao may rely on** is CETECH_Medusa's storefront contract,
  `docs/handover/MATLAO-STOREFRONT-CONTRACT.md` in that repository: the store API routes,
  the "Matlao API" publishable key and sales channel, companies, delivery and pickup options,
  Paystack payment, and the `matlao_click` tracking that reports sales back to Matlao.
- **Running, seeding, companies, Paystack and staging deployment** of Medusa are documented
  and changed there, not here.

## What stays in Matlao

- The client and connected-store list: `apps/api/src/shop/medusa.ts`, `apps/api/src/shop/stores.ts`
  (`MATLAO_SHOP_STORES`, see [API contract](../API-CONTRACT.md), "Connected stores").
- Migration `0068_shop_medusa.sql` (Medusa order fields), connected-store fees and tracking
  (`0069_store_fees.sql`, `0070_store_sales_tracking.sql`, `apps/api/src/shop/store-billing.ts`).
- The WooCommerce tracking plugin, `integrations/woocommerce/matlao-tracking`.

## Connecting Matlao to CETECH_Medusa

Set the Medusa entry of `MATLAO_SHOP_STORES` in the API and worker environment to the
service's **https** address and its "Matlao API" publishable key, for example:

```
MATLAO_SHOP_STORES='[{"key":"cetech","kind":"medusa","mode":"sell","label":"CETECH","url":"https://<CETECH_Medusa staging address>","publishableKey":"pk_..."}]'
```

`mode: "redirect"` lists the products and sends buyers to `productUrl` (with `{handle}`).
Any number of Medusa and WooCommerce stores can be connected at once; WooCommerce stays
connected as store `woo` until switched off. Recreate `api` and `worker` after the change,
then place a test order on staging. To undo, remove the line and recreate them again.
