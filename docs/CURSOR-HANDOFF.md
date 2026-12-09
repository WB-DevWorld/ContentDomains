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

The connected v10 shell is implemented at 06d3821e7ef9e94c670483bba24d3207f937f6b2;
the media slice at 3dff8641a62d9d7aca40483ed0fcf151449a677d; and social presentation at
a23c5ae1adccd20d19ab053ac176f56c0e1c5179. Exact-commit CI run 48428997653 passed
verify and both containers, with publish skipped. Cursor reports focused local
connected-browser checks of each slice. None is deployed. Preserve these changes
and continue with the next unaccepted user behavior.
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
- An approved browser reached the feed. The later public OIDC callback reached
  Matlao and was refused for email_verified=false; no local account/session resulted.
  The verified-email check precedes /v1/me and application admission in the code.
  A successful receipt/admission/session remains unaccepted.
- B2 runtime scope/no-expiry and object Put/Head/Copy/Get/Delete were accepted.
  Unsigned object access returned 401. The setup record now includes full capability
  readback, including writeBuckets. Prepare the narrower runtime key as a bounded
  replacement; validate before switching/revoking the working key. Version cleanup
  and browser upload/processing/ownership acceptance remain outstanding.
- Windows readable notes were redacted. Keep future records nonsecret.
- Staging had zero accounts, posts and jobs at the latest report. Production was
  not changed. The unrelated shop.matlao.com 525 remains outside this repair.

Do not recreate the Access application, tunnel, client or B2 bucket. Runtime key
replacement addresses the observed excess capabilities, not missing provisioning.
Do not ask to activate the approved Zero Trust plan again. Use the exact record
for IDs, paths, prior values and evidence limits.

## Track A: finish real identity and user journeys

Current manual step: the mailbox owner completes the genuine Verify Email message
already sent through the authorized AccessLobby operator session. Cursor reports
that the exact existing enabled member was checked in accesslobby-first-party,
only Verify Email was selected with a 12-hour expiry, and the console confirmed
“Email sent to user.” Administrator sign-in and the targeted send are complete.
Mailbox completion and a fresh successful Matlao session remain pending.

1. **Complete the message, then start fresh.** Follow
   [ACCESSLOBBY-EMAIL-VERIFICATION.md](ACCESSLOBBY-EMAIL-VERIFICATION.md), starting at
   mailbox completion. Keep the link in the intended mailbox. Do not repeat the
   administrator handoff or send another message merely because an older note
   requests it. Reissue only for an observed delivery failure or expired action.
   Preserve the shared realm policy and verified-email check. After completion,
   begin a new Matlao login; the earlier refused callback cannot be replayed.

2. **Identity acceptance.** Complete the exact public callback, signed verified-email
   exchange, peer receipt/application admission, local personal Free account and
   authenticated /api/auth/me. Test new registration and real email verification,
   repeated-login identity stability, CSRF, logout, expiry/revocation and API restart
   with the same database/encryption key. A 303 login start is not acceptance. Keep
   AccessLobby's approved contract; no fabricated verification or shared-realm shortcut.

3. **Independent accounts.** Begin first-user session/upload checks as soon as that
   account is admitted. Use separate authorized AccessLobby identities for ownership
   and unrelated-user enquiry tests. Cloudflare tester permission is a separate
   boundary; update the gate only when an additional approved person's browser
   needs access. Ask for the exact missing test identity at that step. Distinct
   tabs sharing one local account are not independent-user isolation.

4. **Browser storage and processing.** Use the already qualified bucket/key and
   exact-origin CORS. Exercise actual image and qualifying audio upload, completion,
   original copy, worker rendition, authorized read and library reuse. Test foreign
   completion/private access, invalid media, byte mismatch and interrupted/expired
   uploads. Browser JavaScript does not set Content-Length. Readiness/configuration
   flags do not replace these checks. Inspect any blocked jobs and retry only reviewed
   work, rather than resetting all job states.

5. **Publishing and operations.** Grant the intended verified reviewer through the
   audited operator script, approve a small real fine-locality set, and complete a
   grounded human-reviewed publication. Confirm public transcript, >=300 useful
   article words, notification, second-device viewing, private-context/audio exclusion,
   a legitimate offering enquiry/reply and a report resolved in the staff queue.
   Preserve actual ownership, rights and plan restrictions.

6. **Populated recovery.** After those records exist, take an encrypted off-host DB
   backup, retrieve and restore separately. Verify relationships, roles, referenced
   media, authentication-key custody and route/configuration recovery. The old empty
   dump is not this evidence. Record retention, responsible operator and recovery time.

## Track B: integrate v10 through real connected contracts

Start from the existing connected application and the current API. Preserve session,
CSRF, permissions, durable records, media custody, private routing and server mode.
V10's static export and browser-local actor/payment stores must remain reference code.
Keep root dependencies/lockfile; v10 requires no dependency upgrade.

The shell, media and social presentation slices are implemented and included in
successful CI at a23c5ae1. Cursor's earlier temporary read-only API at 127.0.0.1:4011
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

Source and exact CI were independently checked. Cursor reports a targeted local
browser check of the new order and failure copy; that is presentation evidence,
not live upload, ownership, session or publication acceptance. Preserve separate
narration/privacy controls and selected-item sharing. Continue with the existing
connected creation/library journey, fixing an observed gap rather than rebuilding it.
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
4. **Existing creation/library journey:** retain own-account media loading, upload
   progress/stop/retry, reuse by asset ID, separate narration and per-use privacy consent,
   collection, domain, fine locality, private context and rights confirmation.
   Correct the footer in apps/web/src/features/connected/Studio.tsx: publication
   also requires human editorial review after media processing. Suggested copy:
   “Your post becomes public after our team reviews and approves it.”
   Validate the changed submission/review states against the real contracts.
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
slice and report its exact CI result before packaging. Coordinate staging cutover
with the real login/verification work; retain current images and compatible configuration,
then recheck callback/media paths after a new web release. Never reset the database
or recreate completed infrastructure to accommodate a presentation change.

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
