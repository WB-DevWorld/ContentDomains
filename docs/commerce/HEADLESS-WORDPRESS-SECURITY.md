# Headless WordPress and WooCommerce: securing the shop backend

**13 December 2026 · operator procedure, not yet applied.** Matlao has no access to the WordPress servers, so nothing here has been run. It applies to `staging-headless.matlao.com` and `headless.matlao.com` (M-052). It narrows the owner's 9 December access review and the "Secure Headless WordPress" notes (project folder) to what Matlao's code actually calls today. Related: [billing and WooCommerce setup](../BILLING-WOOCOMMERCE.md), [order lifecycle](ORDER-LIFECYCLE.md), [research](RESEARCH-2026-12.md).

## Goal

Members shop on Matlao. Nobody should be able to browse or buy through the ordinary WordPress storefront. Staff keep WordPress admin. Matlao's server, payment gateways and members paying an order must keep working. `robots.txt` and `noindex` are a courtesy, not protection.

## What must stay reachable

Inventory from the code (`apps/api/src/billing/woocommerce.ts`, `shop.service.ts`, `billing.service.ts`, `promotion.service.ts`) and WooCommerce's order-pay flow.

| Path | Caller | Why | Protection |
| --- | --- | --- | --- |
| `/wp-json/wc/v3/products`, `/products/<id>/variations` (GET) | Matlao API and worker | Catalogue and variations (M-057, M-077) | REST key + Cloudflare Access service token |
| `/wp-json/wc/v3/orders` (POST), `/orders/<id>` (GET, PUT), `/orders/<id>/notes` (POST) | Matlao API and worker | Create plan, goods, delivery and campaign orders; read back; cancel; dispatch hold and notes (M-087) | Same |
| `/checkout/order-pay/<id>/?pay_for_order=true&key=…` | Members' browsers | Paying a Matlao-created order (plans, goods, delivery, Promote) | Public, but only with a valid order key; WooCommerce asks guests for the order email after 10 minutes |
| `/checkout/order-received/<id>/?key=…` | Members' browsers | WooCommerce's thank-you page after payment | Public with order key, or redirect it to Matlao (see below) |
| `/?wc-ajax=…` (`update_order_review`, `checkout`, gateway actions) | Members' browsers on the pay page | WooCommerce's AJAX on checkout and order-pay | Allow only with the pay page as referrer where possible; rate-limit |
| `/wc-api/<gateway>/` (and `/?wc-api=<gateway>`) | Payment provider servers, and browsers returning from the gateway | Paystack (or Flutterwave) payment callbacks and webhooks | Gateway signature checked by the plugin; record the exact name from the plugin's settings page |
| `/wp-content/uploads/…` (images only) | Anyone | Product photos on Matlao (the browser security policy already allows `https://*.matlao.com`, M-085) | Allow image types only; deny `.php` in uploads |
| `/wp-content/plugins/…`, `/wp-content/themes/…`, `/wp-includes/…` static assets | Members on the pay page, staff | CSS and JS for order-pay and admin | Allow static file types; do not block all of `/wp-includes/` |
| `/wp-admin/…`, `/wp-login.php` | Staff | Administration | Cloudflare Access (staff identity) + WordPress roles |
| `/wp-cron.php` | WordPress itself (loopback) or a system cron | Action Scheduler, emails, stock-hold cleanup | Loopback only, or replace with a server cron calling WP-CLI |

**Not needed by Matlao today:** the Store API (`/wp-json/wc/store/…`), `/wp-json/wp/v2/…` for the public, XML-RPC, feeds, sitemaps, author archives, the shop, product, cart and checkout pages, `/my-account/`. Matlao's webhook travels the other way (WooCommerce → `https://<matlao host>/api/billing/woocommerce/webhook`), so it needs no inbound rule on WordPress, but WordPress's outbound requests must be allowed and, if Matlao staging is behind Access, that one path must bypass it (BILLING-WOOCOMMERCE.md step 3).

**Why the REST key needs Read/Write.** Matlao creates orders (POST), cancels unpaid delivery orders and writes the dispatch hold (PUT) and adds order notes (POST). A Read-only key would break checkout. It does not need product or settings writes, but WooCommerce keys have only Read, Write or Read/Write; the limit comes from the user the key belongs to. Create a dedicated WordPress user with the **Shop manager** role, use it only for this key, and give it no admin rights. Rotate the key if anyone who saw it leaves.

