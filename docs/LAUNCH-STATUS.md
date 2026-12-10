# Launch status — 9 December 2026

## Decision

The owner clarified that frontend exclusion applied only to the preceding
infrastructure prompt. **Bounded connected frontend work may now continue using
v10, alongside the remaining identity, media, publishing and recovery acceptance.**
V10 is the latest supplied prototype; it does not establish final visual approval
or authorize substituting browser-local simulations for server-owned records.

The latest operator report records the intended member's first successful Matlao
login at **23:51 UTC on 9 December 2026**: one personal Free account, owner membership
and one active session. The owner supplied screenshots of the Verify Email message
and completed AccessLobby account action. A refused attempt was another unverified
identity. The 23:50 zero-account count was before the successful login and is now
historical. Repeat login, logout, restart/expiry, independent-user isolation and
new-person self-service signup remain unaccepted.

Protected staging ingress remains the dedicated cloudflared tunnel with exact-host
Access policy and trusted HTTPS. The approved browser reached the signed-in feed.
Direct-origin requests returned 404 after retiring the old public route. The active
client remains matlao-staging. Provisioning and existing-member verification do not
need repeating.

B2 is provisioned and server object operations passed. Real browser upload,
worker processing, library reuse, private-media isolation and reviewed publication
remain unaccepted. The earlier empty-schema restore is the only recovery evidence;
a current protected backup must now preserve the real account, followed by populated
media/publication recovery. Production is unchanged. These live facts are supplied
by the owner/operator, not repeated by this documentation update.

Running staging remains web b9b44bf and API/worker bddf1a9. The connected v10 shell
at 06d3821, gallery at 3dff8641, social presentation at a23c5ae1, and Studio human-review
sentence at 84c3393c8bcb7bd5f7a388a5af726a301977569a are implemented but not deployed.
Exact-commit CI run 48432276214 passed verify and both containers; publish skipped.
Source/CI were independently checked. Cursor's focused local browser checks remain
separate presentation evidence. The temporary Studio fixture is not the real 23:51
staging session.

**Next:** complete the first account's continuity/logout checks, deliver the
accumulated frontend through one controlled staging web release, and qualify
actual browser upload, review and publication. A later production release still
requires its separate identity environment and operational acceptance.

Follow [CURSOR-HANDOFF.md](CURSOR-HANDOFF.md) and
[STAGING-NEXT-STEPS.md](STAGING-NEXT-STEPS.md), and maintain the nonsecret
[setup record](STAGING-SETUP-RECORD-2026-12-09.md). Continue from the completed tunnel,
AccessLobby registration and B2 setup. Do not repeat DNS/certificate/key provisioning
or interpret the rejected unverified-email callback as missing infrastructure.
Follow [the targeted verification handoff](ACCESSLOBBY-EMAIL-VERIFICATION.md).
The protected operator path has qualified the existing member, as reported.
Unassisted public verification/signup remains a separate acceptance requirement.

The original goal is a controlled release by 11 December 2026, UTC. Reforecast from
actual remaining dependencies. Reference adoption, connected frontend integration,
staging user acceptance and public production release are distinct milestones.

## Source baseline

The supplied project plans, exported chats, commercial design, transcript,
release reviews, ecosystem audit and supplied frontend archives were reviewed.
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

The earlier Matlao-Next-PWA-v8.zip remains retained exactly
under references/prototypes/v8. Archive SHA256:
84c5c41e6132de2e19fd511622d06946f14f5d13d9d4dc23c55ff4485b6802be.
Independent extraction passed 109 tests, the static build, TypeScript and export
verification (43 HTML entry points, 169 linked paths and 12 narration examples).
All 283 archive files remained byte-identical after validation. See
PROTOTYPE-V8-INTEGRATION.md for its historical source audit and connected port map.

The v8 shell adaptation was committed at 890802bbf6e42adb9eb208d1a4b98c655c6846df
and later superseded in source by the v10 mark/token slice at 06d3821. Running
staging still uses b9b44bf. The owner's latest prototype
is now **Matlao-Next-PWA-v10.zip**, retained at references/prototypes/v10 with all
294 source files unchanged. Its archive SHA256 is:
10492fce981ba712e4e98f52af25b726c6590d13e54b7ac65aa001c54d3b91c5.

Independent frozen offline validation passed 118 tests, the build, TypeScript and
export verification: 43 HTML entry points, 172 linked paths and 12 narration examples.
Compared with v8, 11 files were added, 66 changed, 217 retained and none removed;
dependency declarations and lockfile are unchanged. The actual v7 mark and all five
icons are restored. See [PROTOTYPE-V10-INTEGRATION.md](PROTOTYPE-V10-INTEGRATION.md)
for current source findings and connected work order. The earlier frontend exclusion
was prompt-specific; it is not an ongoing pause. Browser/device results in the
supplied review were not independently repeated during source adoption.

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

1. Preserve reported accepted staging HTTPS, tunnel/tester restriction, private
   API routing and first member callback/session. Complete continuity/logout checks
   and separately qualify production ingress; do not recreate the staging gate.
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

