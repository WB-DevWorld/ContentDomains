# Integrations and data flows

Every outside service, what passes between us, and what happens when it fails. Read from the code at `50148c1`, 24 December 2026. Settings are listed in [the reference](../reference/SETTINGS.md); real values are never in this repository.

| Service | Used for | Matlao sends | When it fails | Code and guide |
| --- | --- | --- | --- | --- |
| **AccessLobby** | Signing in, organisations | A sign-in request, tokens for checking | Reading goes on for at most 90 seconds after the last good check. Changes stop at once. New sign-ins stop. Signing out of Matlao works | [Guide](../../apps/api/src/auth/README.md) |
| **CETECH Medusa** | Products, stock, delivery options, orders, and plan payments (M-150) | Bag, delivery address and phone, email, the plan and its price | The last product list is shown. The bag and checkout need fresh facts and say they cannot continue. The worker looks again for unfinished payments | [Shop](../commerce/MEDUSA.md), [plans](../BILLING-MEDUSA.md) |
| **Paystack** | Card and Mobile Money on Paystack's own page; wallet top-ups, bookings; plans if chosen | Amount, reference, email | Nothing is marked paid. The worker asks again | [Guide](../BILLING-PAYSTACK.md) |
| **WooCommerce** | The first shop and plan route. Kept as a choice, and linked stores | Order details | Its products are left out of the list | [Guide](../BILLING-WOOCOMMERCE.md) |
| **FLAIROC** | Links out to its products | A counted click, no personal data | Its products are left out | [Guide](../commerce/FLAIROC.md) |
| **Backblaze B2** | Private original files and backups (separate buckets) | Files | Uploads fail and can be continued; photos not yet copied do not show. A daily limit once blanked staging | [Operations](../OPERATIONS.md#caps-and-the-photo-copy) |
| **Cloudflare R2 and cache** | Public photos and clips | Copies of public files | Files are served through the API instead, for those not yet copied | [Operations](../OPERATIONS.md#public-media-on-cloudflare-r2-m-118) |
| **OpenAI, Anthropic** | Voice to text, articles, photos for staff-managed accounts | The recording or its text | The post stays live without an article. The job waits and tries again. An admin can switch each use off and set a monthly budget | `apps/api/src/enrichment/` |
| **Forward Email** | Invitations and answers to visitors | Address and message | The message is tried again a few times, then left for staff to see. Without a setting nothing is sent | [Guide](../../apps/api/src/auth/README.md) |
| **Browser push services** | Notices on devices | A short notice, encrypted | The notice is still in the app | `apps/api/src/push/` |
| **GeoNames, CountryStateCity** | Weekly place list | Nothing about members | The old list stays. Staff approve each import | `apps/api/src/places/` |
| **OpenFreeMap** | Map drawing in the area picker | The browser asks for map tiles | The person picks the area by name | [web config](../../apps/web/next.config.ts) |
| **Umami, Prometheus, GlitchTip** | Visits, health figures, error reports | Page patterns, counts, cleaned error text | Nothing for members | [Operations](../OPERATIONS.md#metrics-error-tracking-and-site-analytics-m-125) |
| **GitHub** | Code, checks, images | | No new release. The running app is not affected | [Delivery](../DELIVERY.md) |

## Behind the shop

```mermaid
flowchart LR
  erp[ERPNext<br/>stock, companies, accounts] --> bridge[Commerce Bridge]
  pim[PIM<br/>product texts and photos] --> bridge
  bridge --> medusa[Medusa<br/>prices, orders, delivery]
  medusa --> matlao[Matlao shop]
  matlao -->|order| medusa
  medusa -->|order| bridge
  bridge -->|one draft Sales Order| erp
```

Matlao speaks only to Medusa. It never writes to ERPNext or the PIM. A product appears when the systems before us say yes, and Matlao staff can only hide it (M-130).

## Personal data: where it goes

| Data | Kept in | Leaves Matlao to |
| --- | --- | --- |
| Name, email | Our database; the master is AccessLobby | Paystack and Medusa when paying; Forward Email when we write |
| Password | Never reaches Matlao | |
| Delivery address and phone | Our database, with the order | Medusa, then ERPNext |
| Card or Mobile Money details | Never reach Matlao. A screenshot of a manual Mobile Money payment does pass through | Paystack; Medusa keeps the screenshot |
| Photos, video, voice | B2; public ones also on R2 | OpenAI, for the voice note, if articles are on |
| Private messages | Our database | Nobody |
| What people look at | Our database, without names for visitors | Nobody |

Members can download their data and delete their account in Account. Some text stays after deletion today ([TD-53](../retrospective/KNOWN_ISSUES_AND_TECHNICAL_DEBT.md#privacy-and-safety)). What members are told: [privacy notice](../legal/matlao/privacy-notice.md).

## Adding a partner

1. Write down who owns each fact, and who decides when the two disagree.
2. Give it a time limit, an answer to show meanwhile, and a switch that is off.
3. Never trust the address a person returns to. Ask the partner yourself.
4. Mark test and live apart, and refuse a mixture.
5. Test it slow, failing, late, twice, and with the wrong amount. Say which of these used a stand-in.
6. Add it to this page, the settings template and, if it receives personal data, the privacy notice.
