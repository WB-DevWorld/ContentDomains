# Architecture and scope, 9 December 2026

> **HISTORICAL.** The first architecture record, kept as written. Several things it says are missing were built later. The current description is [Architecture](../ARCHITECTURE.md).

Decision date: 9 December 2026. Target: controlled production release by
11 December 2026, Africa/Accra. A date is a target; acceptance evidence decides
which behaviours can open to real users.

## Use a modular monolith

One TypeScript workspace contains Next.js for the web experience and NestJS for
application authority. One PostgreSQL database holds durable ownership,
identities, posts, places, media references, enquiries, entitlements and work
records. A separate worker runs from the same API codebase and database.

This is one application with clear modules, not a distributed peer platform.
The worker is a process boundary for slow media operations. It does not require
a separate business service or a second source of truth.

AccessLobby owns identity. Matlao owns its account membership, plans, content
permissions and staff grants. Backblaze B2 owns byte storage behind Matlao asset
identifiers. WooCommerce will own official shop orders when commerce is qualified;
it must not become the authority for social content.

## Durable boundaries

- Identity uniqueness is issuer plus subject. Matching email never merges people.
- New personal accounts start Free; browser fields never grant plans or staff roles.
- Assets belong to accounts and have independent usage references. Reusing a file
  does not duplicate stored originals. Every publication use can still consume a
  processing or video-use allowance.
- Uploads first enter a temporary prefix. The server copies them to an immutable,
  server-only original before decoding and producing a sanitized rendition.
- Library access is private by default. Public use is evaluated through actual
  published posts or eligible active offerings. Private narration is not a public
  transcript. Reusing previously private audio publicly requires recorded consent.
- Post creation and its durable job are committed in one transaction. Repeating an
  identical client request returns the same operation; changing the body under the
  same key is rejected.
- Accounts, collection membership, fine locality, plans, media ownership, geography,
  blocks and quotas are checked by the API. UI affordances are explanatory only.
- Staff authorization is a separate identity grant. Being an account owner or
  paying for Ultra never grants site administration.

## Initial media and publishing limits

The upload cap is 64 MiB per file; decoded narration is at most five minutes and
a post video is at most one minute. These are implementation operating limits,
not approved commercial pricing promises. Narration minimum is 60 seconds,
except Ultra may submit from 30 seconds. Private narration requires Pro or above.

The connected publisher requires its collection, approved fine locality,
visual media, separate narration and a rights confirmation. Hair is the only
enabled content domain in this slice. The schema permits later domain work, but
the API does not pretend additional domains are already configured.

Transcription, keyword research and grounded automated article generation still
need a qualified provider integration. A human staff-review path is implemented
to let authorized reviewers verify sources and publish a grounded article.
It does not qualify as automated AI publication. An insufficient source stays in
review; never pad or invent 300 words to satisfy a counter.

## Commercial policy retained

Member listings, official Matlao shop products and FLAIROC products remain
different entities and surfaces. One owned offering may attach to an owned post.
Products cannot attach to other people's posts. Service eligibility follows
current plan, locality overlap, blocks, creator policy and relevance review.
Unreviewed third-party requests are not displayed as approved providers.

Official checkout and plan billing are disabled in this release. FLAIROC requires
its separate category/country toggle, external product link and label, with no
FLAIROC price or currency on Matlao. Initial official shopping visibility is Ghana,
independent of global publishing eligibility.

For official goods, dispatch remains held until the delivery quote is accepted
and any delivery charge is paid. Declining the quote cancels the order and starts
the refund. A refund request is not a completed refund; completion must be
reconciled with the actual gateway. None of this is simulated in connected mode.

The six named plans are Free, Basic, Plus, Pro, Max and Ultra. Historical price,
storage and featured-placement matrices remain proposals. The initial library
cap is an operating safeguard. No upgrade checkout sells unimplemented benefits.

## Evolution into peer capabilities

Keep stable Matlao account, asset, post, offering, enquiry and order identifiers.
Use adapters for identity, object storage, enrichment, notifications and commerce.
Add an event/outbox integration only with a real consumer and retry/reconciliation
semantics. The PostgreSQL job table already establishes a durable work boundary.

DonLoft can later replace object-storage operations without changing post URLs
or requiring people to recreate their media library. Peer commerce and comms can
replace qualified responsibilities without replacing the whole frontend.
Do not require every peer app to finish before Matlao can release.

## Five continuous practices

| Practice | Concrete rule |
| --- | --- |
| Development | Small changes complete an end-to-end user behaviour; incomplete modules stay unavailable |
| Integration | One root lockfile, short-lived branches, shared API contracts and frequent verified merges |
| Testing | Exercise identity, ownership, privacy, quota, idempotency, migration and recovery boundaries |
| Delivery | Every accepted revision produces immutable web/API images with source revision recorded |
| Deployment | Promote the tested digest, observe the deployed journey and retain the previous compatible release |

The repository implements CI and packaging. Server deployment automation remains
to be wired to the existing Dokploy projects after host inventory and the first
accepted staging release. Do not equate a green build or skipped deployment job
with an installed revision.