## Option A: Cloudflare (recommended; the hosts already use Cloudflare)

Use **WAF custom rules** for the storefront block, because they can match query strings and Access application paths cannot. Access then protects admin and the REST API. Check on staging that a blocked path is refused whichever runs first.

**1. WAF custom rule "Block WordPress storefront" (Action: Block).** Expression (one per host; replace the host on staging):

```
(http.host eq "headless.matlao.com")
and not starts_with(http.request.uri.path, "/wp-admin")
and not (http.request.uri.path eq "/wp-login.php")
and not starts_with(http.request.uri.path, "/wp-json/wc/v3/")
and not starts_with(http.request.uri.path, "/checkout/order-pay/")
and not starts_with(http.request.uri.path, "/checkout/order-received/")
and not starts_with(http.request.uri.path, "/wc-api/")
and not (http.request.uri.path eq "/" and any(starts_with(http.request.uri.args.names[*], "wc-ajax")))
and not (http.request.uri.path eq "/" and any(http.request.uri.args.names[*] eq "wc-api"))
and not (starts_with(http.request.uri.path, "/wp-content/uploads/") and http.request.uri.path.extension in {"jpg" "jpeg" "png" "webp" "gif" "avif"})
and not (starts_with(http.request.uri.path, "/wp-content/") and http.request.uri.path.extension in {"css" "js" "woff" "woff2" "svg" "png" "jpg" "webp" "gif"})
and not (starts_with(http.request.uri.path, "/wp-includes/") and http.request.uri.path.extension in {"css" "js" "woff" "woff2" "svg" "png" "gif"})
```

Check the field names in the Cloudflare rule editor before saving; the editor validates them. If the WordPress uses plain permalinks, the pay page is `/?page_id=…&order-pay=…` and this rule must allow the `order-pay` argument instead; switch to pretty permalinks first.

**2. WAF custom rule "Block risky WordPress paths" (Block):** `/xmlrpc.php`, `/wp-json/wp/v2/users`, `/?author=` (argument `author`), any `.php` under `/wp-content/uploads/`, `/wp-config.php`, `/.env`, `*.sql`, `*.zip`, `*.bak`, `/wp-content/debug.log`.

