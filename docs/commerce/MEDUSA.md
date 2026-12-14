# CETECH's Medusa shop backend (M-117)

Medusa v2 is the commerce core behind the Matlao shop for CETECH's own goods
(M-113, revised 14 December 2026). Matlao keeps the screens and the member's account;
Medusa keeps the catalogue for sale, prices, carts, stock holds, orders and returns;
ERPNext keeps stock on hand, costs, the till and the books, and reaches Medusa only
through the Commerce Bridge (`medusa/` adapter, built separately). The member
marketplace is a second Medusa with Mercur, later, probably started from a copy of this one.

## Two companies, two sales channels (owner, 14 December 2026)

ERPNext has two companies, **CETECH** and **Consolidated Businesses**. The Bridge sends both
companies' products to this one Medusa (and to separate WooCommerce stores). In Medusa:

- every product carries `metadata.company` (`cetech` or `consolidated`), set by the Bridge;
- each company has its own stock location, with its ERPNext company, warehouse and **cost
  centre** in metadata (the Bridge puts that cost centre on the company's Sales Orders and
  payments), and its own delivery and pickup options named after the company;
- **CETECH Next.js shop** sells CETECH products only, always;
- **Matlao shop** sells CETECH, Consolidated Businesses or both. The setting is the store's
  `metadata.channel_companies` (channel id to list of companies; default both). The Bridge
  puts a product in a channel only when its company is listed, and takes it out when it is not.
  A later seed never overwrites the setting;
- each channel has its own publishable key ("Matlao API", "CETECH Next.js API");
- **any other company added to ERPNext later** can be added without code (owner, 20:34 UTC):
  `COMPANY_CODE=acme COMPANY_NAME="Acme Ltd" COMPANY_WAREHOUSE="Stores - ACME" COMPANY_COST_CENTER="Main - ACME" SELL_ON="Matlao shop" pnpm exec medusa exec ./src/scripts/add-company.ts`.
  It makes the company's location and options and adds it to the channels named. The CETECH
  Next.js shop is fixed and refuses other companies.

