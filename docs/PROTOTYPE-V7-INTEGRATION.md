# V7 prototype baseline and connected integration map

**Historical reference:** v8 now supersedes v7 as the active frontend baseline.
Read [PROTOTYPE-V8-INTEGRATION.md](PROTOTYPE-V8-INTEGRATION.md) first. This document
retains the v7 provenance and inherited integration requirements; its original
test/build results describe v7 and have not been relabeled as v8 evidence.

## Decision and current state

The owner supplied Matlao-Next-PWA-v7.zip and its cumulative v4-v7 comparison on
9 December 2026. V7 became the reference at that point and has since been
superseded by the supplied cumulative v8 archive.

The production foundation was originally built from v4. The last verified code
revision before this reference adoption was
b9b44bf5c1d672ef138a686cdf19575140984f56, whose CI includes the private API routing
repair. The owner's later host report identifies b9b44bf as the running web
source, with the unchanged API/worker still at bddf1a9. AccessLobby staging
activation is also reported complete; see STAGING-NEXT-STEPS.md. None of this
establishes a v7 frontend deployment. The owner explicitly has not run the
v7 connected-frontend task.

This change retains the exact v7 source and updates the handoff. It does not
replace apps/web, upgrade its preview components or claim that v7 behaviours
have been connected to the backend. Existing identity, HTTPS, B2 and recovery
work should continue under STAGING-NEXT-STEPS.md while frontend ports proceed
in bounded changes.

