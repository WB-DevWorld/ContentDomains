# API addresses

> **Generated from the code. Do not edit.** Run `node scripts/docs/generate-reference.mjs` after a change. Part of the [reference](README.md).

Every address the API answers. "Who" is the check made in the request handler itself. The service behind it adds the rest: ownership, plan, blocks and, for `/api/admin` addresses, the staff role. "Decided in the service" means the whole request is handed on; the service decides, and some of these are public. "No member check" means public, or protected another way such as a signature or a token: read the code. What each one accepts and returns is in the [API contract](../API-CONTRACT.md).

| Method | Address | Who | Code |
| --- | --- | --- | --- |
| GET | `/api/account/links` | No member check | [account-links.ts](../../apps/api/src/account-links.ts) |
| GET | `/api/account/locale` | Signed in | [countries.ts](../../apps/api/src/countries/countries.ts) |
| PUT | `/api/account/locale` | Signed in, allowed to change | [countries.ts](../../apps/api/src/countries/countries.ts) |
| DELETE | `/api/accounts/:id/block` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| POST | `/api/accounts/:id/block` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| DELETE | `/api/accounts/:id/follow` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| POST | `/api/accounts/:id/follow` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| GET | `/api/accounts/:id/profile` | Anyone; knows a signed-in viewer | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| PATCH | `/api/accounts/:id/profile` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| POST | `/api/accounts/:id/reports` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| GET | `/api/accounts/:id/reviews` | Anyone; knows a signed-in viewer | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| GET | `/api/admin/ads` | Signed in, checked with AccessLobby now | [ads.controller.ts](../../apps/api/src/promotions/ads.controller.ts) |
| PUT | `/api/admin/ads/settings` | Signed in, password just entered | [ads.controller.ts](../../apps/api/src/promotions/ads.controller.ts) |
| POST | `/api/admin/ads/sponsorships/:id/steps` | Signed in, allowed to change | [ads.controller.ts](../../apps/api/src/promotions/ads.controller.ts) |
| PUT | `/api/admin/ads/spots/:key` | Signed in, password just entered | [ads.controller.ts](../../apps/api/src/promotions/ads.controller.ts) |
| GET | `/api/admin/alerts` | Signed in, checked with AccessLobby now | [alerts.module.ts](../../apps/api/src/alerts/alerts.module.ts) |
| PUT | `/api/admin/alerts/channels` | Signed in, password just entered | [alerts.module.ts](../../apps/api/src/alerts/alerts.module.ts) |
| POST | `/api/admin/alerts/test` | Signed in, allowed to change | [alerts.module.ts](../../apps/api/src/alerts/alerts.module.ts) |
| GET | `/api/admin/articles` | Signed in, checked with AccessLobby now | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| POST | `/api/admin/articles/generate` | Signed in, allowed to change | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| GET | `/api/admin/billing` | Signed in, checked with AccessLobby now | [billing.controller.ts](../../apps/api/src/billing/billing.controller.ts) |
| PUT | `/api/admin/billing/business` | Signed in, password just entered | [billing.controller.ts](../../apps/api/src/billing/billing.controller.ts) |
| POST | `/api/admin/billing/invoices/:id/check` | Signed in, allowed to change | [billing.controller.ts](../../apps/api/src/billing/billing.controller.ts) |
| POST | `/api/admin/billing/invoices/:id/resolve` | Signed in, password just entered | [billing.controller.ts](../../apps/api/src/billing/billing.controller.ts) |
| PUT | `/api/admin/billing/plans` | Signed in, password just entered | [billing.controller.ts](../../apps/api/src/billing/billing.controller.ts) |
| PUT | `/api/admin/billing/settings` | Signed in, password just entered | [billing.controller.ts](../../apps/api/src/billing/billing.controller.ts) |
| GET | `/api/admin/bookings` | Signed in, checked with AccessLobby now | [booking.controller.ts](../../apps/api/src/bookings/booking.controller.ts) |
| POST | `/api/admin/bookings/:id/steps` | Signed in, allowed to change | [booking.controller.ts](../../apps/api/src/bookings/booking.controller.ts) |
| POST | `/api/admin/bookings/sellers/:sellerId/owed` | Signed in, password just entered | [booking.controller.ts](../../apps/api/src/bookings/booking.controller.ts) |
| PUT | `/api/admin/bookings/settings` | Signed in, password just entered | [booking.controller.ts](../../apps/api/src/bookings/booking.controller.ts) |
| GET | `/api/admin/contact` | Signed in, checked with AccessLobby now | [contact.controller.ts](../../apps/api/src/contact/contact.controller.ts) |
| PUT | `/api/admin/contact/:id` | Signed in, allowed to change | [contact.controller.ts](../../apps/api/src/contact/contact.controller.ts) |
| GET | `/api/admin/content-domains` | Signed in, checked with AccessLobby now | [content-domains.ts](../../apps/api/src/content/content-domains.ts) |
| PUT | `/api/admin/content-domains/:id` | Signed in, password just entered | [content-domains.ts](../../apps/api/src/content/content-domains.ts) |
| GET | `/api/admin/content-reviews` | Signed in, checked with AccessLobby now | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| POST | `/api/admin/content-reviews/:id/decide` | Signed in, allowed to change | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| GET | `/api/admin/countries` | Signed in, checked with AccessLobby now | [countries.ts](../../apps/api/src/countries/countries.ts) |
| PUT | `/api/admin/countries` | Signed in, password just entered | [countries.ts](../../apps/api/src/countries/countries.ts) |
| POST | `/api/admin/countries/rates/check` | Signed in, password just entered | [countries.ts](../../apps/api/src/countries/countries.ts) |
| PUT | `/api/admin/countries/sales` | Signed in, password just entered | [countries.ts](../../apps/api/src/countries/countries.ts) |
| PUT | `/api/admin/curated-settings` | Signed in, password just entered | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| GET | `/api/admin/deletion-settings` | Signed in, checked with AccessLobby now | [write-limits.controller.ts](../../apps/api/src/content/write-limits.controller.ts) |
| PUT | `/api/admin/deletion-settings` | Signed in, password just entered | [write-limits.controller.ts](../../apps/api/src/content/write-limits.controller.ts) |
| GET | `/api/admin/featured` | Signed in, checked with AccessLobby now | [featured.controller.ts](../../apps/api/src/content/featured.controller.ts) |
| POST | `/api/admin/featured` | Signed in, allowed to change | [featured.controller.ts](../../apps/api/src/content/featured.controller.ts) |
| POST | `/api/admin/featured/:id/end` | Signed in, allowed to change | [featured.controller.ts](../../apps/api/src/content/featured.controller.ts) |
| PUT | `/api/admin/featured/settings` | Signed in, password just entered | [featured.controller.ts](../../apps/api/src/content/featured.controller.ts) |
| GET | `/api/admin/insights` | Signed in, checked with AccessLobby now | [analytics.controller.ts](../../apps/api/src/analytics/analytics.controller.ts) |
| GET | `/api/admin/insights/tiers` | Signed in, checked with AccessLobby now | [analytics.controller.ts](../../apps/api/src/analytics/analytics.controller.ts) |
| PUT | `/api/admin/insights/tiers` | Signed in, password just entered | [analytics.controller.ts](../../apps/api/src/analytics/analytics.controller.ts) |
| GET | `/api/admin/install` | Signed in, checked with AccessLobby now | [install.controller.ts](../../apps/api/src/content/install.controller.ts) |
| PUT | `/api/admin/install/settings` | Signed in, password just entered | [install.controller.ts](../../apps/api/src/content/install.controller.ts) |
| GET | `/api/admin/intelligence` | Signed in, checked with AccessLobby now | [intelligence.controller.ts](../../apps/api/src/intelligence/intelligence.controller.ts) |
| POST | `/api/admin/intelligence/invoices/:id/check` | Signed in, allowed to change | [intelligence.controller.ts](../../apps/api/src/intelligence/intelligence.controller.ts) |
| POST | `/api/admin/intelligence/invoices/:id/resolve` | Signed in, password just entered | [intelligence.controller.ts](../../apps/api/src/intelligence/intelligence.controller.ts) |
| GET | `/api/admin/intelligence/reports` | Signed in, checked with AccessLobby now | [reports.controller.ts](../../apps/api/src/intelligence/reports.controller.ts) |
| POST | `/api/admin/intelligence/reports` | Signed in, allowed to change | [reports.controller.ts](../../apps/api/src/intelligence/reports.controller.ts) |
| DELETE | `/api/admin/intelligence/reports/:id` | Signed in, allowed to change | [reports.controller.ts](../../apps/api/src/intelligence/reports.controller.ts) |
| PUT | `/api/admin/intelligence/reports/:id` | Signed in, allowed to change | [reports.controller.ts](../../apps/api/src/intelligence/reports.controller.ts) |
| POST | `/api/admin/intelligence/reports/:id/publish` | Signed in, password just entered | [reports.controller.ts](../../apps/api/src/intelligence/reports.controller.ts) |
| POST | `/api/admin/intelligence/reports/:id/withdraw` | Signed in, password just entered | [reports.controller.ts](../../apps/api/src/intelligence/reports.controller.ts) |
| PUT | `/api/admin/intelligence/settings` | Signed in, password just entered | [intelligence.controller.ts](../../apps/api/src/intelligence/intelligence.controller.ts) |
| GET | `/api/admin/invite-codes` | Signed in | [invites.ts](../../apps/api/src/auth/invites.ts) |
| POST | `/api/admin/invite-codes` | Signed in, allowed to change | [invites.ts](../../apps/api/src/auth/invites.ts) |
| GET | `/api/admin/invite-settings` | Signed in | [invites.ts](../../apps/api/src/auth/invites.ts) |
| PUT | `/api/admin/invite-settings` | Signed in, password just entered | [invites.ts](../../apps/api/src/auth/invites.ts) |
| GET | `/api/admin/keywords` | Signed in, checked with AccessLobby now | [research.controller.ts](../../apps/api/src/admin/research.controller.ts) |
| GET | `/api/admin/keywords/ai-writer` | Signed in, checked with AccessLobby now | [research.controller.ts](../../apps/api/src/admin/research.controller.ts) |
| DELETE | `/api/admin/keywords/batches/:id` | Signed in, allowed to change | [research.controller.ts](../../apps/api/src/admin/research.controller.ts) |
| POST | `/api/admin/keywords/import` | Signed in, allowed to change | [research.controller.ts](../../apps/api/src/admin/research.controller.ts) |
| GET | `/api/admin/limits` | Signed in, checked with AccessLobby now | [write-limits.controller.ts](../../apps/api/src/content/write-limits.controller.ts) |
| PUT | `/api/admin/limits/settings` | Signed in, password just entered | [write-limits.controller.ts](../../apps/api/src/content/write-limits.controller.ts) |
| GET | `/api/admin/managed-accounts` | Signed in, checked with AccessLobby now | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| POST | `/api/admin/managed-accounts` | Signed in, allowed to change | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| PUT | `/api/admin/managed-accounts/:id/media/:assetId/source` | Signed in, allowed to change | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| POST | `/api/admin/managed-accounts/:id/media/generate` | Signed in, allowed to change | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| GET | `/api/admin/managed-accounts/:id/media/generated` | Signed in, checked with AccessLobby now | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| PUT | `/api/admin/managed-accounts/:id/plan` | Signed in, password just entered | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| POST | `/api/admin/managed-accounts/:id/posts/import` | Signed in, allowed to change | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| POST | `/api/admin/managed-accounts/import` | Signed in, allowed to change | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| GET | `/api/admin/moderation` | Signed in, checked with AccessLobby now | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| GET | `/api/admin/moderation/:kind/:id` | Signed in, checked with AccessLobby now | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| POST | `/api/admin/moderation/:kind/:id` | Signed in, allowed to change | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| POST | `/api/admin/moderation/:kind/:id/dismiss` | Signed in, allowed to change | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| POST | `/api/admin/moderation/message/:id/dismiss` | Signed in, allowed to change | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| GET | `/api/admin/moderation/reasons` | Signed in, checked with AccessLobby now | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| GET | `/api/admin/notifications` | Signed in, checked with AccessLobby now | [push.controller.ts](../../apps/api/src/push/push.controller.ts) |
| PUT | `/api/admin/notifications` | Signed in, password just entered | [push.controller.ts](../../apps/api/src/push/push.controller.ts) |
| GET | `/api/admin/pilot` | Signed in, checked with AccessLobby now | [pilot.controller.ts](../../apps/api/src/intelligence/pilot.controller.ts) |
| PUT | `/api/admin/pilot` | Signed in, password just entered | [pilot.controller.ts](../../apps/api/src/intelligence/pilot.controller.ts) |
| POST | `/api/admin/place-requests/:id/approve` | Signed in, allowed to change | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| POST | `/api/admin/place-requests/:id/reject` | Signed in, allowed to change | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| GET | `/api/admin/places` | Signed in, checked with AccessLobby now | [places-admin.controller.ts](../../apps/api/src/places/places-admin.controller.ts) |
| POST | `/api/admin/places/:id/merge` | Signed in, allowed to change | [places-admin.controller.ts](../../apps/api/src/places/places-admin.controller.ts) |
| GET | `/api/admin/places/duplicates` | Signed in, checked with AccessLobby now | [places-admin.controller.ts](../../apps/api/src/places/places-admin.controller.ts) |
| POST | `/api/admin/places/duplicates/dismiss` | Signed in, allowed to change | [places-admin.controller.ts](../../apps/api/src/places/places-admin.controller.ts) |
| POST | `/api/admin/places/duplicates/merge-imported` | Signed in, allowed to change | [places-admin.controller.ts](../../apps/api/src/places/places-admin.controller.ts) |
| POST | `/api/admin/places/imports` | Signed in, allowed to change | [places-admin.controller.ts](../../apps/api/src/places/places-admin.controller.ts) |
| POST | `/api/admin/places/imports/:id/activate` | Signed in, allowed to change | [places-admin.controller.ts](../../apps/api/src/places/places-admin.controller.ts) |
| POST | `/api/admin/places/imports/:id/discard` | Signed in, allowed to change | [places-admin.controller.ts](../../apps/api/src/places/places-admin.controller.ts) |
| POST | `/api/admin/places/imports/:id/rollback` | Signed in, allowed to change | [places-admin.controller.ts](../../apps/api/src/places/places-admin.controller.ts) |
| PUT | `/api/admin/places/settings` | Signed in, allowed to change | [places-admin.controller.ts](../../apps/api/src/places/places-admin.controller.ts) |
| GET | `/api/admin/posts/:id` | Signed in, checked with AccessLobby now | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| GET | `/api/admin/posts/:id/article` | Signed in, checked with AccessLobby now | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| PUT | `/api/admin/posts/:id/article` | Signed in, allowed to change | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| POST | `/api/admin/posts/:id/article/regenerate` | Signed in, allowed to change | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| POST | `/api/admin/posts/:id/remove` | Signed in, allowed to change | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| POST | `/api/admin/posts/:id/review` | Signed in, allowed to change | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| GET | `/api/admin/promotions` | Signed in, checked with AccessLobby now | [promotion.controller.ts](../../apps/api/src/promotions/promotion.controller.ts) |
| GET | `/api/admin/promotions/:id/ledger` | Signed in, checked with AccessLobby now | [promotion.controller.ts](../../apps/api/src/promotions/promotion.controller.ts) |
| POST | `/api/admin/promotions/:id/steps` | Signed in, allowed to change | [promotion.controller.ts](../../apps/api/src/promotions/promotion.controller.ts) |
| PUT | `/api/admin/promotions/settings` | Signed in, password just entered | [promotion.controller.ts](../../apps/api/src/promotions/promotion.controller.ts) |
| GET | `/api/admin/rankings` | Signed in, checked with AccessLobby now | [research.controller.ts](../../apps/api/src/admin/research.controller.ts) |
| POST | `/api/admin/rankings` | Signed in, allowed to change | [research.controller.ts](../../apps/api/src/admin/research.controller.ts) |
| GET | `/api/admin/rankings/:id` | Signed in, checked with AccessLobby now | [research.controller.ts](../../apps/api/src/admin/research.controller.ts) |
| PUT | `/api/admin/rankings/:id` | Signed in, allowed to change | [research.controller.ts](../../apps/api/src/admin/research.controller.ts) |
| POST | `/api/admin/rankings/:id/publish` | Signed in, allowed to change | [research.controller.ts](../../apps/api/src/admin/research.controller.ts) |
| POST | `/api/admin/rankings/:id/withdraw` | Signed in, allowed to change | [research.controller.ts](../../apps/api/src/admin/research.controller.ts) |
| GET | `/api/admin/referrals` | Signed in | [referrals.ts](../../apps/api/src/auth/referrals.ts) |
| GET | `/api/admin/report-appeals` | Signed in, checked with AccessLobby now | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| POST | `/api/admin/report-appeals/:id/decide` | Signed in, allowed to change | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| POST | `/api/admin/reports/:id/resolve` | Signed in, allowed to change | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| GET | `/api/admin/requests` | Signed in, checked with AccessLobby now | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| POST | `/api/admin/requests/:id/approve` | Signed in, password just entered | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| POST | `/api/admin/requests/:id/cancel` | Signed in, allowed to change | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| POST | `/api/admin/requests/:id/reject` | Signed in, allowed to change | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| GET | `/api/admin/revenue` | Signed in, checked with AccessLobby now | [commerce.controller.ts](../../apps/api/src/commerce/commerce.controller.ts) |
| GET | `/api/admin/review` | Signed in, checked with AccessLobby now | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| GET | `/api/admin/search-to-visit` | Signed in, checked with AccessLobby now | [analytics.controller.ts](../../apps/api/src/analytics/analytics.controller.ts) |
| POST | `/api/admin/service-attachments/:id/review` | Signed in, allowed to change | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| GET | `/api/admin/settings/ai` | Signed in, checked with AccessLobby now | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| PUT | `/api/admin/settings/ai` | Signed in, allowed to change | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| POST | `/api/admin/settings/ai/prices/apply` | Signed in, allowed to change | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| POST | `/api/admin/settings/ai/prices/check` | Signed in, allowed to change | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| GET | `/api/admin/settings/articles` | Signed in, checked with AccessLobby now | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| PUT | `/api/admin/settings/articles` | Signed in, allowed to change | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| GET | `/api/admin/settings/keys` | Signed in, checked with AccessLobby now | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| DELETE | `/api/admin/settings/keys/:provider` | Signed in, password just entered | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| PUT | `/api/admin/settings/keys/:provider` | Signed in, password just entered | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| PUT | `/api/admin/settings/keys/auto-articles` | Signed in, password just entered | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| GET | `/api/admin/shop` | Signed in, checked with AccessLobby now | [shop.controller.ts](../../apps/api/src/shop/shop.controller.ts) |
| GET | `/api/admin/shop/availability` | Signed in, checked with AccessLobby now | [shop-visibility.module.ts](../../apps/api/src/shop/shop-visibility.module.ts) |
| PUT | `/api/admin/shop/availability` | Signed in, password just entered | [shop-visibility.module.ts](../../apps/api/src/shop/shop-visibility.module.ts) |
| GET | `/api/admin/shop/hides` | Signed in, checked with AccessLobby now | [shop.controller.ts](../../apps/api/src/shop/shop.controller.ts) |
| POST | `/api/admin/shop/hides` | Signed in, allowed to change | [shop.controller.ts](../../apps/api/src/shop/shop.controller.ts) |
| POST | `/api/admin/shop/hides/:id/lift` | Signed in, allowed to change | [shop.controller.ts](../../apps/api/src/shop/shop.controller.ts) |
| GET | `/api/admin/shop/orders` | Signed in, checked with AccessLobby now | [shop.controller.ts](../../apps/api/src/shop/shop.controller.ts) |
| GET | `/api/admin/shop/orders/:id` | Signed in, checked with AccessLobby now | [shop.controller.ts](../../apps/api/src/shop/shop.controller.ts) |
| POST | `/api/admin/shop/orders/:id/steps` | Signed in, allowed to change | [shop.controller.ts](../../apps/api/src/shop/shop.controller.ts) |
| GET | `/api/admin/shop/requests` | Signed in, checked with AccessLobby now | [product-requests.controller.ts](../../apps/api/src/shop/product-requests.controller.ts) |
| POST | `/api/admin/shop/requests` | Signed in, allowed to change | [product-requests.controller.ts](../../apps/api/src/shop/product-requests.controller.ts) |
| POST | `/api/admin/shop/requests/again` | Signed in, allowed to change | [product-requests.controller.ts](../../apps/api/src/shop/product-requests.controller.ts) |
| POST | `/api/admin/shop/requests/ordered` | Signed in, allowed to change | [product-requests.controller.ts](../../apps/api/src/shop/product-requests.controller.ts) |
| PUT | `/api/admin/shop/settings` | Signed in, password just entered | [shop.controller.ts](../../apps/api/src/shop/shop.controller.ts) |
| GET | `/api/admin/shop/stores` | Signed in, checked with AccessLobby now | [shop.controller.ts](../../apps/api/src/shop/shop.controller.ts) |
| PUT | `/api/admin/shop/stores/:key` | Signed in, password just entered | [shop.controller.ts](../../apps/api/src/shop/shop.controller.ts) |
| POST | `/api/admin/shop/stores/:key/steps` | Signed in, allowed to change | [shop.controller.ts](../../apps/api/src/shop/shop.controller.ts) |
| GET | `/api/admin/summary` | Signed in, checked with AccessLobby now | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| GET | `/api/admin/surveys` | Signed in, checked with AccessLobby now | [surveys.controller.ts](../../apps/api/src/surveys/surveys.controller.ts) |
| POST | `/api/admin/surveys` | Signed in, allowed to change | [surveys.controller.ts](../../apps/api/src/surveys/surveys.controller.ts) |
| PUT | `/api/admin/surveys/:id` | Signed in, allowed to change | [surveys.controller.ts](../../apps/api/src/surveys/surveys.controller.ts) |
| DELETE | `/api/admin/test-data` | Signed in, allowed to change | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| GET | `/api/admin/test-data` | Signed in, checked with AccessLobby now | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| POST | `/api/admin/test-data` | Signed in, allowed to change | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| GET | `/api/admin/users` | Signed in, checked with AccessLobby now | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| PUT | `/api/admin/users/:id/deactivation` | Signed in, password just entered | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| DELETE | `/api/admin/users/:id/handle` | Signed in, allowed to change | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| PUT | `/api/admin/users/:id/name` | Signed in, allowed to change | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| PUT | `/api/admin/users/:id/plan` | Signed in, password just entered | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| GET | `/api/admin/waitlist` | Signed in | [invites.ts](../../apps/api/src/auth/invites.ts) |
| POST | `/api/admin/waitlist/:id/invite` | Signed in, allowed to change | [invites.ts](../../apps/api/src/auth/invites.ts) |
| POST | `/api/admin/waitlist/:id/send-now` | Signed in, allowed to change | [invites.ts](../../apps/api/src/auth/invites.ts) |
| POST | `/api/admin/waitlist/test-email` | Signed in, allowed to change | [invites.ts](../../apps/api/src/auth/invites.ts) |
| GET | `/api/admin/wallet` | Signed in, checked with AccessLobby now | [wallet.controller.ts](../../apps/api/src/wallet/wallet.controller.ts) |
| POST | `/api/admin/wallet/adjustments` | Signed in, password just entered | [wallet.controller.ts](../../apps/api/src/wallet/wallet.controller.ts) |
| PUT | `/api/admin/wallet/settings` | Signed in, password just entered | [wallet.controller.ts](../../apps/api/src/wallet/wallet.controller.ts) |
| GET | `/api/ads/catalogue` | No member check | [ads.controller.ts](../../apps/api/src/promotions/ads.controller.ts) |
| POST | `/api/ads/events/click` | Anyone; knows a signed-in viewer | [ads.controller.ts](../../apps/api/src/promotions/ads.controller.ts) |
| POST | `/api/ads/events/view` | Anyone; knows a signed-in viewer | [ads.controller.ts](../../apps/api/src/promotions/ads.controller.ts) |
| GET | `/api/ads/sponsorships` | Signed in | [ads.controller.ts](../../apps/api/src/promotions/ads.controller.ts) |
| POST | `/api/ads/sponsorships` | Signed in, allowed to change | [ads.controller.ts](../../apps/api/src/promotions/ads.controller.ts) |
| POST | `/api/ads/sponsorships/:id/cancel` | Signed in, allowed to change | [ads.controller.ts](../../apps/api/src/promotions/ads.controller.ts) |
| POST | `/api/ads/sponsorships/quote` | Signed in | [ads.controller.ts](../../apps/api/src/promotions/ads.controller.ts) |
| GET | `/api/ads/spot` | Anyone; knows a signed-in viewer | [ads.controller.ts](../../apps/api/src/promotions/ads.controller.ts) |
| GET | `/api/auth/callback` | Decided in the service | [auth.controller.ts](../../apps/api/src/auth/auth.controller.ts) |
| GET | `/api/auth/deletion-check` | Decided in the service | [auth.controller.ts](../../apps/api/src/auth/auth.controller.ts) |
| PUT | `/api/auth/deletion-check` | Decided in the service | [auth.controller.ts](../../apps/api/src/auth/auth.controller.ts) |
| GET | `/api/auth/login` | Decided in the service | [auth.controller.ts](../../apps/api/src/auth/auth.controller.ts) |
| POST | `/api/auth/logout` | Decided in the service | [auth.controller.ts](../../apps/api/src/auth/auth.controller.ts) |
| GET | `/api/auth/me` | Decided in the service | [auth.controller.ts](../../apps/api/src/auth/auth.controller.ts) |
| GET | `/api/auth/organization-seats` | Decided in the service | [auth.controller.ts](../../apps/api/src/auth/auth.controller.ts) |
| DELETE | `/api/auth/organization-seats/:person` | Decided in the service | [auth.controller.ts](../../apps/api/src/auth/auth.controller.ts) |
| PUT | `/api/auth/organization-type` | Decided in the service | [auth.controller.ts](../../apps/api/src/auth/auth.controller.ts) |
| GET | `/api/auth/organizations` | Decided in the service | [auth.controller.ts](../../apps/api/src/auth/auth.controller.ts) |
| GET | `/api/auth/organizations/:id/profile` | Decided in the service | [auth.controller.ts](../../apps/api/src/auth/auth.controller.ts) |
| POST | `/api/auth/organizations/:id/profile` | Decided in the service | [auth.controller.ts](../../apps/api/src/auth/auth.controller.ts) |
| POST | `/api/auth/organizations/open` | Decided in the service | [auth.controller.ts](../../apps/api/src/auth/auth.controller.ts) |
| GET | `/api/auth/sign-ins` | Decided in the service | [auth.controller.ts](../../apps/api/src/auth/auth.controller.ts) |
| DELETE | `/api/auth/sign-ins/:id` | Decided in the service | [auth.controller.ts](../../apps/api/src/auth/auth.controller.ts) |
| GET | `/api/auth/signup` | Decided in the service | [auth.controller.ts](../../apps/api/src/auth/auth.controller.ts) |
| POST | `/api/auth/switch-account` | Decided in the service | [auth.controller.ts](../../apps/api/src/auth/auth.controller.ts) |
| GET | `/api/auth/two-step` | Decided in the service | [auth.controller.ts](../../apps/api/src/auth/auth.controller.ts) |
| GET | `/api/availability` | No member check | [shop-visibility.module.ts](../../apps/api/src/shop/shop-visibility.module.ts) |
| POST | `/api/billing/choose` | Signed in, allowed to change | [billing.controller.ts](../../apps/api/src/billing/billing.controller.ts) |
| POST | `/api/billing/extra-seats` | Signed in, allowed to change | [billing.controller.ts](../../apps/api/src/billing/billing.controller.ts) |
| DELETE | `/api/billing/invoices/:id` | Signed in, allowed to change | [billing.controller.ts](../../apps/api/src/billing/billing.controller.ts) |
| GET | `/api/billing/invoices/:id` | Signed in | [billing.controller.ts](../../apps/api/src/billing/billing.controller.ts) |
| POST | `/api/billing/invoices/:id/simulate` | Signed in, allowed to change | [billing.controller.ts](../../apps/api/src/billing/billing.controller.ts) |
| GET | `/api/billing/me` | Signed in | [billing.controller.ts](../../apps/api/src/billing/billing.controller.ts) |
| GET | `/api/billing/medusa/return` | No member check | [billing.controller.ts](../../apps/api/src/billing/billing.controller.ts) |
| POST | `/api/billing/medusa/webhook` | No member check | [billing.controller.ts](../../apps/api/src/billing/billing.controller.ts) |
| GET | `/api/billing/paystack/callback` | No member check | [billing.controller.ts](../../apps/api/src/billing/billing.controller.ts) |
| POST | `/api/billing/paystack/webhook` | No member check | [billing.controller.ts](../../apps/api/src/billing/billing.controller.ts) |
| GET | `/api/billing/pilot` | Signed in | [pilot.controller.ts](../../apps/api/src/intelligence/pilot.controller.ts) |
| POST | `/api/billing/pilot/claim` | Signed in, allowed to change | [pilot.controller.ts](../../apps/api/src/intelligence/pilot.controller.ts) |
| POST | `/api/billing/quote` | Signed in | [billing.controller.ts](../../apps/api/src/billing/billing.controller.ts) |
| GET | `/api/billing/use` | Signed in | [billing.controller.ts](../../apps/api/src/billing/billing.controller.ts) |
| POST | `/api/billing/woocommerce/webhook` | No member check | [billing.controller.ts](../../apps/api/src/billing/billing.controller.ts) |
| POST | `/api/bookings` | Signed in, allowed to change | [booking.controller.ts](../../apps/api/src/bookings/booking.controller.ts) |
| GET | `/api/bookings/:id/move` | Signed in | [booking.controller.ts](../../apps/api/src/bookings/booking.controller.ts) |
| POST | `/api/bookings/:id/move` | Signed in, allowed to change | [booking.controller.ts](../../apps/api/src/bookings/booking.controller.ts) |
| POST | `/api/bookings/:id/move/:moveId` | Signed in, allowed to change | [booking.controller.ts](../../apps/api/src/bookings/booking.controller.ts) |
| GET | `/api/bookings/:id/review` | Signed in | [visit-review.controller.ts](../../apps/api/src/bookings/visit-review.controller.ts) |
| PUT | `/api/bookings/:id/review` | Signed in, allowed to change | [visit-review.controller.ts](../../apps/api/src/bookings/visit-review.controller.ts) |
| POST | `/api/bookings/:id/simulate` | Signed in, allowed to change | [booking.controller.ts](../../apps/api/src/bookings/booking.controller.ts) |
| POST | `/api/bookings/:id/steps` | Signed in, allowed to change | [booking.controller.ts](../../apps/api/src/bookings/booking.controller.ts) |
| POST | `/api/bookings/:id/whatsapp` | Signed in, allowed to change | [booking.controller.ts](../../apps/api/src/bookings/booking.controller.ts) |
| GET | `/api/bookings/availability` | Signed in | [booking.controller.ts](../../apps/api/src/bookings/booking.controller.ts) |
| POST | `/api/bookings/days-off` | Signed in, allowed to change | [booking.controller.ts](../../apps/api/src/bookings/booking.controller.ts) |
| DELETE | `/api/bookings/days-off/:id` | Signed in, allowed to change | [booking.controller.ts](../../apps/api/src/bookings/booking.controller.ts) |
| GET | `/api/bookings/link/:sellerId` | No member check | [booking.controller.ts](../../apps/api/src/bookings/booking.controller.ts) |
| GET | `/api/bookings/me` | Signed in | [booking.controller.ts](../../apps/api/src/bookings/booking.controller.ts) |
| GET | `/api/bookings/options` | No member check | [booking.controller.ts](../../apps/api/src/bookings/booking.controller.ts) |
| POST | `/api/bookings/owed/pay` | Signed in, allowed to change | [booking.controller.ts](../../apps/api/src/bookings/booking.controller.ts) |
| PUT | `/api/bookings/payout` | Signed in, password just entered | [booking.controller.ts](../../apps/api/src/bookings/booking.controller.ts) |
| GET | `/api/bookings/payout/banks` | Signed in | [booking.controller.ts](../../apps/api/src/bookings/booking.controller.ts) |
| GET | `/api/bookings/paystack/callback` | No member check | [booking.controller.ts](../../apps/api/src/bookings/booking.controller.ts) |
| DELETE | `/api/bookings/schedule` | Signed in, allowed to change | [booking.controller.ts](../../apps/api/src/bookings/booking.controller.ts) |
| PUT | `/api/bookings/schedule` | Signed in, allowed to change | [booking.controller.ts](../../apps/api/src/bookings/booking.controller.ts) |
| GET | `/api/bookings/seller` | Signed in | [booking.controller.ts](../../apps/api/src/bookings/booking.controller.ts) |
| GET | `/api/bookings/sellers/:sellerId` | Anyone; knows a signed-in viewer | [booking.controller.ts](../../apps/api/src/bookings/booking.controller.ts) |
| DELETE | `/api/bookings/services/:offeringId` | Signed in, allowed to change | [booking.controller.ts](../../apps/api/src/bookings/booking.controller.ts) |
| PUT | `/api/bookings/services/:offeringId` | Signed in, allowed to change | [booking.controller.ts](../../apps/api/src/bookings/booking.controller.ts) |
| Any | `/api/client-errors` | No member check | [main.ts](../../apps/api/src/main.ts) |
| GET | `/api/collections` | Signed in | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| POST | `/api/collections` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| DELETE | `/api/collections/:id` | Decided in the service | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| GET | `/api/collections/:id` | Anyone; knows a signed-in viewer | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| GET | `/api/collections/:id/privacy-impact` | Signed in | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| PATCH | `/api/collections/:id/visibility` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| GET | `/api/collections/public` | Anyone; knows a signed-in viewer | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| DELETE | `/api/comments/:id` | Decided in the service | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| POST | `/api/comments/:id/reports` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| POST | `/api/commerce/events` | Anyone; knows a signed-in viewer | [commerce.controller.ts](../../apps/api/src/commerce/commerce.controller.ts) |
| POST | `/api/contact` | Anyone; knows a signed-in viewer | [contact.controller.ts](../../apps/api/src/contact/contact.controller.ts) |
| GET | `/api/contact/mine` | Signed in | [contact.controller.ts](../../apps/api/src/contact/contact.controller.ts) |
| GET | `/api/contact/topics` | No member check | [contact.controller.ts](../../apps/api/src/contact/contact.controller.ts) |
| GET | `/api/content-domains` | No member check | [content-domains.ts](../../apps/api/src/content/content-domains.ts) |
| GET | `/api/countries` | No member check | [countries.ts](../../apps/api/src/countries/countries.ts) |
| Any | `/api/csp-report` | No member check | [main.ts](../../apps/api/src/main.ts) |
| GET | `/api/enquiries` | Signed in | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| POST | `/api/enquiries` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| GET | `/api/enquiries/:id` | Signed in | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| POST | `/api/enquiries/:id/close` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| POST | `/api/enquiries/:id/messages/:messageId/report` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| POST | `/api/enquiries/:id/read` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| POST | `/api/enquiries/:id/replies` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| POST | `/api/events` | Anyone; knows a signed-in viewer | [analytics.controller.ts](../../apps/api/src/analytics/analytics.controller.ts) |
| GET | `/api/featured` | Anyone; knows a signed-in viewer | [featured.controller.ts](../../apps/api/src/content/featured.controller.ts) |
| POST | `/api/featured/activate` | Signed in, allowed to change | [featured.controller.ts](../../apps/api/src/content/featured.controller.ts) |
| POST | `/api/featured/appearances` | Signed in, allowed to change | [featured.controller.ts](../../apps/api/src/content/featured.controller.ts) |
| GET | `/api/featured/me` | Signed in | [featured.controller.ts](../../apps/api/src/content/featured.controller.ts) |
| GET | `/api/feed/sponsored` | Anyone; knows a signed-in viewer | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| GET | `/api/health/live` | No member check | [health.ts](../../apps/api/src/health.ts) |
| GET | `/api/health/ready` | No member check | [health.ts](../../apps/api/src/health.ts) |
| GET | `/api/health/watch` | No member check | [health.ts](../../apps/api/src/health.ts) |
| GET | `/api/insights` | Signed in | [analytics.controller.ts](../../apps/api/src/analytics/analytics.controller.ts) |
| POST | `/api/install/events` | No member check | [install.controller.ts](../../apps/api/src/content/install.controller.ts) |
| GET | `/api/install/settings` | No member check | [install.controller.ts](../../apps/api/src/content/install.controller.ts) |
| POST | `/api/intelligence/checkout` | Signed in, allowed to change | [intelligence.controller.ts](../../apps/api/src/intelligence/intelligence.controller.ts) |
| DELETE | `/api/intelligence/invoices/:id` | Signed in, allowed to change | [intelligence.controller.ts](../../apps/api/src/intelligence/intelligence.controller.ts) |
| GET | `/api/intelligence/invoices/:id` | Signed in | [intelligence.controller.ts](../../apps/api/src/intelligence/intelligence.controller.ts) |
| POST | `/api/intelligence/invoices/:id/simulate` | Signed in, allowed to change | [intelligence.controller.ts](../../apps/api/src/intelligence/intelligence.controller.ts) |
| GET | `/api/intelligence/me` | Signed in | [intelligence.controller.ts](../../apps/api/src/intelligence/intelligence.controller.ts) |
| GET | `/api/intelligence/paystack/callback` | No member check | [intelligence.controller.ts](../../apps/api/src/intelligence/intelligence.controller.ts) |
| GET | `/api/intelligence/plans` | No member check | [intelligence.controller.ts](../../apps/api/src/intelligence/intelligence.controller.ts) |
| POST | `/api/intelligence/quote` | Signed in | [intelligence.controller.ts](../../apps/api/src/intelligence/intelligence.controller.ts) |
| GET | `/api/intelligence/reports` | No member check | [reports.controller.ts](../../apps/api/src/intelligence/reports.controller.ts) |
| GET | `/api/intelligence/reports/:id` | Signed in | [reports.controller.ts](../../apps/api/src/intelligence/reports.controller.ts) |
| GET | `/api/invites` | Signed in | [invites.ts](../../apps/api/src/auth/invites.ts) |
| GET | `/api/invites/from/:token` | No member check | [referrals.ts](../../apps/api/src/auth/referrals.ts) |
| GET | `/api/me/asks` | Signed in | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| PUT | `/api/me/asks` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| GET | `/api/me/billing-name` | Signed in | [account-data.controller.ts](../../apps/api/src/content/account-data.controller.ts) |
| PUT | `/api/me/billing-name` | Signed in, allowed to change | [account-data.controller.ts](../../apps/api/src/content/account-data.controller.ts) |
| GET | `/api/me/blocks` | Signed in | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| GET | `/api/me/contacts` | Signed in | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| POST | `/api/me/contacts` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| DELETE | `/api/me/contacts/:id` | Decided in the service | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| GET | `/api/me/content-decisions` | Signed in | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| POST | `/api/me/content-decisions/:id/review` | Signed in, allowed to change | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| DELETE | `/api/me/deactivation` | Signed in, allowed to change | [account-data.controller.ts](../../apps/api/src/content/account-data.controller.ts) |
| POST | `/api/me/deactivation` | Signed in, allowed to change | [account-data.controller.ts](../../apps/api/src/content/account-data.controller.ts) |
| DELETE | `/api/me/deletion` | Signed in, allowed to change | [account-data.controller.ts](../../apps/api/src/content/account-data.controller.ts) |
| GET | `/api/me/deletion` | Signed in | [account-data.controller.ts](../../apps/api/src/content/account-data.controller.ts) |
| POST | `/api/me/deletion` | Decided in the service | [account-data.controller.ts](../../apps/api/src/content/account-data.controller.ts) |
| GET | `/api/me/export` | Signed in | [account-data.controller.ts](../../apps/api/src/content/account-data.controller.ts) |
| GET | `/api/me/interests` | Signed in | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| PUT | `/api/me/interests` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| GET | `/api/me/recommendations` | Signed in | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| PUT | `/api/me/recommendations` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| GET | `/api/me/reports` | Signed in | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| POST | `/api/me/reports/:kind/:id/appeal` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| GET | `/api/me/whatsapp` | Signed in | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| PUT | `/api/me/whatsapp` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| GET | `/api/media` | Decided in the service | [media.ts](../../apps/api/src/media.ts) |
| DELETE | `/api/media/:id` | Decided in the service | [media.ts](../../apps/api/src/media.ts) |
| POST | `/api/media/:id/complete` | Decided in the service | [media.ts](../../apps/api/src/media.ts) |
| GET | `/api/media/:id/content` | Decided in the service | [media.ts](../../apps/api/src/media.ts) |
| POST | `/api/media/:id/resume` | Decided in the service | [media.ts](../../apps/api/src/media.ts) |
| GET | `/api/media/:id/transcript` | Signed in | [transcripts.controller.ts](../../apps/api/src/content/transcripts.controller.ts) |
| POST | `/api/media/:id/transcript` | Signed in, allowed to change | [transcripts.controller.ts](../../apps/api/src/content/transcripts.controller.ts) |
| PATCH | `/api/media/:id/visibility` | Decided in the service | [media.ts](../../apps/api/src/media.ts) |
| POST | `/api/media/uploads` | Decided in the service | [media.ts](../../apps/api/src/media.ts) |
| GET | `/api/media/usage` | Decided in the service | [media.ts](../../apps/api/src/media.ts) |
| Any | `/api/metrics` | No member check | [main.ts](../../apps/api/src/main.ts) |
| GET | `/api/my/posts` | Signed in | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| GET | `/api/notification-settings` | Signed in | [push.controller.ts](../../apps/api/src/push/push.controller.ts) |
| PUT | `/api/notification-settings` | Signed in, allowed to change | [push.controller.ts](../../apps/api/src/push/push.controller.ts) |
| GET | `/api/notifications` | Signed in | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| PATCH | `/api/notifications/:id/read` | Signed in, allowed to change | [admin.controller.ts](../../apps/api/src/admin/admin.controller.ts) |
| GET | `/api/offerings` | Anyone for some requests, otherwise signed in | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| POST | `/api/offerings` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| GET | `/api/offerings/:id` | Anyone; knows a signed-in viewer | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| PATCH | `/api/offerings/:id` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| POST | `/api/offerings/:id/archive` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| GET | `/api/offerings/:id/reviews` | Anyone; knows a signed-in viewer | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| POST | `/api/offerings/:id/reviews` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| POST | `/api/offerings/:id/unarchive` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| GET | `/api/offerings/find` | Signed in | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| GET | `/api/out/flairoc/:id` | Anyone; knows a signed-in viewer | [commerce.controller.ts](../../apps/api/src/commerce/commerce.controller.ts) |
| GET | `/api/out/store/:id` | Anyone; knows a signed-in viewer | [shop.controller.ts](../../apps/api/src/shop/shop.controller.ts) |
| GET | `/api/people` | Anyone; knows a signed-in viewer | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| GET | `/api/people/share-search` | Signed in | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| POST | `/api/place-requests` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| GET | `/api/places` | No member check | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| POST | `/api/places/nearby` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| GET | `/api/plans` | No member check | [billing.controller.ts](../../apps/api/src/billing/billing.controller.ts) |
| GET | `/api/posts` | Anyone; knows a signed-in viewer | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| POST | `/api/posts` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| DELETE | `/api/posts/:id` | Decided in the service | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| GET | `/api/posts/:id` | Anyone; knows a signed-in viewer | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| PATCH | `/api/posts/:id` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| PATCH | `/api/posts/:id/article` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| POST | `/api/posts/:id/article/approve` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| POST | `/api/posts/:id/article/rewrite` | Signed in, allowed to change | [transcripts.controller.ts](../../apps/api/src/content/transcripts.controller.ts) |
| DELETE | `/api/posts/:id/attachment` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| POST | `/api/posts/:id/attachment` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| PATCH | `/api/posts/:id/attachment-policy` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| GET | `/api/posts/:id/attachments` | Anyone; knows a signed-in viewer | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| GET | `/api/posts/:id/comments` | Anyone; knows a signed-in viewer | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| POST | `/api/posts/:id/comments` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| DELETE | `/api/posts/:id/like` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| POST | `/api/posts/:id/like` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| GET | `/api/posts/:id/page` | Anyone; knows a signed-in viewer | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| GET | `/api/posts/:id/privacy-impact` | Signed in | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| GET | `/api/posts/:id/related` | Anyone; knows a signed-in viewer | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| POST | `/api/posts/:id/reports` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| DELETE | `/api/posts/:id/save` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| POST | `/api/posts/:id/save` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| PATCH | `/api/posts/:id/style` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| GET | `/api/posts/:id/transcript` | Signed in | [transcripts.controller.ts](../../apps/api/src/content/transcripts.controller.ts) |
| PATCH | `/api/posts/:id/transcript` | Signed in, allowed to change | [transcripts.controller.ts](../../apps/api/src/content/transcripts.controller.ts) |
| PATCH | `/api/posts/:id/visibility` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| POST | `/api/promotion-events/click` | Anyone; knows a signed-in viewer | [promotion.controller.ts](../../apps/api/src/promotions/promotion.controller.ts) |
| POST | `/api/promotion-events/impression` | Anyone; knows a signed-in viewer | [promotion.controller.ts](../../apps/api/src/promotions/promotion.controller.ts) |
| POST | `/api/promotions` | Signed in, allowed to change | [promotion.controller.ts](../../apps/api/src/promotions/promotion.controller.ts) |
| GET | `/api/promotions/:id` | Signed in | [promotion.controller.ts](../../apps/api/src/promotions/promotion.controller.ts) |
| PUT | `/api/promotions/:id/audience` | Signed in, allowed to change | [promotion.controller.ts](../../apps/api/src/promotions/promotion.controller.ts) |
| POST | `/api/promotions/:id/cancel` | Signed in, allowed to change | [promotion.controller.ts](../../apps/api/src/promotions/promotion.controller.ts) |
| POST | `/api/promotions/:id/checkout` | Signed in, allowed to change | [promotion.controller.ts](../../apps/api/src/promotions/promotion.controller.ts) |
| POST | `/api/promotions/:id/credit` | Signed in, allowed to change | [promotion.controller.ts](../../apps/api/src/promotions/promotion.controller.ts) |
| POST | `/api/promotions/:id/extend` | Signed in, allowed to change | [promotion.controller.ts](../../apps/api/src/promotions/promotion.controller.ts) |
| POST | `/api/promotions/:id/simulate` | Signed in, allowed to change | [promotion.controller.ts](../../apps/api/src/promotions/promotion.controller.ts) |
| POST | `/api/promotions/:id/wallet` | Signed in, allowed to change | [promotion.controller.ts](../../apps/api/src/promotions/promotion.controller.ts) |
| POST | `/api/promotions/bundle/:id/simulate` | Signed in, allowed to change | [promotion.controller.ts](../../apps/api/src/promotions/promotion.controller.ts) |
| POST | `/api/promotions/bundle/checkout` | Signed in, allowed to change | [promotion.controller.ts](../../apps/api/src/promotions/promotion.controller.ts) |
| POST | `/api/promotions/bundle/quote` | Signed in | [promotion.controller.ts](../../apps/api/src/promotions/promotion.controller.ts) |
| POST | `/api/promotions/bundle/wallet` | Signed in, allowed to change | [promotion.controller.ts](../../apps/api/src/promotions/promotion.controller.ts) |
| GET | `/api/promotions/ideas` | Signed in | [promotion.controller.ts](../../apps/api/src/promotions/promotion.controller.ts) |
| GET | `/api/promotions/me` | Signed in | [promotion.controller.ts](../../apps/api/src/promotions/promotion.controller.ts) |
| PUT | `/api/promotions/permission` | Signed in, allowed to change | [promotion.controller.ts](../../apps/api/src/promotions/promotion.controller.ts) |
| GET | `/api/promotions/posts/:postId` | Signed in | [promotion.controller.ts](../../apps/api/src/promotions/promotion.controller.ts) |
| POST | `/api/promotions/quote` | Signed in | [promotion.controller.ts](../../apps/api/src/promotions/promotion.controller.ts) |
| GET | `/api/push/key` | No member check | [push.controller.ts](../../apps/api/src/push/push.controller.ts) |
| DELETE | `/api/push/subscriptions` | Signed in, allowed to change | [push.controller.ts](../../apps/api/src/push/push.controller.ts) |
| POST | `/api/push/subscriptions` | Signed in, allowed to change | [push.controller.ts](../../apps/api/src/push/push.controller.ts) |
| GET | `/api/rankings` | No member check | [research.controller.ts](../../apps/api/src/admin/research.controller.ts) |
| GET | `/api/rankings/:id` | No member check | [research.controller.ts](../../apps/api/src/admin/research.controller.ts) |
| GET | `/api/rankings/countries` | No member check | [research.controller.ts](../../apps/api/src/admin/research.controller.ts) |
| POST | `/api/reviews/:id/reply` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| GET | `/api/saved` | Signed in | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| GET | `/api/search` | Anyone; knows a signed-in viewer | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| GET | `/api/share/accounts/:id` | No member check | [share.controller.ts](../../apps/api/src/content/share.controller.ts) |
| GET | `/api/share/posts/:id` | No member check | [share.controller.ts](../../apps/api/src/content/share.controller.ts) |
| GET | `/api/share/sitemap` | No member check | [share.controller.ts](../../apps/api/src/content/share.controller.ts) |
| GET | `/api/share/sitemap/:kind` | No member check | [share.controller.ts](../../apps/api/src/content/share.controller.ts) |
| GET | `/api/shop` | No member check | [shop.controller.ts](../../apps/api/src/shop/shop.controller.ts) |
| GET | `/api/shop/bag` | Signed in | [shop.controller.ts](../../apps/api/src/shop/shop.controller.ts) |
| POST | `/api/shop/bag/:productId` | Signed in, allowed to change | [shop.controller.ts](../../apps/api/src/shop/shop.controller.ts) |
| PUT | `/api/shop/bag/:productId` | Signed in, allowed to change | [shop.controller.ts](../../apps/api/src/shop/shop.controller.ts) |
| POST | `/api/shop/checkout` | Signed in, allowed to change | [shop.controller.ts](../../apps/api/src/shop/shop.controller.ts) |
| GET | `/api/shop/checkout-options` | Signed in | [shop.controller.ts](../../apps/api/src/shop/shop.controller.ts) |
| GET | `/api/shop/compare` | No member check | [product-reviews.controller.ts](../../apps/api/src/shop/product-reviews.controller.ts) |
| GET | `/api/shop/demand` | No member check | [product-requests.controller.ts](../../apps/api/src/shop/product-requests.controller.ts) |
| GET | `/api/shop/hides` | No member check | [shop.controller.ts](../../apps/api/src/shop/shop.controller.ts) |
| GET | `/api/shop/orders/:id/momo` | Signed in | [shop.controller.ts](../../apps/api/src/shop/shop.controller.ts) |
| POST | `/api/shop/orders/:id/momo/extend` | Signed in, allowed to change | [shop.controller.ts](../../apps/api/src/shop/shop.controller.ts) |
| POST | `/api/shop/orders/:id/momo/proof` | Signed in, allowed to change | [shop.controller.ts](../../apps/api/src/shop/shop.controller.ts) |
| POST | `/api/shop/orders/:id/steps` | Signed in, allowed to change | [shop.controller.ts](../../apps/api/src/shop/shop.controller.ts) |
| GET | `/api/shop/pictures/:id/:name` | No member check | [shop.controller.ts](../../apps/api/src/shop/shop.controller.ts) |
| POST | `/api/shop/places` | Signed in, allowed to change | [places.controller.ts](../../apps/api/src/shop/places.controller.ts) |
| DELETE | `/api/shop/places/:id` | Signed in, allowed to change | [places.controller.ts](../../apps/api/src/shop/places.controller.ts) |
| PUT | `/api/shop/places/:id` | Signed in, allowed to change | [places.controller.ts](../../apps/api/src/shop/places.controller.ts) |
| GET | `/api/shop/products/:id` | No member check | [shop.controller.ts](../../apps/api/src/shop/shop.controller.ts) |
| DELETE | `/api/shop/products/:id/review` | Decided in the service | [product-reviews.controller.ts](../../apps/api/src/shop/product-reviews.controller.ts) |
| PUT | `/api/shop/products/:id/review` | Signed in, allowed to change | [product-reviews.controller.ts](../../apps/api/src/shop/product-reviews.controller.ts) |
| GET | `/api/shop/products/:id/reviews` | Anyone; knows a signed-in viewer | [product-reviews.controller.ts](../../apps/api/src/shop/product-reviews.controller.ts) |
| GET | `/api/shop/requests` | Signed in | [product-requests.controller.ts](../../apps/api/src/shop/product-requests.controller.ts) |
| POST | `/api/shop/requests` | Signed in, allowed to change | [product-requests.controller.ts](../../apps/api/src/shop/product-requests.controller.ts) |
| DELETE | `/api/shop/requests/:id` | Signed in, allowed to change | [product-requests.controller.ts](../../apps/api/src/shop/product-requests.controller.ts) |
| GET | `/api/shop/saves` | Signed in | [saves.controller.ts](../../apps/api/src/shop/saves.controller.ts) |
| DELETE | `/api/shop/saves/:productId` | Signed in, allowed to change | [saves.controller.ts](../../apps/api/src/shop/saves.controller.ts) |
| PUT | `/api/shop/saves/:productId` | Signed in, allowed to change | [saves.controller.ts](../../apps/api/src/shop/saves.controller.ts) |
| POST | `/api/shop/stores/:key/conversions` | No member check | [shop.controller.ts](../../apps/api/src/shop/shop.controller.ts) |
| GET | `/api/signup-mode` | Decided in the service | [invites.ts](../../apps/api/src/auth/invites.ts) |
| DELETE | `/api/studio/draft` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| GET | `/api/studio/draft` | Signed in | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| PUT | `/api/studio/draft` | Signed in, allowed to change | [content.controller.ts](../../apps/api/src/content/content.controller.ts) |
| POST | `/api/surveys/answers` | Anyone; knows a signed-in viewer | [surveys.controller.ts](../../apps/api/src/surveys/surveys.controller.ts) |
| GET | `/api/surveys/next` | Anyone; knows a signed-in viewer | [surveys.controller.ts](../../apps/api/src/surveys/surveys.controller.ts) |
| GET | `/api/surveys/results` | No member check | [surveys.controller.ts](../../apps/api/src/surveys/surveys.controller.ts) |
| GET | `/api/surveys/settings` | Signed in | [surveys.controller.ts](../../apps/api/src/surveys/surveys.controller.ts) |
| PUT | `/api/surveys/settings` | Signed in, allowed to change | [surveys.controller.ts](../../apps/api/src/surveys/surveys.controller.ts) |
| POST | `/api/waitlist` | Decided in the service | [invites.ts](../../apps/api/src/auth/invites.ts) |
| GET | `/api/wallet` | Signed in | [wallet.controller.ts](../../apps/api/src/wallet/wallet.controller.ts) |
| GET | `/api/wallet/paystack/callback` | No member check | [wallet.controller.ts](../../apps/api/src/wallet/wallet.controller.ts) |
| POST | `/api/wallet/top-ups` | Signed in, allowed to change | [wallet.controller.ts](../../apps/api/src/wallet/wallet.controller.ts) |
| DELETE | `/api/wallet/top-ups/:id` | Signed in, allowed to change | [wallet.controller.ts](../../apps/api/src/wallet/wallet.controller.ts) |
| GET | `/api/wallet/top-ups/:id` | Signed in | [wallet.controller.ts](../../apps/api/src/wallet/wallet.controller.ts) |
| POST | `/api/wallet/top-ups/:id/simulate` | Signed in, allowed to change | [wallet.controller.ts](../../apps/api/src/wallet/wallet.controller.ts) |
