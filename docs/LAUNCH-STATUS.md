# Launch status — 9 December 2026

## Decision

The current task is **infrastructure and operational acceptance; frontend work is
paused by the owner's latest instruction**. The repository is a connected
foundation under integration. Before this documentation update, GitHub independently
confirmed head 890802bbf6e42adb9eb208d1a4b98c655c6846df and successful
[CI 48356794656](https://github.com/WB-DevWorld/ContentDomains/actions/runs/48356794656).
Publication was skipped; the shell change was not deployed.

The latest operator report records the existing staging web b9b44bf and API/worker
bddf1a9, active AccessLobby client matlao-staging and successful login initiation 303.
B2 is now provisioned: private matlao-staging-media, eu-central-003, protected runtime
configuration loaded and CORS set. Actual key capabilities, object operations and
browser media processing remain unaccepted.

Cloudflare's stored staging record still targets 164.132.87.74 instead of the intended
49.12.212.170. The zone is Full, and Zero Trust Free has already been activated with
authorization (team tight-boat-a90d). No Access application is yet recorded. Public
HTTPS/gated callback, actual signup/session, publishing and populated recovery remain
blocked or not run. The latest supplied origin observation showed the default
Traefik certificate; preparing a CSR does not establish issuance/installation.

These host/provider facts are operator-supplied, not live checks performed by this
repository update. The initial empty-schema restore remains the only recorded
recovery evidence. Production is unchanged and lacks a qualified identity environment.

Follow [STAGING-NEXT-STEPS.md](STAGING-NEXT-STEPS.md) and maintain the nonsecret
[setup record](STAGING-SETUP-RECORD-2026-12-09.md). Reuse completed AccessLobby/B2/Zero
Trust provisioning. Start identity acceptance as soon as protected HTTPS works;
it does not need to wait for storage acceptance.

The goal is a controlled release by 11 December 2026, UTC. Qualify each real behavior
before revising that forecast or opening it to users. A landing page, working
callback and complete commercial Matlao release are distinct milestones.

## Source baseline

The supplied project plans, exported chats, commercial design, transcript,
release reviews, ecosystem audit and both frontend archives were reviewed.
Duplicate Markdown/JSON exports were treated as the same underlying discussion.
The user's latest explicit corrections take precedence over older proposals.

The implementation starts from Matlao-Next-PWA-v4.zip:
SHA256 e72fef6182d742afec09f3cade2178ea46342f43038494de775041ff99743003.
The unchanged archive passed its 61 tests, production/static build, TypeScript
and 42-entry-point export verification. That established prototype quality,
not authentication, durable storage, real billing or live publication.

Original preview behaviour remains explicitly separated from connected mode.

The owner subsequently supplied v7, retained unchanged as historical evidence at
references/prototypes/v7. Its archive SHA256 is:
fc054219d8da33378d2acf6dcd0f6ebd65a1d147c0292b06f7ba1c01d4995d78.
Reference commit 6a742d76fc5a90dff017ea19e92d6e2a9af81775 passed
[CI run 48337133430](https://github.com/WB-DevWorld/ContentDomains/actions/runs/48337133430);
publication was skipped and the reference was not deployed. Its historical
integration map remains available as PROTOTYPE-V7-INTEGRATION.md.

The latest owner-supplied archive is now Matlao-Next-PWA-v8.zip, retained exactly
under references/prototypes/v8. Archive SHA256:
84c5c41e6132de2e19fd511622d06946f14f5d13d9d4dc23c55ff4485b6802be.
Independent extraction passed 109 tests, the static build, TypeScript and export
verification (43 HTML entry points, 169 linked paths and 12 narration examples).
All 283 archive files remained byte-identical after validation. See
PROTOTYPE-V8-INTEGRATION.md for the current source audit and connected port map.

The v8 shell adaptation was subsequently committed at 890802bbf6e42adb9eb208d1a4b98c655c6846df
and its CI passed, but the running staging web remains b9b44bf. The owner has now
excluded further frontend work from the current task. Preserve the reference and
existing shell code; do not use infrastructure acceptance to restart the port or
redeploy its frontend. Current host facts are in the setup record.

The supplied seed planner is a planner; it is not 60 real production logins or
720 approved posts. No production accounts, passwords or synthetic portfolios
were silently created.

## Implemented integration candidate

- Next.js connected server mode preserving the supplied visual design.
- AccessLobby-only personal account signup/login callback, verified identity,
  encrypted provider capabilities, secure session cookie, CSRF and admission.
- Current database-backed Free default, account ownership and identity-level
  staff review role. No browser tier/admin selection in connected mode.
- PostgreSQL migrations, transactional durable jobs, independent worker.
- Separate database bootstrap, migration and runtime credentials, read-only
  staff grants/migration history and append-only runtime audit access.
- Account media library, upload reservation/completion, reuse by asset ID,
  immutable original custody, actual media decoding and safe renditions.
- Private/public projection and explicit private-audio public-reuse consent.
- Required collection/fine locality, country selector, pending place requests.
- Human editorial review with source access auditing, current entitlement/media
  rechecks, version control, grounded article attestation and owner notification.
- Public/owner post reads, three-level comments, reports and contact blocks.
- Illustrated member offerings, own-post attachment, current-plan geography
  policy and restricted third-party requests.
- Persistent participant-only enquiries and replies.
- Container definitions, CI tests/builds, immutable-image packaging on accepted
  main revisions, environment checker and backup/restore/host-check scripts.

Read the current validation record for exact tests and limits. A list of
implemented functions is not evidence of successful deployment.

## Blocking gates before public login

1. Trusted staging HTTPS and tester restriction, followed by qualified production
   routing. Staging host assignment and private API routing are reported accepted.
2. Preserve the completed staging AccessLobby registration/activation and verify
   actual session admission. Production requires its separate approved identity
   environment and application registration/readback.
3. Actual new signup, verified-email completion, existing-person login, denial,
   revocation and logout through the deployed proxy. Session durability after
   API restart and isolation between independent users.
4. Protected credentials, initial staff assignment and a real support operator.
5. Recorded deployment revision and rollback path, off-host backup and successful
   disposable restore drill.

## Additional gates before opening publishing

- Qualify the already provisioned private staging B2 bucket/key and exact-origin
  CORS through actual upload/completion/worker/rendition and ownership checks.
  Provision separate production storage when the production environment is ready.
- Reviewed fine-locality catalogue; requests can be reviewed, but an empty place
  table is not launch-ready publishing.
- One real post from a user's device through validated media and human review
  to a stable public URL readable on another device.
- Accurate public audio transcript, source-grounded article of at least 300 useful
  words, private source controls, moderation and publication notifications.
- Ownership/plan/geography/contact checks demonstrated with separate identities.
- A participant enquiry and reply demonstrated through the connected frontend.
- Production moderation, abuse/rate controls, privacy/terms/support information
  and recovery ownership confirmed for the actual release.

## Not implemented or not qualified as a production benefit

- Automatic transcription, researched SEO keywords and automatic AI-assisted
  article publication. Human review is an explicit interim operational path.
- Owner editing of published articles through a true minimal WYSIWYG editor.
- Server-rendered public post SEO routes, canonical metadata and production
  sitemap qualification. The current connected post view is deliberately noindex.
- Organization account creation/selection/publishing and complete membership UI.
- Full profile editing/bio entitlement, following/follower gate, saved collections
  discovery and all ranking/domain/category search behaviours.
- Self-service media deletion/export, reference-aware garbage collection and
  complete storage purchase/DonLoft flow.
- Provider review approval workflow for third-party attachments. Requests remain
  pending, and default quotas are zero.
- Paid plans, renewals, arrears/grace/deletion policies, upgrade/downgrade charging,
  featured circles, paid campaigns and impression/click/enquiry settlement.
- WooCommerce checkout, multicurrency, pickup/delivery quotes, payment/refund
  reconciliation, FLAIROC sync and country/category merchandising toggles.
- The complete 50–100 staff-managed seed account and content programme.
- PWA offline/private-data cache behaviour. Connected mode does not register the
  prototype offline worker.
- Automated deployment to the existing servers. CI/packaging is supplied; the
  first deployment and monitored promotion wiring remain Cursor host work.

Do not sell these benefits or expose preview simulations as substitutes.
The initial personal-user cohort must be described according to the behaviours
that actually passed acceptance.

## Current operational limits

Current signed-in sessions expire within one hour or the shorter provider
capability lifetime; seamless refresh and coordinated key rotation are future
work. The upload cap is 64 MiB, narration at most five minutes and post video at
most one minute. A 1 GiB original-file quota is an operating limit, not an
approved six-tier storage matrix. Failed/abandoned reservations remain charged
until verified cleanup; this avoids silently accumulating uncharged objects.

Media dependency waits are bounded. Worker outcomes are fenced by a current
lease. Database backups and B2 protection need both configuration and a measured
restore. The application must remain useful if development pauses, with a named
operator and accepted immutable release rather than a dependency on unfinished
peer services.