**3. Access application "WordPress admin":** paths `/wp-admin`, `/wp-login.php`; policy: named staff (AccessLobby as an OIDC identity provider once qualified, otherwise one-time PIN to named emails). Exclude `/wp-admin/admin-ajax.php` only if the pay page or a gateway needs it (check on staging; the Paystack plugin's need is unverified).

**4. Access application "WooCommerce API (Matlao)":** path `/wp-json/wc/v3`; policy **Service Auth** with one service token per environment. Put its id and secret in `WOOCOMMERCE_ACCESS_CLIENT_ID` and `WOOCOMMERCE_ACCESS_CLIENT_SECRET` (already supported by `WooClient`). The staging token must not be accepted by the production application.

**5. Rate limiting rule:** `/checkout/order-pay/`, `/?wc-ajax=` and `/wp-login.php`: for example 30 requests per minute per IP (agent suggestion; tune on staging).

**6. Thank-you page.** Optional redirect rule: `/checkout/order-received/*` → `https://matlao.com/shop/` (staging: `https://staging.matlao.com/shop/`), 302, **without** the query string. Matlao reads payment state from WooCommerce, so the redirect loses nothing. Test that the gateway does not need the thank-you page to finish the payment before turning it on.

**7. Origin.** Make sure the origin answers only through Cloudflare (tunnel, or firewall allowing Cloudflare plus authenticated origin pulls with a zone certificate). Otherwise anyone who finds the server IP bypasses every rule.

## Option B: nginx in front of WordPress

```nginx
# http block: true when the query has wc-ajax= or wc-api= (nginx variable names cannot contain "-").
map $args $woo_callback {
  default 0;
  "~(^|&)wc-(ajax|api)=" 1;
}

# server block for headless.matlao.com, before the site's PHP location.
location = /xmlrpc.php { return 403; }
location ~* ^/wp-content/uploads/.*\.php$ { return 403; }
location ^~ /checkout/order-received/ { return 302 https://matlao.com/shop/; }
location ~* ^/wp-(content|includes)/.*\.(css|js|woff2?|svg|png|jpe?g|webp|gif|avif)$ { expires 7d; try_files $uri =404; }
location = / {
  if ($woo_callback) { rewrite ^ /index.php last; }
  return 302 https://matlao.com/;
}
# Allowed prefixes go to WordPress as before: /wp-admin/ and /wp-login.php (protected by
# Access or an auth layer), /wp-json/wc/v3/, /checkout/order-pay/, /wc-api/.
location ~ ^/(wp-admin/|wp-login\.php|wp-json/wc/v3/|checkout/order-pay/|wc-api/) { try_files $uri $uri/ /index.php?$args; }
location / { return 302 https://matlao.com/; }   # every other storefront page
```

Keep the site's existing `location ~ \.php$` handler, and keep the uploads `.php` deny above it. Test with `nginx -t` and the checklist below before reloading. Use `staging.matlao.com` in the staging copy.

## WordPress settings

- Settings › Reading: **Discourage search engines** on both hosts (secondary only).
- WooCommerce › Settings › Accounts: no account creation on checkout or My Account (members are AccessLobby identities; WooCommerce orders stay guest orders).
- Disable WooCommerce customer emails that duplicate Matlao's notifications ("Order on-hold", "Processing order"; see ORDER-LIFECYCLE.md).
- Keep only the gateway plugins in use; update WordPress, WooCommerce and the gateway.

## Separate staging and production

| Item | Staging | Production |
| --- | --- | --- |
| WooCommerce host | `staging-headless.matlao.com` | `headless.matlao.com` |
| REST key user | `matlao-api-staging` (Shop manager) | `matlao-api` (Shop manager) |
| Cloudflare service token | staging token, staging application only | production token |
| Webhook delivery URL | `https://staging.matlao.com/api/billing/woocommerce/webhook` | `https://matlao.com/api/billing/woocommerce/webhook` |
| Webhook secret | its own | its own |
| Gateway | **test** keys (Paystack test secret and public key) | live keys, only after the owner approves real charging |
| `MATLAO_BILLING_MODE` | `simulate` or `test` | unset until approval, then `live` |

Every Matlao-created order carries `_matlao_environment` (the Matlao host). It is informational; the protection is that each environment holds only its own keys.

## Test checklist: staging can never charge live

Run on staging after any change; record date, revision and result in the tracker.

1. Staging WordPress › WooCommerce › Payments: every gateway shows **Test mode**; the Paystack settings show test keys only (prefix `sk_test_`/`pk_test_`; read the prefix, never copy the key).
2. Staging Matlao env: `WOOCOMMERCE_URL` is `https://staging-headless.matlao.com`; `MATLAO_BILLING_MODE` is `simulate` or `test`, never `live`.
3. Production Matlao env does not contain the staging token, key or webhook secret, and vice versa (compare key ids, not secrets).
4. With the staging service token, a request to `https://headless.matlao.com/wp-json/wc/v3/orders` is refused (403 from Access).
5. Pay a staging goods order with a Paystack test card and a test MoMo number: it reaches Processing, Matlao reads it back, the goods order goes On hold with "Do not ship: delivery not yet paid", the Paystack **test** dashboard shows it, the live dashboard does not.
6. The staging webhook list (WooCommerce › Settings › Advanced › Webhooks) points only at `staging.matlao.com`.
7. Anonymous browser: `https://staging-headless.matlao.com/`, `/shop/`, `/product/…`, `/cart/`, `/my-account/`, `/?s=x`, `/wp-json/wp/v2/users` are blocked or redirected; `/checkout/order-pay/<id>/?…&key=<valid>` opens; the same URL with a wrong key shows WooCommerce's error.
8. Staff can sign in to `/wp-admin` through Access and edit a product; a non-listed email cannot.
9. A Paystack test webhook reaches the plugin (WooCommerce order note shows the payment) with the WAF rules on.
10. Product images load on `staging.matlao.com/shop/` without a staff session.

Only after all ten pass on staging, apply the same rules to production with production values, and repeat 4, 6, 7, 8 and 10 there (no live payment without the owner's approval).
