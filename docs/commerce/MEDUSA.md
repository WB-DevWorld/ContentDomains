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

### Several sellers for one product (M-157, off)

Add `"salesChannel":"sc_..."` to the store's entry at the latest when that Medusa sends
`metadata.cetech_sellers` (its pull request 54, and Commerce Bridge 0.24.0 with several sellers
switched on). The id is in Medusa's admin, Settings › Sales Channels: the channel of the
publishable key above. It differs between staging and production. Set it on staging first, place
an order, then tell the ERPNext team before they switch several sellers on for production. In
cedis Matlao still lists only what the entry's `seller` sells. Remove it to read
`metadata.company` again.

### Words, pictures, manuals and videos chosen for Matlao (M-181)

Read from the product's metadata by `apps/api/src/shop/medusa-content.ts`; the Bridge's
`docs/MEDUSA.md` and `docs/PICTURE_STORE.md` say how it writes them. The PIM's words for Ghana and
the pictures' sizes need no setting. What is chosen for Matlao alone needs `salesChannel` in the
store's entry. It may be set before several sellers are switched on: while a product has no
`cetech_sellers`, its seller is read as before. The picture store's address must be one that
`img-src` in `apps/web/next.config.ts` allows; cetechbpa.com and matlao.com with their subdomains are.
