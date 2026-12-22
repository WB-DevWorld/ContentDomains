# Matlao: first reviewed publication after the session/upload repair

This continuation incorporates the owner's **10 December 2026 operator report**.
The host observations below were supplied by Cursor through the owner; this source
review did not independently access either host. It supersedes earlier handoff
steps that still describe the narration as pending or the repair as undeployed.
Keep Cursor's local, uncommitted setup-record changes and reconcile them normally.

## 1. Accepted staging baseline

| Item | Operator-reported state |
| --- | --- |
| Source | `6e29986e2af70cf79e9477b2a13022bb09617c90` |
| Source CI | [48454054097](https://github.com/WB-DevWorld/ContentDomains/actions/runs/48454054097); verify and both containers passed; publication skipped |
| API and worker | `<local-registry>/matlao-api@sha256:f3a351262f4538678e8216edd091b0e7e6ec1cba0bc825a4cad0dd4e1f21267b` |
| Web | `<local-registry>/matlao-web@sha256:e2ef82033e4b743c790a09976023eb62ea977637c149729a09aa0bac48d01e14` |
| Readiness | Returns the repair source revision |
| Database | Existing `matlao_postgres_data`, seven migrations; original five checksums unchanged |
| Renewal | `ACCESSLOBBY_SESSION_RENEWAL_ENABLED=false` |
| Ingress | Existing protected tunnel and private `matlao-api` routing; no API, web or DB host ports; unauthorized public requests redirect to Access |
| Identity | Existing verified personal Free member; moderator grant now visible as Editorial review and publication |
| Production | The production server, unchanged and separately unqualified |

The corrected SSH arrangements supplied by the owner remain:

```text
Staging:    ssh -i <staging-key> <admin-user>@<staging-host>
Production: ssh -i <production-key> <admin-user>@<production-host>
```

Use the operator's environment and protected keys. Do not copy credentials into
source, chat, command output or the readable Windows note.

### Applied additive migrations

| Migration | SHA-256 |
| --- | --- |
| `0006_auth_renewal.sql` | `f94bee06bdaa6f4a2b2e846ece40d5cb43dacf4cf47ca7c6bd2bc9b5972998c3` |
| `0007_media_upload_requests.sql` | `090da7d3aa410e3f23c1660390cf3f008b3275b45a28773a208e8d313b1d1165` |

### Existing media: retain these rows and objects

| Media | Evidence |
| --- | --- |
| Image | `d14244fb-dc59-4311-9beb-86d62a3a8921`, `staging-check.jpg`, ready; job `85f713ea-ca30-4f86-862d-9d953e5d5721` |
| Narration | `5db103a7-38a4-42c0-8ed4-d5ebb2945276`, ready; decoded **81.908345 seconds**; job `03f18c47-d311-49cc-94a4-88105de6eb74`, first attempt |
| Library | Audio displayed 82 seconds and play changed to pause; two media rows and one processing job per asset |

The earlier unconfirmed narration and expired reservation are history. Do not
repeat recovery, allocate another quota reservation or recreate these assets just
to refresh the report. Duration/readiness establish technical qualification;
listen to the actual recording before asserting its content or publishing a transcript.

### Session and backup evidence

The Studio retained an unsent caption through expiry and recovered it for the
same account. The caption was cleared without submission. Different-identity
recovery remains untested. The shared realm uses a 300-second access token and
`revokeRefreshToken=false`; no client override or disposable replay test established
refresh-token replay protection. Keep online renewal off. In-context sign-in is
the accepted recovery path; it does not lengthen the five-minute authority period.

The populated backup is:

```text
/opt/matlao/backups/20261210T1213Z/matlao-20261210T1213Z.dump
SHA-256: 7b21923af4f978dc2a37ae4b7edae09b4786463f08129b7007b5770f6c967d1b
```

A matching off-host copy and an isolated `--no-owner --no-acl` database restore
were reported. Record that as **database-content restore passed**. Encryption,
restricted-role reconstruction, stored media recovery and key custody remain open.

## 2. A bounded editorial expiry repair

Source inspection found that the review page still used the non-retaining
`AccountRequired` wrapper. Five-minute expiry could therefore discard an unsaved
transcript, article, place evidence or report note, even though Studio was repaired.

The accompanying source change extends the existing in-tab recovery behavior to
editorial review. It must be verified separately from the already deployed repair:

- Retain unsent editorial work only in the original open tab and bind it to both
  the original person and account. Full reload/navigation/closing the tab still
  does not provide durable draft saving.
- Hide private review material while authority is uncertain; re-fetch current
  staff permission and private review state before allowing recovered actions.
- Keep source/article text when the post version changes, but require an explicit
  review of the latest version and renewed attestations before publication.
- Abort/fence superseded operations and pause playback. Recheck uncertain results
  with reads. Never automatically replay publish, remove, resolve or approve.
- Use the current CSRF value and optimistic post version. A different identity or
  revoked moderator grant must not inherit visible private sources or write access.

This is a web-only change. It does not change API/worker code, migrations, provider
configuration or dependencies. Wait for the exact new source's verification before
packaging it. For staging, snapshot the current web/configuration pair, build and
pin only the new web artifact, and preserve the accepted `f3a35126...` API/worker,
all seven migrations, volume, authentication key, tunnel and renewal=false.

Run one controlled live editorial expiry/recovery check after deployment. Preserve
the difference between local fixture evidence, CI, deployed images and live results.

## 3. First publication: use the existing product paths

No bulk geography import, paid-plan activation or automatic AI pipeline is needed
for one manually reviewed post. The current verified moderator member can conduct
a same-person smoke test: the backend does not enforce author/reviewer separation.
That result must not be presented as independent editorial or two-person acceptance.

### Settle the real content inputs

The current image is a plum **Staging check** graphic. Do not present it as a real
hairstyle, client result, or another person's creative work. Inspect the actual
narration; its transcript has not been supplied to this review.

For a genuine Hair journey, use one rights-cleared relevant visual, its actual
associated town/suburb/locality, and sufficient truthful narration/context. Ask
for the fine locality, parent city/region and country; no precise home address is
needed. Existing technical test assets should remain as acceptance evidence.

An explicitly labelled staging workflow test can verify the technical publication
path if the owner chooses it. Ground the transcript/article in the real test
material, keep it inside protected staging and do not count that as a genuine Hair
creator example. If the sources cannot support 300 useful words, request context;
do not invent hairstyles, prices, credentials, techniques, locations or outcomes.

### Complete the sequence

1. In `/studio/`, create an account-owned collection using the existing collection
   form. Choose the active Hair domain. The moderator role does not upgrade the
   member's Free plan or permit private narration.
2. Use **Can't find your place?** to request the genuine fine locality. The existing
   API accepts `name`, `parentName` and the actual two-letter `countryCode`.
3. In `/review-queue/`, approve that request with a supported fine-place kind,
   meaningful evidence (minimum 20 characters) and an actual HTTPS source where
   available. A country, region or broad city must not be relabelled as a locality.
   Return to Studio and select the approved search result.
4. Select owned visual media and separate public narration, the collection and
   approved locality. Preserve supporting context as private and confirm actual
   media rights. Submit once using the existing form.
5. Observe `processing` then `needs_review`. Confirm the post is absent from the
   public feed/projection before review. The worker does not generate an article
   or transcript in this release.
6. Open `/review-queue/?post=<actual-id>`. Listen to the source, write/check its
   faithful transcript, and prepare at least 300 useful grounded article words.
   Review names, facts and rights. Use the current server version and explicit
   attestations; do not substitute a test fixture's filler article.
7. Publish through the real review action. Check `published`, human-reviewed
   provenance, audit/review record, owner Activity notification and stable
   `/post/?id=<actual-id>` URL. Confirm the recording has its accessible transcript
   and that the article remains a separate public text.
8. Check another viewer's public projection for absence of private supporting
   context and unauthorized source material. A moderator's own view is insufficient
   evidence of what an ordinary viewer can see.

At completion, record actual collection/place/request/post IDs, current post
version, worker/review outcome, notification and safe evidence locations. Keep
private source context and recordings out of Git and logs.

## 4. Independent member and self-service acceptance

The second member must be a genuinely separate verified AccessLobby identity in
an authorized browser session. Use the existing account/registration flow. If a
new person's Cloudflare tester access is needed, obtain that specific authorized
identity; do not admit an entire email domain or share the first person's login.

Qualify the following separately:

- New-person signup, real verification initiation/completion and return to Matlao.
  The earlier administrator-assisted verification does not establish self-service signup.
- A separate personal Free account without staff privileges. Confirm the first
  member's account, media, collections and roles remain unchanged.
- Cross-owner denial for media reads/resume/completion, post mutation and private
  editorial sources, including guessed identifiers. No new job/quota/publication
  should result from a denied request.
- Different-person/account return to a retained Studio or review tab: private
  material stays locked; switching back to the original authorized identity can
  recover it. Explicit discard clears the previous unsent work.
- Public post visibility, an allowed product enquiry and reply, and report handling
  with real asynchronous participant permissions. Free can create an illustrated
  product; do not assign a paid plan just to exercise an unavailable service benefit.
  Mark any test offering clearly and do not imply a real order or payment occurred.

Record PASS/FAIL/BLOCKED/NOT RUN for each. Two tabs of one identity are not two-user
authorization evidence. No third identity is needed unless a specific test needs
a distinct unrelated participant or separate reviewer.

## 5. Finish recoverability in parallel

Content/locality and second-person inputs do not block this drill. Use an isolated
destination and the pinned database image; never restore over the live volume.

### Database, configuration and encryption

`scripts/backup.sh` supplies a custom dump and checksum, not encryption or off-host
retention. `scripts/restore-check.sh` is a limited content-restore smoke test.
Create an authenticated-encrypted recovery bundle with a separately recoverable
operator-controlled key. Include the database archive, safe image/configuration
manifest and referenced media bytes. Retrieve the actual off-host encrypted copy,
decrypt in the isolated drill, and compare integrity before restoration.

Rebuild the Matlao migrator/runtime roles using `ops/init-database.sh`. Restore
ownership/ACLs or deliberately reconstruct them with the existing migrator/grant
rules, documenting which approach was used. The no-owner/no-acl restore can be an
intermediate step; it is incomplete until ownership and grants are reconstructed.
Do not indiscriminately restore another application's cluster-global roles.

Use `ops/migrate-and-grant.mjs` and `ops/check-database-roles.mjs` appropriately for
the isolated target. Confirm all seven migration checksums, authorized runtime
reads, and denied runtime schema changes, staff-grant changes, migration/audit
tampering and role escalation. Compare relevant counts and relationships with the
snapshot manifest, including media/jobs and later publication records.

### Original and rendition recovery

Build the inventory from the restored database snapshot. For both accepted assets,
capture original and rendition keys, actual source versions where present, media
types, byte counts and hashes of the complete object bodies. An ETag is not a
substitute for a SHA-256 body digest. A new read from the live bucket proves current
availability, not recovery from a backup.

Recover actual backed-up bytes into an isolated destination and decode/display/play
them. Verify the audio metadata against the accepted **81.908345-second** result.
Migration 0007 pins `original_version_id`; the worker reads that exact version.
Copying a file to a recovery bucket creates a new version identity. Preserve:

```text
asset ID -> original key -> source version -> body SHA-256
         -> recovery key/version
```

Update only the isolated restored database's version references when remapping to
recovered objects, then verify exact-version reads. Never rewrite live source pins
or delete source objects during the drill. Capture rendition body hashes as well.

### Authentication key and external effects

Recover the protected `AUTH_ENCRYPTION_KEY` through its documented custody path.
Use `auth.crypto.ts` offline to unseal a recovered encrypted field with its correct
purpose, emitting only success/failure. Never print recovered tokens or use them
against AccessLobby. The authentication key protects authentication material; it
does not encrypt all media or all user content.

Do not require old sessions to remain signed in as proof of recovery. Before any
recovered application is enabled, revoke copied local sessions and clear pending
OIDC states, keep renewal false and require fresh AccessLobby authentication.
Keep the drill without a public route, without a worker and without live storage
write credentials until an explicitly isolated application check requires them.
Copied runnable jobs must not contact live providers or mutate live objects.

Record snapshot cutoff, hashes, encrypted retrieval, role checks, object/version
mapping, key-custody result, elapsed recovery time and cleanup. Preserve the encrypted
backup and remove only the temporary drill resources.

## 6. Rollback and recordkeeping

The operator's **pre-repair** snapshot is:

```text
/opt/matlao/rollback/pre-repair-20261210T1152Z
API/worker previous: sha256:e647224beb1df0404566a31ef53465ac6a93e3e5dd0dbb7765bea29228021032
Web previous: sha256:1a02218f803b688b47acecd1ac74bac544e1bc092b9cacbcdf6c07641d1d8e0c
```

A rollback to that compatible set keeps both additive migrations, the database
volume and authentication key, compatible protected ingress, and renewal=false.
The 00:11 snapshot was an earlier web pair; it is not the current complete repair
rollback reference. Never use `down -v` or restore an old dump as routine rollback.

Before deploying the editorial web-only change, capture a new current snapshot:
its immediate rollback is the accepted `e2ef8203...` web with the existing
`f3a35126...` API/worker and compatible configuration.

Commit the operator's nonsecret local deployment notes while preserving their
actual evidence and other local work. Record a docs-only commit as documentation,
not as the source of already running binaries. Keep source/CI, running digests,
migrations, accepted user journeys, backups and remaining blockers separate.
Production remains a later separately qualified release.

## Sources and evidence limits

- Current repository: [repair source](https://github.com/WB-DevWorld/ContentDomains/tree/6e29986e2af70cf79e9477b2a13022bb09617c90), especially `apps/api/src/admin/admin.service.ts`, `apps/api/src/worker.ts`, `apps/web/src/features/connected/ReviewQueue.tsx`, `docs/API-CONTRACT.md`, `ops/` and `scripts/`.
- [React Activity](https://react.dev/reference/react/Activity): hidden state preservation and effect cleanup; this is not durable draft storage.
- [OAuth Security BCP, section 4.14.2](https://www.rfc-editor.org/rfc/rfc9700.html#section-4.14.2): refresh-token replay protection for public clients. The observed configuration does not qualify enabling Matlao renewal.
- [PostgreSQL 17 pg_dump](https://www.postgresql.org/docs/17/app-pgdump.html) and [pg_restore](https://www.postgresql.org/docs/17/app-pgrestore.html): database archive versus global roles, ownership and ACL handling.
- [Backblaze file versions](https://www.backblaze.com/docs/cloud-storage-file-versions): names and version identifiers have different recovery meanings.

## Local verification of the editorial change

- Frozen dependency install; no dependency/lockfile changes.
- Web suite: **105 tests passed**, including seven focused review-recovery tests.
- Web TypeScript check and optimized Next.js build passed.
- Production-build Chromium fixture checks at **1280px and 390px** passed:
  same-reviewer transcript/article/report/place notes survived recovery; private
  material stayed hidden while a new source read was held; changed-version adoption
  retained text and reset attestations; another person sharing an account remained
  locked; removed moderator permission hid sources; regaining permission with the
  same CSRF still required a new successful read.
- The browser exercise sent **zero automatic mutations**. One deliberate final
  publication used the current CSRF and returned post version. Seven detail reads,
  seven queue reads and zero browser exceptions were recorded.
- The browser used isolated synthetic API/identity/content fixtures. No staging
  post was created and no live provider acceptance is claimed by those checks.

The new source's CI result must be recorded separately when it completes. This
source/documentation change does not deploy anything or qualify production.
