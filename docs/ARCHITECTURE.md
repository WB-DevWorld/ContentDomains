# Architecture

How Matlao is built today. Read from the code at `50148c1` on 24 December 2026. The first version of this page, from 9 December, is [kept as a record](archive/ARCHITECTURE-2026-12-09.md). Why each choice was made, and whether it was a good one: [technical decisions](retrospective/TECHNICAL_DECISIONS.md).

## In one paragraph

One application, in one repository, with one database. The web app shows pages. The API decides everything. A worker does the slow things. Other companies' systems do the parts Matlao should not own: signing in, holding stock, taking money, storing files.

```mermaid
flowchart TB
  phone([Browser or installed app])
  subgraph server["One server, one Compose project per environment"]
    web["web<br/>Next.js 16, React 19"]
    api["api<br/>NestJS 12"]
    worker["worker<br/>same code as the API"]
    db[(postgres 17)]
    migrate["migrate<br/>runs once per release"]
  end
  phone -->|pages and /api| web
  web -->|"/api passed on"| api
  api --> db
  worker --> db
  migrate --> db
  phone -->|uploads, by signed address| b2[(Backblaze B2<br/>private originals)]
  phone -->|public photos and clips| r2[(Cloudflare R2<br/>public copies)]
  api --> b2
  worker --> b2
  worker --> r2
  api --> accesslobby[AccessLobby<br/>sign-in]
  api --> medusa[CETECH Medusa<br/>shop and plan payments]
  api --> paystack[Paystack]
  worker --> medusa
  worker --> ai[OpenAI, Anthropic]
  worker --> mail[Forward Email]
```

## The parts

| Part | What it is | Where |
| --- | --- | --- |
| **web** | Next.js pages. Almost every page is a thin file that shows one component from `features/connected`. It passes `/api/` on to the API, so the browser speaks to one address only. It holds no secret and makes no decision about rights | [apps/web](../apps/web/README.md), [all pages](reference/WEB-PAGES.md) |
| **api** | One NestJS application split into modules. It may run as several processes (`API_PROCESSES`) | [module.ts](../apps/api/src/module.ts), [all addresses](reference/API-ROUTES.md) |
| **worker** | The same code started from `worker.ts`. It takes jobs from a table and runs timed work | [worker.ts](../apps/api/src/worker.ts) |
| **postgres** | One database | [Database design](DATABASE.md) |
| **migrate** | Changes the structure and gives the rights again before the new version starts | [migrate-and-grant.mjs](../ops/migrate-and-grant.mjs) |

### API modules

| Module | Does |
| --- | --- |
| `auth` | Sign-in through AccessLobby, sessions, invitations, waitlist, organisations, staff duties |
| `content` | Posts, feed, search, comments, follows, collections, offerings, enquiries, reviews, rankings, notices, download and deletion of an account |
| `media` (with `media-policy`, `media-edge`, `media-cache`) | Uploads, who may see a file, public copies |
| `admin` | Review, moderation, members, staff-managed accounts, AI settings, test data |
| `enrichment` | Voice notes to text, articles, photos made with AI, prices and budgets |
| `billing` | Plans, invoices, payments through Medusa, Paystack or WooCommerce |
| `shop`, `commerce` | Products from connected stores, bag, orders, FLAIROC links, revenue report |
| `promotions` | Promote and ads |
| `wallet` | Prepaid credit |
| `bookings` | Appointments with a booking fee |
| `intelligence`, `surveys`, `analytics` | Data plans and reports, quick questions, event counts |
| `places`, `countries` | Place catalogue and import, country settings |
| `push`, `contact` | Device notices, messages to Matlao |

