# Cursor: continue Matlao from protected staging and the v10 reference

## Current scope and authority

The owner clarified on 9 December 2026 that excluding frontend work applied only
to the preceding infrastructure prompt. **Bounded frontend integration may now
continue alongside identity, media, publishing and recovery acceptance.** V10 is
the latest supplied prototype reference. This is not a request to repeat earlier
infrastructure work, copy the prototype wholesale or declare every visual and
commercial proposal finally approved.

Repository: WB-DevWorld/ContentDomains. Branch: feat/production-foundation.
Read AGENTS.md, PROTOTYPE-V10-INTEGRATION.md, STAGING-SETUP-RECORD-2026-12-09.md,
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
ssh -i ~/.ssh/hetzner-FLAIROC root@49.12.212.170

# Production, a separate environment
ssh -i ~/.ssh/prod-hetzner-server root@49.13.152.39
```

Both hosts use root with a different existing private key. These commands supersede
the earlier ubuntu instructions. Key paths are on the operator's device; this record
does not establish key availability or a successful connection in another environment.
See [WINDOWS-SSH.md](WINDOWS-SSH.md) for the matching Windows agent and host aliases.

| Component | Current reported immutable reference |
| --- | --- |
| Web, source b9b44bf | 127.0.0.1:5000/matlao-web@sha256:927eadbd0e20d3ac4d02bd414ab2311f7b5953a6c8d7a6417735b5a6aba36287 |
| API/worker, source bddf1a9 | 127.0.0.1:5000/matlao-api@sha256:e647224beb1df0404566a31ef53465ac6a93e3e5dd0dbb7765bea29228021032 |

Preserve matlao_postgres_data, private matlao-api routing, current authentication
encryption key, restricted DB roles and the working tunnel/gate configuration.
Keep PostgreSQL/API without public host ports. Headless shops and AccessLobby are
neighboring applications; preserve their routes and behavior.

The connected v10 shell is implemented at 06d3821, media at 3dff8641, social
presentation at a23c5ae1, and truthful Studio review copy at
84c3393c8bcb7bd5f7a388a5af726a301977569a. Exact-commit CI run 48432276214 passed
verify and both containers, with publish skipped. Cursor reports focused local
connected-browser checks of each slice. These changes are not deployed. Preserve
them for a controlled staging web release alongside the next real user checks.
A reference import or CI run never changes a deployed image identity by itself.

## Completed infrastructure: continue from this evidence

The latest facts below are operator-reported, not live checks repeated by the
reference-adoption change:

- Trusted https://staging.matlao.com reaches the existing web service through an
  isolated cloudflared 2026.12.0 tunnel on Matlao's private network.
- Tunnel 7ae28ebe-d45f-4ae0-aada-2c169b7ee6eb requires Access for team tight-boat-a90d
  and application a7da0658-dc5e-41c4-acdb-9a4301634ab7. One approved tester is admitted.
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
  replacement; validate before switching/revoking the working key. Version cleanup
  and browser upload/processing/ownership acceptance remain outstanding.
- Windows readable notes were redacted. Keep future records nonsecret.
- The zero-account observation was at 23:50 UTC, before the successful sign-in.
  The 23:51 account/session result supersedes it. No real upload is yet reported;
  do not label older post/job counts as a new readback. Production was not changed.
  The unrelated shop.matlao.com 525 remains outside this repair.

Do not recreate the Access application, tunnel, client or B2 bucket. Runtime key
replacement addresses the observed excess capabilities, not missing provisioning.
Do not ask to activate the approved Zero Trust plan again. Use the exact record
for IDs, paths, prior values and evidence limits.

## Track A: qualify the first account and complete real publishing

The intended member's first successful admission/account/session is now
**PASS, operator reported at 23:51 UTC on 9 December 2026**. Mailbox completion
is no longer the blocker. Do not resend verification, reopen administrator
sign-in or repeat application provisioning. The exact identity and identifiers
remain in the protected operator record; a different unverified identity caused
the earlier refused attempt.

1. **Session continuity and local logout.** Record the current identity/account
   mapping and active-session evidence without exposing tokens. Re-enter through
   a fresh login and confirm the same personal Free account and owner membership.
   In the same browser, the prior cookie's session should be revoked/replaced.
   Historical session rows can remain; there is no global one-session limit.
   Test the ordinary Matlao Sign out, subsequent /api/auth/me rejection and
   signed-out private pages, then sign in again to the same account. That button
   signs out of this app; existing AccessLobby SSO may allow the next login without
   another password prompt. Provider/all-app logout is a separate check, not a
   reason to alter shared sessions during this local test. Qualify CSRF, expiry
   and API restart with the same DB/encryption key under their actual contracts.

2. **Controlled staging web release.** The first successful login removes the
   earlier verification dependency for the accumulated frontend release. After
   capturing the baseline session behavior, package an exact CI-passed source
   (84c3393 or a reviewed successor), pin the resulting image digest and replace
   only the intended staging web artifact. Check API compatibility and source
   differences before deciding whether another component needs rebuilding.
   Preserve the current image/configuration pair, tunnel/Access protections and
   authentication key. Take a protected current database backup now that a real
   account exists. Recheck /api/auth/me, login/return navigation, real Create/Library
   routes and private API routing after cutover. Record each component's real
   source and digest; a successful build is not a deployment. Do not wait for the
   whole v10 reference or later commerce to be integrated for this bounded release.

3. **Browser storage and processing.** Use the already qualified private bucket and
   exact-origin CORS with the admitted account. Exercise an approved image and
   qualifying separate narration through actual browser upload, completion, original
   copy, worker rendition, authorized read and library reuse by asset ID. Preserve
   public/private narration boundaries and per-use consent. Test invalid media,
   byte mismatch and interrupted/expired uploads at the actual endpoints; browser
   JavaScript does not set Content-Length. Inspect blocked jobs before retrying
   reviewed work rather than resetting all job states.

4. **Publishing and operations.** Grant the intended verified reviewer through
   the audited operator script, approve a small real fine-locality set, and submit
   the first grounded human-reviewed post. Confirm processing then needs_review,
   exclusion from the public feed before approval, accurate public transcript,
   >=300 useful grounded article words, publication notification and second-device
   viewing. Private source context/audio must remain excluded where required.

5. **Independent accounts and self-service signup.** Use separate authorized
   identities for foreign-media/completion failures, account isolation and a
   legitimate offering enquiry/reply and report resolved through staff workflow.
   One admitted account can start steps 1–4; request the next identity only when
   its check needs it. Cloudflare gate access and AccessLobby identities are
   separate permissions. An operator-assisted verified member does not establish
   new-person self-service signup: qualify registration, verification initiation/
   completion/resend, denial and return to Matlao separately.

6. **Populated recovery.** Retain the current account backup, then prove encrypted
   off-host DB recovery with published records and referenced media present. Restore
   separately and verify relationships, roles, media references, authentication-key
   custody and route/configuration recovery. Never overwrite these new records with
   the earlier empty dump. Record retention, responsible operator and recovery time.

## Track B: integrate v10 through real connected contracts

Start from the existing connected application and the current API. Preserve session,
CSRF, permissions, durable records, media custody, private routing and server mode.
V10's static export and browser-local actor/payment stores must remain reference code.
Keep root dependencies/lockfile; v10 requires no dependency upgrade.

The shell, media, social presentation and Studio review-copy slices are implemented
and included in successful CI at 84c3393. Cursor's earlier temporary read-only API at 127.0.0.1:4011
supported the completed gallery check; it returned 401 for /api/auth/me and 405
for mutations and has been stopped. Those checks covered visual ordering, neutral
Photo/Video labels, query fallback/history, keyboard controls, separate narration
and responsive targets. Do not repeat the completed exercise merely to refresh a report.

The social follow-up puts public narration, reporting and the real conversation
before the article and offering details. Latest posts remains truthful. Known failed
media and ready assets without a usable source show “This file is unavailable.”;
pending/processing assets show “This file is being prepared.” This resolves the
earlier failed-item copy follow-up. It does not add handling for every possible
network or decoder failure after rendering a valid media URL.

Source and exact CI were independently checked. Cursor reports targeted local
browser checks of social order/failure copy and the Studio approval sentence.
The Studio check used temporary read-only fixture services, now stopped; it did
not exercise live upload or submission. The separately reported 23:51 staging
session is real user-journey evidence, not that fixture. Preserve the completed
slices and proceed through the real creation/library journey on staging.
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
   Keep Latest posts until following/personalized modes have server contracts.
4. **Creation/library and review copy, retained:** 84c3393 implements “Your post
   becomes public after our team reviews and approves it.” Preserve that sentence,
   the existing uploader/retry, owned asset reuse, separate narration, collection,
   domain, fine locality, private context, rights and per-use privacy consent.
   Proceed to live acceptance; the local copy check need not be repeated.
   Completed uploads, created collections and submitted posts persist; unsent form
   values do not survive a full reload. Preserve that honest distinction and do not
   import a prototype autosave promise. Optional creator credit needs a real contract.
5. **Later capability slices:** add real profile metadata, collections/discovery,
   following, account contexts and commerce only with their server and operational
   acceptance. Prototype behavior is not evidence these capabilities already exist.

The every-twelve-post shopping cadence and hiding commerce in certain feed modes
remain prototype proposals. They do not silently override country/domain gating,
FLAIROC labeling/no-price rules, shop taxonomy access or the original commercial
requirements. Preserve supported benefits; leave unimplemented features unavailable.

Verify changed behavior with meaningful contract/privacy tests and browser checks
at the affected widths, including empty/loading/error states and real account paths.
Prototype tests alone cannot establish connected UI acceptance. Commit each bounded
slice and report its exact CI result before packaging. Use the controlled staging
release in Track A to deliver the accumulated completed slices. Retain current
images and compatible configuration, then recheck session/callback/media paths.
Never reset the database or recreate completed infrastructure for presentation work.

## Record, rollback and completion

Keep STAGING-SETUP-RECORD-2026-12-09.md current with resource/configuration identifiers,
component revisions/digests, actual outcomes, evidence and protected snapshot paths.
Keep passwords, keys, session tokens, raw recordings and signed URLs out of it.

The current protected tunnel configuration belongs to the immediate rollback pair.
The pre-tunnel Compose override is historical: restoring it alone can restore a
public bypass. Never use compose down -v or restore the empty dump over new records.

Report frontend reference retained, connected changes implemented, image deployed
and user journeys accepted as separate states. Use PASS/FAIL/BLOCKED/NOT RUN for
identity, media, publication/privacy/enquiry/reporting and recovery. The hosted
prototype and connected staging have independent release histories.

Production still needs an approved identity environment and separate application,
storage/configuration/recovery acceptance. Preserve 49.13.152.39 until those conditions
are satisfied. Do not silently reuse the staging issuer or call a working callback
the complete commercial launch. Continue from evidence and reforecast the original
11 December target from remaining dependencies.
