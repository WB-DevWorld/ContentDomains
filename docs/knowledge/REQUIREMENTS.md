# What was asked for, and what exists

One line for each thing the owner asked of Matlao. The left side is **business truth**: only the owner changes it, through a decision. The right side is **technical truth**: whoever changes the code keeps it right. Why a rule exists is in the [decision log](../handoff/DECISIONS_LOG.md). If the two sides differ, write **Different** and ask; never change the request to fit the code (M-230).

**How the state is read**

| State | Means |
| --- | --- |
| Verified | The code was read and there are tests around it. It doesn't mean that a real member has used it |
| Not proven | Built; the proof that counts, such as a real payment, is missing |
| Partly | Some of it exists |
| Different | Built in another way than asked. The request stands until the owner changes it |
| Not in effect | Built, and switched off or not started |

Read on 31 December 2026 at `b9cadf8`. What changed up to `a4cf20f` was compared on 1 January 2027. The numbers belong to a longer list for the whole ecosystem that the owner's team keeps privately.

| No. | Asked for | Decision | Where | State |
| --- | --- | --- | --- | --- |
| R-101 | A post has its own voice story of at least 60 seconds (Ultra 30), a collection, a field and a fine place | M-017, M-174 | [content.policy.ts](../../apps/api/src/content/content.policy.ts) | Verified |
| R-102 | An article of at least 300 useful words from that story; no invented facts | M-018 | [enrichment](../../apps/api/src/enrichment/enrichment.ts) | Verified |
| R-121 | Creators correct the transcript of their voice note, before and after posting. Everybody reads the corrected one; the AI's own is kept and never overwrites it. An article's AI gets both as they stand when it starts, and the creator's decides. No article is replaced without the creator asking | M-233 | [transcripts.ts](../../apps/api/src/content/transcripts.ts) | Not proven: on staging since 1 January, not tried signed in with the real AI services |
| R-103 | Posts and pages are found through search engines and shared links | M-175 | [layout.tsx](../../apps/web/src/app/layout.tsx) | Not in effect: pages are ready, `MATLAO_INDEXING_ENABLED` is off until the owner opens it |
| R-104 | Visitors may look before they sign in | M-153, M-175 | [Feed.tsx](../../apps/web/src/features/connected/Feed.tsx) | Verified |
| R-105 | Six plans, with prices and limits that staff can change | M-050, M-052 | [plan-settings.ts](../../apps/api/src/billing/plan-settings.ts) | Verified |
| R-106 | A Free account gets new followers only once it follows 20 others; followers it has stay; accounts curated by Matlao can be followed from the start | M-011, M-225 | [content.engagement.ts](../../apps/api/src/content/content.engagement.ts) | Verified |
| R-107 | An author shows at most one product or service on a post, their own or one they recommend, with the provider's name. Providers from Plus may add their own service beside it; authors from Pro can refuse | M-037, M-220 | [attachments.ts](../../apps/api/src/content/attachments.ts) | Verified |
| R-108 | Comments go three levels deep at most | M-017 | [content.engagement.ts](../../apps/api/src/content/content.engagement.ts) | Verified |
| R-109 | Goods are sold by the shop's staff; a member's goods lead to an enquiry | M-006, M-017 | [shop](../../apps/api/src/shop/shop.service.ts) | Verified |
| R-110 | Staff decide in which countries the shop exists | M-218 | [shop-visibility.ts](../../apps/api/src/shop/shop-visibility.ts) | Verified |
| R-126 | Plans, promotions and ads each have a switch for every country, apart from the shop's. They sell in Ghana first | M-235 | [sales-countries.ts](../../apps/api/src/billing/sales-countries.ts) | Not proven: on staging since 2 January, not tried signed in from two countries |
| R-111 | FLAIROC's goods are labelled and open in FLAIROC's own shop | M-073 | [flairoc.ts](../../apps/api/src/commerce/flairoc.ts) | Verified |
| R-112 | Promotion is paid beforehand by the view, and its limit is said before paying | M-131, M-226 | [promotions](../../apps/api/src/promotions/promotion.service.ts) | Not proven: no real payment |
| R-113 | The customer pays first; cancelling and refunding are two things | M-006, M-147 | [shop.service.ts](../../apps/api/src/shop/shop.service.ts) | Not proven: no real refund |
| R-114 | Bookings with a seller's fee; for a new client 10%, and 7% on the part above GHS 1,000 | M-133, M-228 | [booking-fees.ts](../../apps/api/src/bookings/booking-fees.ts) | Not proven: no real payment |
| R-115 | One client for each time and seller, opening hours, reminders, moving a booking | M-167, M-169, M-170, M-179, M-200 | [bookings](../../apps/api/src/bookings/booking.service.ts) | Verified |
| R-116 | WhatsApp only after an order or a booking; the number is never on a profile | M-178 | [whatsapp.ts](../../apps/api/src/content/whatsapp.ts) | Verified |
| R-117 | Deleted means erased, with a check who is asking | M-177, M-219 | [erase-text.ts](../../apps/api/src/content/erase-text.ts), [deletion-check.ts](../../apps/api/src/auth/deletion-check.ts) | Verified |
| R-118 | Members from any country by February 2027 | M-129 | [pricing.ts](../../apps/api/src/billing/pricing.ts) | Partly: how members abroad pay is not settled |
| R-119 | Staff can change every number that a member pays or is limited by | M-050 | [plan-settings.ts](../../apps/api/src/billing/plan-settings.ts), [content.policy.ts](../../apps/api/src/content/content.policy.ts) | Partly: prices, quotas and fees are settings. Some limits are fixed in the code, among them the 60 and 30 seconds, the 20 follows, the three comment levels, the 14 days between name changes and the 20 waiting shop requests |
| R-120 | The quality standard applies to every change | M-136 | [quality gate](../quality/QUALITY-GATE.md) | Verified |
| R-124 | One shared place ID stands beside every delivery address, from after the opening | M-232 | [medusa.ts](../../apps/api/src/shop/medusa.ts) | Not in effect: not started, waits for the opening and for Medusa's repair |
| R-125 | Places that members add go into the public places list once staff approve them | M-232 | [admin.service.ts](../../apps/api/src/admin/admin.service.ts) | Not in effect: not started. Nothing is shared until the terms of service say so |
| R-127 | The social app opens in Ghana, Nigeria, Kenya and South Africa on one day, free; a country that isn't ready follows later, with the shop off and kept for later. Plans, promotions and ads sell in Ghana first, then in the others one by one | M-234 | [countries](../../apps/api/src/countries), [shop-visibility.ts](../../apps/api/src/shop/shop-visibility.ts) | Partly: countries, the shop switch, selling by country (M-235) and the places of Kenya and South Africa (M-236) are built, and not on the live site yet |
| R-128 | Members are 18 or older (the terms in force since 26 December 2026) | M-152, M-238 | [auth.service.ts](../../apps/api/src/auth/auth.service.ts) | Partly: everybody who joins says so first. It is not proven by a document, and members from before were not asked |
| R-131 | Software updates are found, judged in four levels, tested and applied on a schedule, in one way for all projects; risky ones wait for the owner | M-240 | [update-policy.json](../../.github/update-policy.json) | Partly: libraries only, and not yet proven with a real merge. Servers and the shops are not covered |
| R-132 | Members that are not individuals are encouraged to use an AccessLobby organisation, and accounts for something that is neither a person nor an AI are organisations there | M-241 | [organization-hint.ts](../../apps/web/src/features/connected/organization-hint.ts) | Partly: suggested in four places where organisations are switched on, which matlao.com is not yet. Curated and sample accounts have no AccessLobby organisation. Asked of the owner on 2 January |
| R-133 | A business that is already on Matlao keeps its page, followers and history when it becomes an organisation | M-241 | [profile-to-organization.ts](../../apps/api/src/auth/profile-to-organization.ts) | Built, in review: an owner hands their profile over and gets a new personal one. Staging first; matlao.com waits for the owner's separate yes |
| R-134 | An organisation's owner can close its page without Matlao staff, in line with how AccessLobby organisations work | M-244 | [account-data.ts](../../apps/api/src/content/account-data.ts) | Partly, in review: asked as a question on 2 January; hiding and closing are built for staging. What an organisation suspended or closed in AccessLobby does to its page waits for AccessLobby |
| R-142 | Matlao cleans up after itself: nothing of it grows for ever, and nothing that is needed is removed | M-160, M-242 | [storage](../STORAGE.md), [old-images.sh](../../ops/split/old-images.sh), [unfinished-uploads.ts](../../apps/api/src/unfinished-uploads.ts) | Partly: three more steps are built, they only list, and nothing is switched on |
| R-016 | Plans are chosen in Matlao and paid through Medusa | M-150 | [medusa-plans.ts](../../apps/api/src/billing/medusa-plans.ts) | Not proven: no completed plan order |
| R-020 | Members can ask for goods the shop doesn't have, and buyers hear of it | M-182, M-184 | [product-requests.ts](../../apps/api/src/shop/product-requests.ts), [purchasing.ts](../../apps/api/src/shop/purchasing.ts) | Not proven: buyers hear of it only where both purchasing settings are filled |
| R-038 | Guests can buy, and make an account at the end | - | [shop.controller.ts](../../apps/api/src/shop/shop.controller.ts) | Different: Matlao's shop asks for sign-in first. Asked of the owner on 31 December |
| R-129 | Members in Kenya and South Africa find their neighbourhoods by everyday names, write phone numbers as at home, can be reached by a promotion for their country or area, and get no notices at night by their own clock | M-236 | [places](../../apps/api/data/places/curated.json), [phone-numbers.ts](../../apps/api/src/content/phone-numbers.ts), [push-policy.ts](../../apps/api/src/push/push-policy.ts) | Not proven: tested, not tried by anybody there. A local person still has to check the names |
| R-130 | The list of places checks for updates on a schedule and applies harmless ones by itself. What could take a place away from a post, service or profile, or looks unusual, waits for staff | M-239, changing M-092 | [places-safety.ts](../../apps/api/src/places/places-safety.ts) | Built, not yet released |
| R-143 | Members can keep several delivery addresses and pick one, and checkout keeps them from picking the wrong one by mistake (asked for CETECH's shops on 2 January 2027, and why Matlao has none) | M-243 | [places.ts](../../apps/api/src/shop/places.ts), [ShopPlaces.tsx](../../apps/web/src/features/connected/ShopPlaces.tsx) | Prepared by the Delivery Engine team, in review for the build after M-241 |

## Decisions that change no request

Every decision from M-230 on stands either in the table above or here; the [documents check](../../scripts/docs/check-docs.mjs) refuses a pull request that forgets it. Name the decision and say in a few words why nothing above changes.

- M-237: shown clips are smaller. How a clip is stored was never a line above.
- M-231: repairs after the second staff test. They bring the product closer to lines above and change none.
- M-230: how the three truths are kept. It asks nothing of the product.