Reference adoption commit: 6a742d76fc5a90dff017ea19e92d6e2a9af81775.
[CI run 48337133430](https://github.com/WB-DevWorld/ContentDomains/actions/runs/48337133430)
passed verification and both container jobs; registry publication was skipped.
Fetch the latest integration branch, preserving local changes, instead of
reimporting the ZIP or rebuilding unchanged artifacts just for this reference.

## Exact source provenance

| Item | Verified value |
| --- | --- |
| Supplied archive | Matlao-Next-PWA-v7.zip |
| Archive bytes | 4,902,671 |
| Archive SHA256 | fc054219d8da33378d2acf6dcd0f6ebd65a1d147c0292b06f7ba1c01d4995d78 |
| Package version | 0.7.0 |
| Source files | 276 |
| Test files | 28 |
| Executed automated tests | 106 passed, zero failures |
| Standalone build and TypeScript | Passed with the supplied frozen lockfile |
| Export verification | 43 HTML entry points, 154 linked local paths, 12 public recorded examples |
| Source snapshot | references/prototypes/v7/ |
| Integrity manifest | references/prototypes/v7-manifest.json |

The supplied v4 ZIP contains 232 files. Direct archive comparison found 44 added,
60 changed and zero removed files in v7. Generated files in an extracted build
directory are not archive differences. The intermediate v5/v6 release dates and
line-change counts in the supplied comparison were not independently rechecked
without their archives.

V7's Next16.4.6, React19.3.1, TypeScript5.9.3 and other dependency declarations
match the current web package. Its standalone package-manager declaration is
pnpm11.19; the connected workspace remains on its existing pnpm11.25/root lockfile.
Reference adoption requires no dependency upgrade or root lockfile replacement.

Validation used Node24 and an isolated pnpm11.19 frozen/offline installation.
An initial inspection build using a shared dependency symlink failed Next's
filesystem-root resolution; the isolated installation resolved that setup issue
without changing prototype source. Browser/device and live-provider journeys
were not exercised by these source tests and export checks.

## Why a copy-over would not complete integration

The connected repository deliberately has two rendering paths. In preview mode,
the root layout selects components/Shell, the demo actor, offline worker and local
enrichment runner. In connected mode, it selects SessionProvider and
features/connected/Shell. Feed, Studio, Library, Account, Post and Activity also
have separate connected implementations.

V7 updates the prototype paths. Copying those files into their old locations
would update preview behaviour while leaving many connected screens unchanged.
Copying its root configuration would instead remove the working server runtime.

Preserve these connected boundaries:

- apps/web/next.config.ts: standalone mode, private matlao-api rewrite, no-store
  response headers and denied simulation routes. V7 uses unconditional export.
- apps/web/scripts/build.mjs and root manifests/CI: explicit mode selection,
  API/database checks, container packaging and routing regression.
- apps/web/src/app/layout.tsx and the route wrappers: real SessionProvider in
  connected mode; prototype actor/offline behaviour restricted to preview.
- apps/web/src/features/connected/**: real DTOs, CSRF, sessions, ownership and
  error/state handling. V7's components/Shell is not the connected shell.
- Backend checks for fine places, narration/privacy, current entitlements,
  contacts, staff roles and offerings. Browser-local tests do not replace them.

Do not enable simulated payments, plans, staff roles or the prototype offline
worker on a real-user origin. Prices and commercial quotas remain subject to
the owner's existing approval and live implementation gates.

## Port map

Paths in the source column are relative to references/prototypes/v7/src/features.

| V7 behaviour | Source | Required connected work |
| --- | --- | --- |
| Camera/photo/video capture | studio/CameraCapture.tsx | Reuse capture UI's onCapture(File) boundary with the actual upload reservation/B2 completion flow. Test browser permission, cancellation and devices. |
| Location assistance | studio/UseMyLocation.tsx; nearby-place.ts | Reuse permission, confirmation and manual fallback UX; map suggestions to approved server place IDs. |
| Styling attribution | studio/styling-credit.ts; StylingCreditField.tsx | Add explicit validated post metadata and public projection. Credit is self-declared and distinct from publisher identity or provider endorsement. |
| Private folders and tags | studio/library-labels.ts; FileOrganization.tsx | Reuse normalization and controls; store/edit metadata through account-owned backend operations. |
| Where used and deletion | studio/library-management.ts | Derive usage from real post/offering/draft references and define the server deletion/retention policy before exposing deletion. |
| Narration reuse consent | studio/narration-reuse.ts | Preserve and extend existing server consent checks and per-post disclosure; never replace them with a local ledger. |
| Unified portfolios | profile/portfolio.ts; PortfolioCollections.tsx | Use real profile/collection/post IDs, visibility and stable URLs in place of fixture/device records. |
| Unified feed and related work | feed/organic.ts; discovery/related-pool.ts | Retain ranking intent and pagination behaviour over server-authorized records, with deduplication and eligibility. |
| Sign-in continuation | account/continuation.ts | Adapt intents and URLs to AccessLobby returnTo and real post/comment IDs. Recheck permission; sending remains a separate action. |
| Saved lifecycle | saved/bookmarks.ts; saved/resolve.ts | Add real account bookmarks, unavailable-item states and access-aware resolution. |
| Service-area discovery | look/service-area.ts | Use canonical server localities and owned service coverage; retain relevance, blocks and plan checks. |
| Offering indicators | listings/post-offerings.ts; local-posts/PostOfferLinks.tsx | Adapt presentation to real attachment responses. The connected feed already has an owned-offering indicator. |
| Domain discovery | domains/registry.ts; DomainBrowser.tsx; domains.css | Reuse pure registry/filtering and visual design; adapt destinations and remove the demo actor dependency. |
| Domain shortlist | domains/shortlist.ts | Provide an owned server preference, or explicitly disclose a device-only feature using the real session account. It is not a notification subscription. |
| Billing, promotions and official shop | membership/** and existing shop simulation | Preserve as reference scenarios until real payment, entitlement and settlement work is accepted. |

## Important semantic limits verified in the source

### Location is still a prototype demonstration

The automatic suggestion helper contains four offline GeoNames points: Adabraka,
Jamestown, Aburi and Yaba. It suggests a place only when distance plus positional
uncertainty fits within250metres of exactly one point and requires confirmation.
It is not a global reverse-geocoder.

The preview also accepts plausible named provisional localities with a separate
parent. That does not authorize bypassing the connected API's approved-place
requirement. Use real place requests/review for unresolved locations; never count
unknown geography as different-place eligibility for paid service attachments.

### Media controls have production consequences

The camera component records silent video, preserving the separate narration
requirement. Its caps are60seconds and64MiB, consistent with the current operating
limits; those limits are not a newly approved pricing matrix.

Prototype deletion can remove dependent local posts after confirmation. Do not
copy that policy into production as an automatic implementation of Where used.
Account ownership, references, retained enquiries, published URLs and recovery
must be handled by an explicit server policy.

Per-post public-reuse consent does not make identical audio unknowable elsewhere:
a recording released on a new public post is audible there even if an earlier
post remains private. Retain the connected UI's explicit disclosure.

### Domain discovery does not activate nineteen more publishing workflows

The registry contains these twenty proposed areas in recommendation order:

1. Hair
2. Tailoring & fashion
3. Nails
4. Makeup
5. Event styling
6. Cakes & celebration desserts
7. Photography & video
8. Interior styling
9. Furniture & joinery
10. Residential architecture
11. Interior finishes
12. Gates, metalwork & compounds
13. Gifts & floristry
14. Occasion graphic design
15. Brands, packaging & signage
16. Food & catering
17. Beads, jewellery & footwear
18. Commercial spaces
19. Experiences & venues
20. Technology & AV setups

Hair is marked preview-ready in the prototype and is its sole publishing domain.
The other nineteen are proposed discovery scopes. The connected API likewise
currently accepts only hair. The registry's ordering is a product recommendation,
not measured Ghana search volume. Domain shortlisting is actor-scoped localStorage
with memory fallback; it creates neither a waitlist nor a notification service.
A Matlao content domain does not create an independent peer platform.

## Recommended implementation order

1. Retain this exact reference and keep the identity/HTTPS/B2 launch work moving.
2. Port bounded improvements supported by current APIs: capture into real uploads,
   applicable offering/collection/consent presentation and domain catalogue UI.
3. Add complete backend/UI slices for private library labels, attribution,
   portfolios, saved records and shortlist preferences.
4. Extend feed/service discovery over real data and canonical places.
5. Activate commercial or additional-domain workflows only after their existing
   product, entitlement, money and moderation acceptance requirements are met.

If refreshing the separate preview mode, map original routes into the existing
(preview) group. In particular, saved and discover-people changes belong in their
mapped preview paths. A raw new /domains route imports the demo actor and links
Hair to /explore, which connected mode currently denies; guard or adapt it first.

Report separately: reference adopted, preview upgraded, connected behaviour
ported, staging accepted and production deployed. Each has different evidence.