`billing`, `bookings`, `shop`, `wallet`, `promotions`, `intelligence`, `commerce`, `auth` and `admin` are owner paths ([rules](DELIVERY.md#what-waits-for-the-owner)).

### What the worker does

| Kind | Work |
| --- | --- |
| Jobs from the queue | Prepare photos, video and voice notes; measure a voice note's shape; publish a post; write or rewrite an article; make a photo with AI; import places |
| About every minute | Expire unfinished uploads, erase accounts whose 30 days have passed, retry file deletions, send invitations and answers by email |
| About every five minutes | Plan renewals and reminders, late payments, promotions, ads, bookings, back-in-stock notices |
| About every hour | Remove old finished jobs, tidy event counts, survey answers and contact messages |
| Every 15 seconds | Send device notices |
| All the time | Copy newly public files to R2, and remove copies of files that stopped being public |

A job is claimed with a lease of six minutes that is renewed while it runs. If the worker dies, another takes the job. A result from a worker that lost its lease is refused. AI and media jobs run in separate lanes, so a slow article never holds up a photo (M-116).

## Three journeys

**Signing in**

```mermaid
sequenceDiagram
  participant P as Person
  participant M as Matlao API
  participant A as AccessLobby
  P->>M: Sign in
  M->>P: Go to AccessLobby (one-time code challenge)
  P->>A: Email and password
  A->>P: Back to Matlao with a one-time code
  P->>M: The code
  M->>A: Exchange it, check the signature, ask if this person may enter
  M->>P: Session cookie. Matlao never saw the password
```

**Publishing a post**

```mermaid
sequenceDiagram
  participant P as Person
  participant M as API
  participant B as Private storage
  participant W as Worker
  P->>M: I want to upload this file
  M->>P: A signed address, valid for a short time
  P->>B: The file
  P->>M: Done
  M->>W: Job: prepare the file
  W->>B: Read the original, write a clean copy
  P->>M: Publish (photos, voice note, collection, area)
  M->>M: Check owner, plan, place and limits, save post and job together
  W->>M: Post is live
  W->>M: Article written later, from what was said
```

**Buying in the shop**

```mermaid
sequenceDiagram
  participant P as Person
  participant M as Matlao
  participant S as Medusa
  participant K as Paystack
  P->>M: Bag, delivery choice
  M->>S: Prices, stock, delivery options
  P->>M: Pay
  M->>S: Make a payment page for this bag
  P->>K: Card or Mobile Money, on Paystack's own page
  M->>S: Place the order
  S->>K: Was it paid?
  S->>M: The order and its total
  M->>P: Paid, only if the total is the one agreed
```

The return page and the webhook are hints. The worker asks again by itself, so closing the browser loses nothing. An order still unpaid after 24 hours is closed, and looked at again for 14 days in case the money came late. A manual Mobile Money order is placed first and counts as paid only when staff have confirmed the full amount in Medusa (M-151).

## Rules that shape everything

1. **AccessLobby says who you are. Matlao says what you may do.** Every request checks the account, role, plan, blocks and ownership again.
2. **People are matched by issuer and subject**, never by email.
3. **Originals are private.** Only a cleaned copy is shown. A file gets a public address only while a signed-out visitor may see it (M-118).
4. **Money moves only on proof** read back from the provider, for the exact amount and currency (M-056, M-119, M-150). A plan also refuses test money in live mode. The shop relies on Medusa using the right Paystack keys.
5. **The same request twice is safe.** Posts, orders and payments carry an id made by the page.
6. **Slow partners do not hold a page.** The last good answer is shown and renewed behind it.
7. **Members on slow phones come first.** About five reads for a first screen, combined addresses for heavy pages (M-111).
8. **REST only.** No GraphQL, no message broker, no separate services. The jobs table is the queue.
9. **One owner for each fact.** Medusa and ERPNext own products, stock and orders. Matlao owns people's content, plans, credit and what is hidden on Matlao (M-130).

## Commercial policy retained

Member offerings, the official shop and FLAIROC stay separate, and products never attach to another person's post. The first wording is in [the record](archive/ARCHITECTURE-2026-12-09.md#commercial-policy-retained); today's rules are in the [overview](knowledge/PROJECT_OVERVIEW.md#what-must-always-be-true) and the [shop guide](commerce/MEDUSA.md).

## What was chosen, and versions

| Need | Choice | Note |
| --- | --- | --- |
| Language | TypeScript 5.9, on Node 24 | One language everywhere |
| Web | Next.js 16.5, React 19.3 | Built as a small standalone server. Read the guides in `node_modules/next/dist/docs/` before using a Next.js feature: it differs from older versions |
| API | NestJS 12.6 on Express 5 | SQL by hand through `pg`; Drizzle only opens the connection |
| Database | PostgreSQL 17 | pglite, the same engine in memory, for tests |
| Maps | MapLibre with OpenFreeMap tiles | Free, no key |
| Media | ffmpeg in the worker | |
| Packages | pnpm 11.25, one lockfile | |
| Delivery | Docker Compose, GitHub Actions, GitHub's image registry | [Delivery](DELIVERY.md) |

Exact versions are in [apps/api/package.json](../apps/api/package.json) and [apps/web/package.json](../apps/web/package.json).

## Environments

| | Your computer | Staging | Production |
| --- | --- | --- | --- |
| Address | localhost | staging.matlao.com | matlao.com |
| Version | Yours | Newest green `main`, by itself, every five minutes | One commit the owner approved |
| Images | None | Built on the server from source | The ones CI published |
| Money | None | Simulated or test | Off until the owner opens it |
| Backup | None | Each release and nightly, kept on that server | Every hour, encrypted, kept elsewhere, restored every night as a test |

## Known limits

- No spare server anywhere. Staging has one; matlao.com has three, each with its own work ([own servers](PRODUCTION-SPLIT.md)). If one with pages or the database stops, that Matlao stops.
- The largest files are hard to change safely, and `features/connected` is one very large folder ([TD-40](retrospective/KNOWN_ISSUES_AND_TECHNICAL_DEBT.md#code)).
- "Hair" is still written into some places that should be per subject (TD-30).
- The shop reads at most 1,000 products from each Medusa store (TD-25).
- Capacity figures come from a local copy, not the real server (TD-08).

Partners, data and what happens when one fails: [Integrations](knowledge/INTEGRATIONS.md).
