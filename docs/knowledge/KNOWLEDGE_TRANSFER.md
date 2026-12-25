# For other teams

What to take from Matlao, what to leave, and what you need before you start. Written on 24 December 2026. The reasons are in the [lessons](../retrospective/LESSONS_LEARNED.md) (L numbers); the order we would build in is in [what we would do differently](../retrospective/WHAT_WE_WOULD_DO_DIFFERENTLY.md).

## Patterns worth copying

Each of these runs in Matlao today (VERIFIED in code). "Fits" is our judgement.

| Pattern | What it solves | Where to look | Fits |
| --- | --- | --- | --- |
| Jobs in the database, claimed with a lease | Slow work without another system to run | `runNextJob`, `withJobLease` in [worker.ts](../../apps/api/src/worker.ts) | Any app with one database and modest load |
| An id made by the page for each write | Double taps and lost connections | `clientRequestId` in [the contract](../API-CONTRACT.md#posts) | Everything, above all money |
| Ask the provider, and use the webhook as a hint | Paid orders that look unpaid, and forged messages | [Paystack](../BILLING-PAYSTACK.md), [plans through Medusa](../BILLING-MEDUSA.md) | Every payment |
| Show the last good answer and renew it behind | Slow partners | `apps/api/src/shop/` (M-117 addendum) | Lists. Never for the final price |
| Private original, clean public copy with a lasting name | Hidden data in photos, slow pages, storage cost | [media-edge.ts](../../apps/api/src/media-edge.ts) (M-118) | Any app with uploads |
| Three database logins | A fault in the app that could change its own rights | [Database design](../DATABASE.md#three-logins) | Every app |
| One combined address for a heavy page | Many round trips on slow phones | [Rules](../../AGENTS.md#api-requests-m-111) | Mobile-first apps |
| Staging takes green `main` by itself; it backs up first and goes back by itself | Waiting, and forgotten releases | [deploy-staging.sh](../../scripts/deploy-staging.sh) | Small teams |
| A switch that is off, in the admin pages | Merging unfinished work safely | `platform_settings` | Everyone |
| A baseline that may only shrink | Old faults you cannot fix in one go | [check-experience.mjs](../../scripts/quality/check-experience.mjs) | Any existing app |
| Lists made from code, and links checked by CI | Documents that lie | [Maintenance rules](../../DOCUMENTATION_MAINTENANCE.md#what-the-machine-checks) | Everyone |
| Decisions with a number, a date, an authority and a reason | "Why is it like this?" | [Decision log](../handoff/DECISIONS_LOG.md) | Everyone. Use one file for each decision, not one long file (R-05) |

## Leave these behind

| Do not | Because |
| --- | --- |
| Build a second way to pay before the first has taken one real payment | We now have three, and none is proven with real money |
| Keep a status page that is also a diary | Ours grew too long to trust (L-10) |
| Call something done when it is merged | L-01 |
| Give tests an all-powerful database login | L-03 |
| Let many agents work on the same files | Approvals and reviews had to be repeated (L-07) |
| Trust a check nobody has seen fail | L-26 |
| Put server details in a public repository | It stays in the history (L-24) |

## Matlao only, or for everyone?

| For everyone | Only here |
| --- | --- |
| Proof before "done", a test identity on day one, money rules as worked examples, rights in tests, alerts, backups restored as a test, one home for each fact | Voice-note rules, plans and prices, the staff-managed accounts, place catalogue details, FLAIROC rules, how Medusa and ERPNext are joined |
| Slow-partner rules, private originals, combined page addresses | The exact limits and times: measure your own |

## Before you start something similar

- [ ] A named person who decides, and one who can stand in.
- [ ] The needs written down: who sells, who is paid, which countries, how refunds work.
- [ ] One identity provider, with test identities for automation on staging.
- [ ] A private place for keys and server details. The repository stays clean from the first commit.
- [ ] Staging and production apart, with backups that have been restored once.
- [ ] CI that runs tests as the live database user, and one browser journey.
- [ ] Rules enforced by GitHub, not only written.
- [ ] An alert that has reached a person once.
- [ ] Someone who is not on the team, watched while using it.

## Taking over Matlao itself

**First day.** Read the [index](../../PROJECT_KNOWLEDGE_INDEX.md), the [overview](PROJECT_OVERVIEW.md) and the [architecture](../ARCHITECTURE.md). Run the [quick start](../../README.md#quick-start).

**First week.** Ask the owner for access to GitHub, the two servers, Cloudflare, Backblaze, the AccessLobby client, Medusa's admin, Paystack, Forward Email, the AI providers, monitoring, and the private operations record. Follow one post and one order through the code. Make one small change and take it to staging.

**Before you are on your own.** Restore a backup. Go back one release on staging. Find an error by its reference. Read the [risks](RISKS.md) and [incidents](INCIDENT_AND_RECOVERY.md) pages with the owner.

Which people hold which accounts is not in this public repository. The owner must hand that over.
