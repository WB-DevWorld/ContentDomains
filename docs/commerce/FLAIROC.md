# FLAIROC on Matlao

FLAIROC is an external shop. Matlao lists some of its products as a commercial channel and measures how many members leave for them (M-057, M-073). This page states the rules. Reporting definitions are in [REVENUE-REPORTING.md](REVENUE-REPORTING.md).

## Source of truth

- **Manual list (default).** Admins keep the FLAIROC list in Admin › Shop (`/admin/shop/`), stored in `commercial_settings` key `shop` as `externalProducts`: `id`, `category`, `title`, `url`, and optionally `image` (https), `active` (false hides it) and `updatedAt` (set by the server when a product changes). Settings saved before these optional fields still parse.
- **JSON feed (optional, off).** Setting `FLAIROC_FEED_URL` on the API switches the source to a feed. No FLAIROC API or feed is known today; the shape below is Matlao's proposal for FLAIROC to publish. Until the first good read, the manual list stands in.
- Code: `apps/api/src/commerce/flairoc.ts` (`FlairocSource`, `ManualFlairocSource`, `FeedFlairocSource`, `FlairocCatalog`). A new source implements `FlairocSource.products(settings)`.
- Admin › Shop still decides where FLAIROC shows: on or off, shopping countries and categories. A product must pass all of these and be active.

## Rules

1. **No price or currency, ever.** Matlao does not show, store or pass on a FLAIROC price or currency. The settings parser keeps only the fields above, and the feed reader drops `price`, `currency` and every other field at ingest. `GET /api/shop` never carries them.
2. **Exact URL.** Links are https on `flairoc.com` or a subdomain. Members reach them only through `GET /api/out/flairoc/:id`, which redirects (302) to the exact stored address of a currently eligible product. The route takes an id, never an address. A product that is no longer eligible answers 404 with "This FLAIROC product is no longer listed on Matlao."
3. **New tab.** FLAIROC links open in a new tab (`target="_blank" rel="noopener noreferrer"`) and keep the visible FLAIROC label ("View on FLAIROC ↗").
4. **Never in the bag.** FLAIROC products cannot be added to the Matlao bag or checked out through Matlao.
5. **Matlao is not the merchant of record.** FLAIROC sells, takes payment, delivers and handles returns. Matlao does not see FLAIROC orders.
6. **Outbound measurement.** Each redirect records a `flairoc_outbound` commerce event with the surface (`src`: `shop`, `feed`, `explore` or `post`; anything else is stored as `shop`), works for guests, and counts once per visitor and product in 30 minutes. These are clicks, not sales: FLAIROC sales and any commission are not reported to Matlao.

## Outbound link

```
/api/out/flairoc/<id>?src=shop&market=GH
```

`market` is the member's shopping country; when given it must be one of the FLAIROC countries. The web builds links with `flairocHref()` in `apps/web/src/features/connected/Shop.tsx`.

## Enabling a feed

1. Agree the address with FLAIROC. It must be `https://` on `flairoc.com` (or a subdomain), with no user name or password in it. Anything else is ignored and the manual list stays in use.
2. Set `FLAIROC_FEED_URL` for the API (see `.env.example` and `ops/compose.yml`) and restart the API.
3. Feed body: a JSON list, or `{ "products": [...] }`, of at most 1,000 items:

```json
[{ "id": "curl-20", "category": "Wigs", "title": "20-inch kinky curl lace-front wig",
   "url": "https://flairoc.com/intl/buy/...", "image": "https://...", "active": true, "updatedAt": "2026-12-13T10:00:00Z" }]
```

   `id` is 1–60 lowercase letters, digits or hyphens (a number is accepted). Items with a missing field, an address off flairoc.com or a non-https image are skipped. Repeated ids keep the first.
4. Behaviour: read at most every 15 minutes, 5-second timeout, 512 KB limit, redirects refused. A failed read keeps the last good copy and retries after a minute; requests are answered from the last good copy while a refresh runs in the background. Admin › Revenue shows the source, the last good read and the last problem.
5. Categories still have to be listed under FLAIROC categories in Admin › Shop.

## See also

[Commerce audit](COMMERCE-AUDIT.md) · [order lifecycle](ORDER-LIFECYCLE.md) · [research](RESEARCH-2026-12.md) · [headless WordPress security](HEADLESS-WORDPRESS-SECURITY.md) · [peer reuse](PEER-REUSE.md) · [experiments](EXPERIMENTS.md)
