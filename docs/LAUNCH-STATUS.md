# Launch status — 10 December 2026

> **Historical launch assessment.** Retain the gates below. For current completion,
> staging pins and next actions, use the [living tracker](handoff/IMPLEMENTATION_STATUS.md)
> and the [latest dated setup entry](STAGING-SETUP-RECORD-2026-12-09.md).
> Subsequent draft, Explore and owner profile results supersede older scope and release
> statements only where observed. Production qualification remains separate.

The current source repair and its validation are recorded in
[V10-SOCIAL-REPAIR-2026-12-10.md](V10-SOCIAL-REPAIR-2026-12-10.md).
That local evidence does not change the operator-accepted staging state below.

## Decision

The owner clarified that frontend exclusion applied only to the preceding
infrastructure prompt. **Bounded connected frontend work may now continue using
v10, alongside the remaining identity, media, publishing and recovery acceptance.**
V10 is the latest supplied prototype; it does not establish final visual approval
or authorize substituting browser-local simulations for server-owned records.

The intended member's first sign-in at 23:51 UTC on 9 December remains accepted,
operator reported: one personal Free account with owner membership. The latest
10 December report adds successful repeated account reuse, local logout/SSO re-entry
and API restart survival at 00:26 UTC. A still-valid prior local session was replaced;
the first session had already expired after about five minutes and remained history.
Provider/all-app logout and independent-user isolation were not exercised.

The current protected staging release runs API, worker and web from source
`93915bba0789ccd864d8064662400b7ddfe06d6e`. Eight migrations are applied and
renewal is false. Digests and the previous image pair are in the setup record.
Database, account, authentication key, protected tunnel and private API route
were kept; no host ports were added. Production is unchanged.

CI run [48557403885](https://github.com/WB-DevWorld/ContentDomains/actions/runs/48557403885)
passed for the deployed web source bb777a8, including verify and both container
jobs; publication was skipped. The separate staging build/deployment is
operator-reported. Earlier 84c3393/bc8a3d7 CI results describe historical revisions.

`91adc57` failed [CI run 48584802174](https://github.com/WB-DevWorld/ContentDomains/actions/runs/48584802174)
during the web build. Repair `919bcee` passed CI 48592417802 and is contained
in the deployed source. Source `93915bba0789ccd864d8064662400b7ddfe06d6e` passed
[CI run 48603883773](https://github.com/WB-DevWorld/ContentDomains/actions/runs/48603883773):
verify, real PostgreSQL migration and grants, API smoke and both container jobs.
Publication was skipped. That run is the release qualification.

B2 object operations passed. The first reviewed Hair post is published on
protected staging. Its asset, place, review and recovery evidence is in the
setup record. The populated 12:13 UTC dump remains historical and must not be
restored over newer data. A later encrypted snapshot was retrieved off-host and
checked in a disposable database. Do not restore the earlier 00:11 dump.

**Next:** a second verified AccessLobby identity, with an explicit Cloudflare
Access allow for that person, for independent recovery, privacy, enquiry and
report checks. Self-service registration remains separate. Do not share the
first member’s login or broaden the existing Access policy.
Online renewal stays off until the shared realm revokes used refresh tokens and
a disposable session proves replay rejection.

The provider session is still about five minutes. Same-account Studio and
editorial recovery have now been observed on staging; unsent review text survived
one live expiry. Different-identity recovery has not. Do not extend shared realm
lifetimes or accept expired tokens to hide the short session.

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

Preview mode was removed from the web app on 11 December 2026 (M-016). The connected app is the only build.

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
and later superseded in source by the v10 mark/token slice at 06d3821. The
earlier 84c3393 cutover is historical; those changes remain in the current
bb777a8 editorial web image.
The owner's latest prototype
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

- Next.js connected server mode adapting the supplied visual reference;
  complete v10 screen and interaction parity remains unaccepted.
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

## Remaining gates before public login

1. Preserve accepted staging ingress, verified member entry, repeat account reuse,
   local logout/re-entry and restart continuity. Qualify the separately configured
   production identity/application/ingress; do not repeat completed staging setup.
2. Actual new-person signup, verification initiation/completion/resend, denial,
   provider revocation and independent-user isolation. Provider/all-app logout is
   distinct from the accepted ordinary local Sign out.
3. Preserve observed same-account Studio/editorial recovery during short sessions;
   qualify different-account isolation through supported re-entry.
4. Protected credentials, intended staff assignment and a real support operator.
5. Preserve the recorded encrypted off-host populated recovery and isolated
   role/object/key drill; establish the corresponding production recovery and
   next-release rollback rather than repeating the accepted staging drill.

## Additional gates before opening publishing

- Preserve the four accepted staging uploads, worker renditions and playback;
  complete foreign-owner checks and qualify separate production storage.
- Preserve approved Osu and the reviewed place-request path. Qualify catalogue
  coverage for the intended release audience without reapproving the same locality.
- Preserve the published Hair post, accurate public transcript, 381-word grounded
  article and notification; verify visibility and private-source exclusion from
  another person's session/device.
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
- Full profile editing/bio entitlement, portrait and handle fields, style
  taxonomy, waveform generation, and non-Hair publishing. The Free incoming
  follow gate, private saves and For you / Following / Surprise me exist in
  source and are not yet on the recorded staging release. Do not describe that
  source as accepted v10 parity.
- Self-service deletion of photos and videos, export, reference-aware garbage
  collection, storage release and complete storage purchase/DonLoft flow. Owners
  can delete their posts and unused narrations (M-015).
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

The reported deployed API still ends credentials after about five minutes. The
running `93915bb` release retains the in-context sign-in and same-asset upload recovery;
same-account Studio and editorial recovery and completed narration were observed.
See [SESSION-UPLOAD-RECOVERY.md](SESSION-UPLOAD-RECOVERY.md). Different-account
recovery remains unaccepted. Optional online renewal is
implemented but defaults off pending public-client rotation/replay qualification.
It keeps current token/receipt checks and the original maximum one-hour deadline;
it does not promise an hour of authority. Coordinated key rotation remains future
work. Full reload still loses unsent form/File state; server reservations survive.
The upload cap is 64 MiB, narration at most five minutes and post video at
most one minute. A 1 GiB original-file quota is an operating limit, not an
approved six-tier storage matrix. Failed/abandoned reservations remain charged
until verified cleanup; this avoids silently accumulating uncharged objects.

Media dependency waits are bounded. Worker outcomes are fenced by a current
lease. Preserve the measured staging role/object/key recovery and qualify the
equivalent production path. The application must remain useful if development pauses, with a named
operator and accepted immutable release rather than a dependency on unfinished
peer services.

