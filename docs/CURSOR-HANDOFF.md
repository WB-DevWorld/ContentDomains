# Cursor: continue Matlao from protected staging and the v10 reference

## MANDATORY INSTRUCTIONS FOR THE NEXT AI AGENT

Read [AGENTS.md](../AGENTS.md), [master memory](handoff/README.md),
[implementation status](handoff/IMPLEMENTATION_STATUS.md) and [decisions](handoff/DECISIONS_LOG.md)
in order before any work. Use these working files across tools, even without previous chat.
Check the current branch and latest dated deployment evidence. Maintain the tracker and
append decisions as you work. Complete [SESSION END](handoff/README.md#session-end)
and pass on the [next-agent block](handoff/README.md#mandatory-instructions-for-the-next-ai-agent)
before handoff. Report any write limitation and supply the full patch.

## How to use these operational notes

The [living tracker](handoff/IMPLEMENTATION_STATUS.md) determines the next task.
Use the newest applicable entry in the [setup record](STAGING-SETUP-RECORD-2026-12-09.md)
for image identities, migration history and the matching rollback. The first repair
at `267e79c` and the earlier deployment tables below are historical. Later reports
cover same-member draft recovery, Explore and owner portfolio checks.
Never execute old deployment, rollback or acceptance instructions without reconciling them first.

## Independent-person acceptance gate

The first reviewed Hair post is published on protected staging. Its IDs, the component image history and the encrypted recovery drill are in the setup record. Do not upload the Hair files again, approve Osu
again, or restore an older dump over the live volume. Online renewal stays off.

The remaining live acceptance needs a second verified AccessLobby identity in its
own browser session, plus an explicit Cloudflare Access allow for that person.
Do not share the first member’s login or broaden the current policy. Use that
identity for different-person recovery isolation, foreign media denial, private
review denial, ordinary public visibility, and one allowed enquiry or report.
Self-service registration and email verification remain separate. The production
server stays unqualified.

The earlier [build failure](https://github.com/WB-DevWorld/ContentDomains/actions/runs/48584802174)
at `91adc57` and subsequent `919bcee`, `93915bb` and `267e79c` checks are
historical evidence. A later acceptance record supersedes a prior open item
only for the exact journey and identity it covers.

## Current scope and authority

The owner clarified on 9 December 2026 that excluding frontend work applied only
to the preceding infrastructure prompt. **Bounded frontend integration may now
continue alongside identity, media, publishing and recovery acceptance.** V10 is
the latest supplied prototype reference. This is not a request to repeat earlier
infrastructure work, copy the prototype wholesale or declare every visual and
commercial proposal finally approved.

Repository: WB-DevWorld/ContentDomains. Branch: feat/production-foundation.
After the mandatory reading, consult PROTOTYPE-V10-INTEGRATION.md, STAGING-SETUP-RECORD-2026-12-09.md,
STAGING-NEXT-STEPS.md, LAUNCH-STATUS.md, API-CONTRACT.md and OPERATIONS.md.
Fetch the current branch without overwriting local work; coordinate one integration
owner for shared contracts, migrations and release configuration.

The retained reference is references/prototypes/v10. All 294 original files are
unchanged, with archive/per-file hashes in v10-manifest.json. Isolated validation
passed 118 tests, build, TypeScript and export checks (43 HTML entry points,
172 linked paths, 12 narration examples). These are prototype checks, not live
multi-user or visual acceptance. No intermediate v7/v8/v9 deployment is required.

## Preserve the accepted running environment

Use the owner's corrected SSH commands, supplied on 9 December 2026:

```bash
# Staging, project matlao
ssh -i <staging-key> <admin-user>@<staging-host>

# Production, a separate environment
ssh -i <production-key> <admin-user>@<production-host>
```

Both hosts use the administrator account in the private operator record, each with a different existing private key. These commands supersede
the earlier ubuntu instructions. Key paths are on the operator's device; this record
does not establish key availability or a successful connection in another environment.
See [WINDOWS-SSH.md](WINDOWS-SSH.md) for the matching Windows agent and host aliases.

| Component | Historical reference at the social release |
| --- | --- |
| Web, source 93915bba0789ccd864d8064662400b7ddfe06d6e | <local-registry>/matlao-web@sha256:fdc6216e17d17b88e04fd1db3c810abb3030d7fbbbbfe425a705ccc90530e53a |
| API/worker, same source | <local-registry>/matlao-api@sha256:fef982aeb332cb42c7581a6db2108e4a9f759f0c6b469176acbfbe905a988d41 |
| Previous web, bb777a8742c6b04f195d62a2d09a4a3dc5aa7022 | <local-registry>/matlao-web@sha256:c71da0e1621c32dae40071efe01a25d28ba9e4cd526d737555e48f7ac9641194 |
| Previous API/worker, 6e29986e2af70cf79e9477b2a13022bb09617c90 | <local-registry>/matlao-api@sha256:f3a351262f4538678e8216edd091b0e7e6ec1cba0bc825a4cad0dd4e1f21267b |

Preserve matlao_postgres_data, private matlao-api routing, current authentication
encryption key, restricted DB roles and the working tunnel/gate configuration.
Keep PostgreSQL/API without public host ports. Headless shops and AccessLobby are
neighboring applications; preserve their routes and behavior.

The earlier shell (06d3821), media (3dff8641), social presentation (a23c5ae1)
and Studio review copy (84c3393) are retained history within the later editorial
web release. [CI run 48557403885](https://github.com/WB-DevWorld/ContentDomains/actions/runs/48557403885)
passed for exact web source bb777a8, including verify and both container jobs;
publication was skipped. Its separate staging deployment is operator-reported.
Eight migrations were applied at that release. The first seven checksums are unchanged, and
online renewal remains false. Application rollback uses the previous image pair
and keeps `0008` plus any social rows. Do not restore the pre-social dump over
the live volume.
A reference import or CI run never changes a deployed image identity by itself.

## Completed infrastructure: continue from this evidence

The dated facts below are operator-reported, not live checks repeated by the
reference-adoption change:

- Trusted https://staging.matlao.com reaches the existing web service through an
  isolated cloudflared 2026.12.0 tunnel on Matlao's private network.
- The tunnel requires Cloudflare Access for the staging team and application
  (identifiers kept in the private operator record). One approved tester is admitted.
  Keep the actual email in the protected operator record, not public source.
- The staging DNS record is now the proxied tunnel CNAME. Other zone records were
  unchanged. Direct Matlao-origin requests returned Traefik 404; the old public
  Matlao route was retired. Do not recreate an A-record/certificate path.
- Initial callbacks refused unverified identities without local creation. The
  intended member subsequently completed a successful sign-in at 23:51 UTC on
  9 December 2026, according to Cursor: one personal Free account, owner membership
  and one active session. The supplied screenshots show the Verify Email message
  and completed account-update screen. Preserve the later successful result as
  distinct from the earlier refusal of another unverified identity.
- B2 runtime scope/no-expiry and object Put/Head/Copy/Get/Delete were accepted.
  Unsigned object access returned 401. The setup record now includes full capability
  readback, including writeBuckets. Prepare the narrower runtime key as a bounded
  replacement; validate before switching/revoking the working key. Browser uploads,
  processing and playback are accepted for the four recorded assets. Version cleanup
  and independent-person ownership checks remain outstanding.
- Windows readable notes were redacted. Keep future records nonsecret.
- The 23:50 zero-account observation is historical. Repeat login and local logout/
  re-entry preserved the same personal Free owner account. API restart at 00:26 UTC
  on 10 December preserved signed-in Library access with the same DB/key/image.
  The later repair recovered the narration. Four assets, the Braided Hair Ideas
  collection, approved Osu locality and one human-reviewed Hair post are now
  recorded. Encrypted off-host recovery was exercised in an isolated database.
  Production was not changed.
  The unrelated shop.matlao.com 525 remains outside this repair.

Do not recreate the Access application, tunnel, client or B2 bucket. Runtime key
replacement addresses the observed excess capabilities, not missing provisioning.
Do not ask to activate the approved Zero Trust plan again. Use the exact record
for IDs, paths, prior values and evidence limits.

## Track A: preserve publication and complete independent-person acceptance

First verified admission, repeated account reuse, ordinary local logout/re-entry,
API restart survival and the bounded staging web release are now **PASS,
operator reported**. Do not repeat the completed verification, session baseline or
web deployment merely to refresh the report. The exact member and staff identities
remain in the protected operator record.

The latest report observes about five minutes before the first session expired,
bounded by the shorter provider lifetime. Later logins replaced still-valid local
sessions; the expired first row remained historical. The ordinary Sign out action
was accepted as a protected mutation. Provider/all-app logout, independent-user
isolation and general CSRF failure coverage are separate unaccepted checks.

The first publishing and recovery journey is completed, operator-reported. The
ready image/audio, approved Osu locality, collection, published post, faithful
transcript, 381-word article and notification are recorded in the setup record.
Same-account Studio and editorial text survived controlled session expiry.
The encrypted 14:22 UTC snapshot was retrieved off-host and restored in a
network-isolated drill that checked roles, media and authentication-key recovery.
Do not repeat uploads, locality approval or publication to refresh that evidence.

1. **Independent participants.** Use the specifically approved second verified
   identity in its own browser session. Check foreign library/completion denial,
   private context and review exclusion, same-account versus different-account
   recovery, and public access to the existing published post.
2. **Enquiry and reporting.** Use a legitimate illustrated member offering for a
   stored enquiry and reply, then verify that an unrelated identity cannot read
   it. Exercise a report and its audited resolution. These outcomes are not
   established by the one-account publishing journey.
3. **Self-service signup.** Qualify new-person registration, email verification
   initiation/completion/resend and return to Matlao separately. Preserve existing
   AccessLobby policy and explicit tester access. The assisted member does not
   establish self-service registration or provider/all-app logout.
4. **Retain recovery evidence.** The earlier populated encrypted snapshot was
   /opt/matlao/backups/20261210T1422ZZ. Earlier 00:11 and 12:13 dumps are historical;
   never restore them over newer live data. Keep the DB volume, authentication key,
   object version references and working tunnel intact. Online renewal stays false.

## Track B: historical v10 slice checks and observations

These notes retain earlier scopes. Use the living tracker for work still outstanding.

Start from the existing connected application and the current API. Preserve session,
CSRF, permissions, durable records, media custody, private routing and server mode.
V10's static export and browser-local actor/payment stores must remain reference code.
Keep root dependencies/lockfile; v10 requires no dependency upgrade.

The shell, media, social presentation and Studio review-copy slices are retained
in the accepted bb777a8 editorial web image. The following local fixture checks
are historical evidence for those earlier slices, not new deployment work.
Cursor's earlier temporary read-only API at 127.0.0.1:4011
supported the completed gallery check; it returned 401 for /api/auth/me and 405
for mutations and has been stopped. Those checks covered visual ordering, neutral
Photo/Video labels, query fallback/history, keyboard controls, separate narration
and responsive targets. Do not repeat the completed exercise merely to refresh a report.

The social follow-up puts public narration, reporting and the real conversation
before the article and offering details. The social work added
For you, Following and Surprise me. Check the later staging entries for acceptance per mode. Latest is not an accepted name for For you. Known failed
media and ready assets without a usable source show “This file is unavailable.”;
pending/processing assets show “This file is being prepared.” This resolves the
earlier failed-item copy follow-up. It does not add handling for every possible
network or decoder failure after rendering a valid media URL.

Source and exact CI were independently checked. Cursor reports targeted local
browser checks of social order/failure copy and the Studio approval sentence.
The earlier Studio check used temporary read-only fixtures, now stopped. After
the real web cutover, fresh login reached Create with the corrected sentence and
Library with its upload panel/empty state. These are operator-reported staging
checks; subsequent real image/audio uploads and reviewed publication are now
accepted in the setup record. Preserve those completed journeys and qualify the
new source separately.
Browser-test changed behavior or a concrete remaining risk; fixtures stay outside
production data.

1. **Identity and navigation, retained:** preserve the restored v7 mark and v10 warm
   tokens from 06d3821. Preserve visible real Sign in,
   Profile and Create at phone/tablet/desktop widths. Use supported destinations and
   the actual acting account; no fictional portrait, fabricated handle or demo chooser.
2. **Real media and sharing, retained:** preserve the shared visualMedia ordering,
   PostFrame/PostMedia renderer, photo/angle reading and selected-item postPhotoPath
   links introduced in 3dff8641. Keep real post IDs, private authorization and separate
   narration. Never construct catalogue filenames or label every real photo an AI
   concept. Optional share notes stay out of URLs.
3. **Social feed and post presentation, retained:** preserve a23c5ae1's person,
   media, narration, report and conversation order, with article/offering detail
   secondary. Preserve real comments, public transcripts and member offering indicators.
   The 10 December correction withdraws “as closely as the existing real API
   allows” and withdraws keeping Latest posts as a substitute for For you.
   For you, Following and Surprise me are server modes with dated staging evidence.
   Ranked pages continue from a frozen anchor rather than an offset.
   A screen is not v10-complete while its layout or a reference control still differs.
4. **Creation/library and review copy, retained:** 84c3393 implements “Your post
   becomes public after our team reviews and approves it.” Preserve that sentence,
   the existing uploader/retry, owned asset reuse, separate narration, collection,
   domain, fine locality, private context, rights and per-use privacy consent.
   Preserve the completed one-account publication; independent-person acceptance
   remains open.
   Completed uploads, collections, submitted posts and acknowledged Studio drafts
   persist. Do not extend this guarantee to local files or unsaved form changes. Optional creator credit needs a real contract.
5. **Later capability slices:** preserve the observed owner profile and Explore journeys.
   Verify remaining viewer, account and commerce capabilities separately. Prototype behavior is not evidence these capabilities already exist.

The every-twelve-post shopping cadence and hiding commerce in certain feed modes
remain prototype proposals. They do not silently override country/domain gating,
FLAIROC labeling/no-price rules, shop taxonomy access or the original commercial
requirements. Preserve supported benefits; leave unimplemented features unavailable.

Verify changed behavior with meaningful contract/privacy tests and browser checks
at the affected widths, including empty/loading/error states and real account paths.
Prototype tests alone cannot establish connected UI acceptance. Commit each bounded
slice and report its exact CI result before packaging. The accumulated frontend
social release `93915bb` was previously staged and passed CI 48603883773. Further
changes should address an observed gap from acceptance, preserve the current
artifact/configuration rollback pair, and recheck
affected session/media paths. Never reset the database or recreate infrastructure.

## Record, rollback and completion

Update the shared tracker and decision history before handing over. Earlier rollback examples below apply only to their named releases.

Keep STAGING-SETUP-RECORD-2026-12-09.md current with resource/configuration identifiers,
component revisions/digests, actual outcomes, evidence and protected snapshot paths.
Keep passwords, keys, session tokens, raw recordings and signed URLs out of it.

The historical editorial web rollback was
/opt/matlao/rollback/pre-editorial-web-20261210T1352Z, with previous web digest
e2ef8203 and the unchanged API/worker digest f3a35126. The pre-repair 11:52
snapshot is historical for the earlier API/worker/web repair, not the current
web-only cutover. See the setup record for complete image identities.

For the historical social release, the procedure was to create a fresh snapshot for its matching API,
worker and web images. Migration 0008 is additive and must be applied with
ops/migrate-and-grant.mjs, which also grants runtime access. Prove the prior pinned
release against an upgraded disposable database. Application rollback keeps 0008
and new social records; do not reverse it or restore a stale database. Keep the
existing seven migration checksums, authentication key, volume and tunnel intact.
The pre-tunnel Compose override is historical and could restore a public bypass.
Never use compose down -v.

Report frontend reference retained, connected changes implemented, image deployed
and user journeys accepted as separate states. Use PASS/FAIL/BLOCKED/NOT RUN for
identity, media, publication/privacy/enquiry/reporting and recovery. The hosted
prototype and connected staging have independent release histories.

Production still needs an approved identity environment and separate application,
storage/configuration/recovery acceptance. Preserve the production server until those conditions
are satisfied. Do not silently reuse the staging issuer or call a working callback
the complete commercial launch. Continue from evidence and reforecast the original
11 December target from remaining dependencies.