A Matlao basket that mixes both companies becomes one order per company, so each goes back to
its own company in ERPNext. Who collects the money for such a basket is the owner's decision
(recommended: one Paystack payment split to each company's Paystack subaccount). Medusa lists
shipping options for every location of the channel, so Matlao shows only the options of the
companies in the basket.

## Where it lives

`services/commerce` is its own pnpm project, outside the `apps/*` workspace, so Medusa's
dependencies never change Matlao's lockfile or `pnpm verify`. CI: `.github/workflows/commerce.yml`
runs only when this folder changes (typecheck, unit tests, build, migrate, seed twice,
then a real checkout against the running server).

| Piece | File |
|-------|------|
| Configuration (secrets required in production, Redis modules when `REDIS_URL` is set) | `medusa-config.ts` |
| Paystack provider: the reviewed community plugin plus Matlao's checks | `src/modules/matlao-paystack/` |
| Ghana set-up: region, tax, store, companies, channels, delivery and pickup, publishable keys | `src/scripts/ghana.ts`, `src/scripts/seed.ts`, `src/scripts/company.ts`, `src/scripts/channels.ts` |
| Add another ERPNext company | `src/scripts/add-company.ts` |
| End-to-end checkout check (refuses production) | `scripts/smoke-checkout.mjs` |

## Choices made without the owner (defaults, each easy to change)

- **Paystack** through `medusa-payment-paystack` 2.1.1 (MIT, read in full). It verifies the
  transaction with Paystack before an order is made and checks the webhook signature.
  Matlao's subclass adds: the amount and currency Paystack charged must equal the cart's
  (in pesewas), only Mobile Money and card are offered, the return address must be https,
  and the session id travels in the transaction's metadata. Without `PAYSTACK_SECRET_KEY`
  Paystack is not offered at all. Only test keys are used until the owner gives live ones.
- **The manual "pay later" provider** exists only outside production and only when
  `MEDUSA_ALLOW_MANUAL_PAYMENT=true`; it is how tests and staging place orders without money.
- **Ghana**: one region in cedis; prices include tax; one tax line of 20% (VAT 15%,
  NHIL 2.5%, GETFund 2.5%) until an accountant says otherwise.
- **Delivery GHS 30 flat (placeholder)** and **pickup free at the CETECH store**. Both are
  shown and priced before payment (Act 772). Real zones and prices come from the owner.
- **One stock location**, "CETECH store", tagged with the ERPNext warehouse "Stores - CETECH"
  (placeholder). The Bridge will set the quantity Medusa may sell (allocation), never a raw copy.
- Medusa reserves stock when an order is placed and releases it when the order is cancelled
  (checked by the smoke test).
- Telemetry is off.

## Run it locally

```
cd services/commerce
cp .env.template .env            # fill DATABASE_URL, REDIS_URL, secrets
pnpm install
pnpm migrate && pnpm seed        # seed prints the publishable key for Matlao
pnpm exec medusa user -e you@example.test -p <password>
pnpm dev                         # http://localhost:9000/app is the admin
MEDUSA_PUBLISHABLE_KEY=pk_... MEDUSA_ADMIN_EMAIL=... MEDUSA_ADMIN_PASSWORD=... node scripts/smoke-checkout.mjs
```

## Connecting Matlao to it

Matlao reads Medusa as one of its connected stores (`MATLAO_SHOP_STORES` in the API's
environment, see `docs/API-CONTRACT.md`, "Connected stores"). Example:

```
MATLAO_SHOP_STORES='[{"key":"cetech","kind":"medusa","mode":"sell","label":"CETECH","url":"https://commerce.example","publishableKey":"pk_..."}]'
```

`mode: "redirect"` lists the products and sends buyers to `productUrl` (with `{handle}`).
Any number of Medusa and WooCommerce stores can be connected at once; WooCommerce stays
connected as store `woo` until switched off.

## Telling Matlao about sales it sent (M-117 addendum)

When a Medusa store is connected to Matlao in `redirect` mode and pays commission on tracked sales, Matlao's "Buy on" link carries `?matlao_click=<id>`. The storefront keeps that id (a 30-day cookie) and puts it in the cart's metadata when it makes the cart: `metadata: { matlao_click: "<id>" }`. `src/subscribers/matlao-tracking.ts` then reports to Matlao: `order.placed` as paid, `order.canceled` or a payment refunded in full as refunded, with the goods after discounts, without delivery or tax. It is off unless these are set:

- `MATLAO_TRACKING_URL` (https, or http on localhost for testing), `MATLAO_TRACKING_STORE_KEY` (the store's key in Matlao), `MATLAO_TRACKING_TOKEN` (`mts_…`, made in Matlao › Admin › Shop › Connected stores).

Network errors and 5xx are tried three times; other refusals are logged as a warning. Tested on 14 Dec 2026 with a local Medusa and Matlao API: an order after a Matlao click was reported (GHS 900 tax-inclusive, GHS 750 goods, fixed GHS 15 commission charged from the owner wallet), and cancelling it credited the commission back. The same run placed a Matlao sell-here checkout as a real Medusa order (simulate mode, manual provider) and charged the 10% sale commission.

## On staging

Agreed with the staging-server thread on 14 Dec 2026. Staging only and simulate mode only; nothing here touches production.

- **Own project.** `ops/compose.commerce.yml` is compose project `matlao-commerce`. It has its own Postgres and Redis, with their own volumes (`commerce_postgres`, `commerce_redis`). It never uses the `matlao` project's database or volumes.
- **Memory limits.** Medusa 1 GB, Postgres 512 MB, Redis 256 MB (Redis capped at 200 MB inside). Measured locally after start: Medusa about 270 MB, Postgres about 60 MB, Redis about 6 MB.
- **Not reachable from outside.** No published port and no tunnel route. Medusa joins `matlao_internal` (the `matlao` project's network) as `commerce`, so the API reaches it at `http://commerce:9000`. The admin UI stays internal; reach it through an SSH tunnel only if needed.
- **Secrets** live only in `/etc/matlao/commerce.env` (root-only, `chmod 600`), never in git.
- **Disk.** The image is about 1.3 GB, and Postgres and Redis about 0.6 GB. Run `df -h /` before pulling, and stop if fewer than 10 GB would be left afterwards.

### Steps (run as root on the staging server, from the repo checkout)

```
df -h /                                   # stop if less than about 12 GB free
install -m 600 /dev/null /etc/matlao/commerce.env
# Fill it in: COMMERCE_IMAGE, POSTGRES_PASSWORD, JWT_SECRET, COOKIE_SECRET (each secret from
# openssl rand -hex 32) and DATABASE_URL=postgres://medusa:<POSTGRES_PASSWORD>@commerce-postgres:5432/matlao_commerce?sslmode=disable
# Optional: COMMERCE_TRACKING_*.
docker build -f ops/Dockerfile.commerce -t matlao-commerce:$(git rev-parse --short HEAD) .
#   and put that tag in COMMERCE_IMAGE
C="docker compose -p matlao-commerce --env-file /etc/matlao/commerce.env -f ops/compose.commerce.yml"
$C up -d commerce-postgres commerce-redis
$C run --rm commerce-migrate
$C run --rm commerce-seed                 # prints the "Matlao API" pk_ key; safe to run again
$C up -d commerce                         # waits for health on /health
$C exec commerce /srv/node_modules/.bin/medusa user -e <admin email> -p <admin password>
$C exec -e MEDUSA_ALLOW_SAMPLES=true commerce node /srv/scripts/add-sample-products.mjs
$C exec -e MEDUSA_PUBLISHABLE_KEY=pk_... commerce node /srv/scripts/smoke-checkout.mjs
```

The admin email and password already reach the container from `commerce.env`, so don't pass them with `-e`: that would put the password on a command line.

The seed is run with `NODE_ENV=staging`, so the manual "pay later" provider is set up. Matlao's simulated checkout uses that provider. The running server itself uses `NODE_ENV=production`, so it refuses weak secrets.

Then connect Matlao. Keep a backup first (`cp /etc/matlao/staging.env /etc/matlao/staging.env.pre-commerce`), add the line below to `/etc/matlao/staging.env`, and recreate the `api` and `worker` services (both read it; `ops/compose.yml` passes it from 14 Dec 2026), or let the next release do it:

```
MATLAO_SHOP_STORES=[{"key":"cetech","kind":"medusa","mode":"sell","label":"CETECH","url":"http://commerce:9000","publishableKey":"pk_<the Matlao API key the seed printed>"}]
```

On the shop page each product shows its company ("From Consolidated Businesses"), taken from the product's `company_name`. The store's `label` appears only on "Buy on …" buttons for redirect stores, so a single label for a store that sells for several companies is fine.

Plain `http` is accepted only for the internal names `commerce`, `medusa`, `localhost` and `127.0.0.1`. To undo, remove only the `MATLAO_SHOP_STORES` line from `/etc/matlao/staging.env`, recreate `api` and `worker`, then run `$C down`. Don't put `staging.env.pre-commerce` back: it names the release that was running when it was made, and releases have moved on since. Add `-v` to `$C down` to delete the shop's data as well.

Tested locally on 14 Dec 2026, with the same compose file and a local `matlao_internal` network:

- The image built.
- Migrate and seed ran, and the seed ran twice.
- An admin user was made.
- The sample products were added. Run again, the script left them alone. With `NODE_ENV=production` and no flag, it refused.
- The smoke checkout passed: order placed, 3 units reserved, released again on cancel.
- A container on `matlao_internal` listed both sample products from `http://commerce:9000`.
- No port was published.

## Still waiting for the owner

The real warehouse and cost centre names of each company, live Paystack keys and account, real delivery zones and prices, the CETECH store's address,
the ERPNext warehouse names, tax advice, and anything that touches production or the live ERPNext.
