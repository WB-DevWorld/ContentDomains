# Cursor: execute the Matlao launch

## Objective and authority

The owner has authorized starting implementation now and targeting a live
production login release by 11 December 2026, UTC. The earlier research-only
restriction has been superseded. Continue routine code, configuration, isolated
deployment and verification work; do not ask again whether to start.

Repository: WB-DevWorld/ContentDomains. Integration branch:
feat/production-foundation. Read AGENTS.md, LAUNCH-STATUS.md, API-CONTRACT.md,
ARCHITECTURE.md and OPERATIONS.md before changing code.

This is a production foundation derived from the supplied v4 frontend. The
owner's latest 9 December report records a working private routing repair
(web b9b44bf, unchanged API/worker bddf1a9) and an active Matlao staging
AccessLobby application. Public HTTPS still blocks the actual callback/session;
private B2 media is not provisioned. Start with STAGING-NEXT-STEPS.md. Preserve
the existing deployment and database; do not repeat completed activation work.
Preserve the original Matlao visual design and other host workloads.

## Latest frontend reference: v8

The owner has supplied Matlao-Next-PWA-v8.zip as the latest cumulative prototype.
Use references/prototypes/v8 and PROTOTYPE-V8-INTEGRATION.md for new frontend
work. The exact reference does not replace apps/web or a deployed artifact.
Its static export, browser-local actor and simulated records cannot replace
connected sessions, APIs or deployment configuration. Preserve the b9b44bf
routing repair and carry each v8 behaviour, including inherited v7 work, onto
a real connected contract.

Port shared shell styles and connected markup together: copying v8 CSS alone
would hide current connected sign-in/profile controls. Use real identity and
media metadata instead of fixture portraits, handles or guessed filenames.

V7 was retained at 6a742d76fc5a90dff017ea19e92d6e2a9af81775 and remains historical.
The owner explicitly has not given Cursor the previous combined staging-plus-v7
prompt. Continue directly with v8; no intermediate v7 UI release is required.
Fetch the current branch, preserve local changes and confirm v8-manifest.json
matches the supplied archive. Do not interpret reference import or green CI as
a completed UI port. The supplied assessment is retained separately as
references/prototypes/v8-supplied-review.md; its claims and recommendations are
reconciled in the current integration map.

## Existing access

| Purpose | Target |
| --- | --- |
| Staging server | ubuntu@49.12.212.170 |
| Production server | ubuntu@49.13.152.39 |
| Staging application | https://staging.matlao.com |
| Production application | https://matlao.com |
| Staging shop, when qualified | https://staging-headless.matlao.com |
| Production shop, when qualified | https://headless.matlao.com |

AccessLobby staging activation is now reported complete. Registry application
5ce18982-9c43-4a08-ac8f-0b070cedbd87 / client matlao-staging is active following
DNS proof, independent review MATLAO-STAGING-20261209 and activation job
93d702ae-1948-44b7-b79f-17d80a4cf695 at 15:40:25 UTC. The approved public PKCE
client has no client secret. Login initiation returns 303; a real callback,
verified email and Matlao session have not passed. Preserve this client and its
exact URLs. Production still needs its own approved identity configuration and
operational acceptance; do not repurpose the staging issuer silently.

Backblaze still requires provisioning. Use WINDOWS-SSH.md to help the owner
unlock their existing key with the Windows OpenSSH Authentication Agent service.
No secrets in chat or source control.

## Next work from the current evidence

For the already running staging stack, use STAGING-NEXT-STEPS.md to continue from
the reported evidence. The original discovery sequence below remains a checklist
for facts not yet established, not an instruction to recreate accepted resources.

1. Fetch the branch and inspect the diff without overwriting local work. Read the
   existing exact-head CI evidence; run meaningful verification for new changes.
2. Preserve the accepted private alias matlao-api and existing isolated project.
   Keep per-component artifact identities: a newer web/docs commit does not
   change the unchanged API binary's reported source revision.
3. Resolve staging HTTPS and tester access using STAGING-NEXT-STEPS.md. Inspect
   the stored Cloudflare origin record and actual router before selecting the
   certificate repair. PostgreSQL and the API keep no public host ports.
4. Continue the activated staging client's real verified signup/login journey.
   Do not request, review or provision that client again. Treat future production
   registration as a distinct environment task under AccessLobby's process.
5. Provision the private staging B2 bucket and restricted runtime key. Use
   ops/b2-cors.staging.json through the S3 configuration interface. Prepare
   separate production storage when needed; it need not delay staging acceptance.
6. Port v8 in a bounded worktree while external access is being arranged. Keep
   one integration owner; do not overwrite connected authority or deploy a
   partially qualified port as a complete v8 release.
7. Record exact source revisions, image digests and live evidence without secrets.

Existing authorization covers routine Matlao staging setup. If Cloudflare or B2
access is unavailable, request that specific signed-in account or protected
credential handoff, not another generic approval to begin. Keep preparing and
verifying independent work while that access is arranged.

## Application work that remains a real gate

- Complete and verify any outstanding items in LAUNCH-STATUS.md.
- Import a reviewed set of genuine fine localities; do not approve all cities as
  valid suburbs or use unknown location as different-location eligibility.
- Assign the owner's verified identity its initial staff grant through an
  audited operator action. No account-plan or email-string admin shortcut.
- Qualify the manual review workflow with actual staff and two independent users.
  Transcription/keyword/AI generation needs a provider integration and source
  grounding before automated publication is advertised.
- Verify signup from an unregistered person, existing-person login, verified
  email, denial, revocation and local logout through the actual domain/proxy.
- Verify one person's upload cannot be completed or read by another person.
  Test public narration, private narration and deliberate reuse consent.
- Verify one publishable post from upload through staff approval to a second
  device's public URL. Confirm accurate public transcript and >=300 useful
  grounded article words. Owner context remains private.
- Verify stored enquiries from person A to an eligible offering owned by B,
  reply by B and denial for unrelated person C.
- Verify reports reach the real staff queue; unauthorized users cannot open it.

Organization accounts, following eligibility, automated enrichment, paid plans,
official commerce and paid discovery require their separate acceptance. Do not
silently call personal-login acceptance completion of the full Matlao specification.

## Deployment order

Deploy staging first from immutable image references. Run migrations as a
separate one-shot job. Verify DB persistence and a backup restored into a
disposable database before production. Reuse the same tested application images
in production; environment credentials and buckets must be distinct.

The initial deployment may use the existing Dokploy operator flow. After it
passes, wire staging rollout to accepted main revisions and production promotion
to recorded acceptance plus health monitoring. Do not create a green workflow
whose critical install/readback steps are skipped.

Keep shop, FLAIROC, billing, promotion, organization publishing and every other
unfinished feature unavailable in connected mode. Never route the preview
simulation onto matlao.com.

## Suggested 48-hour allocation

| Window from start | Deliverable |
| --- | --- |
| 0–4h | Host/DNS inventory, protected configuration, B2 provisioning, staging login |
| 4–14h | Durable library, validated media, fine-place data, publishing/review and two-user flow |
| 14–24h | Permission/privateness/error/restart checks; fix blockers; staff trial |
| 24–34h | Restore drill, immutable release, production configuration and limited cohort |
| 34–44h | Actual production signup/login/media/review/enquiry checks and operational monitoring |
| 44–48h | Resolve defects, record evidence, widen access only for accepted behaviours |

Reforecast from evidence at the first failed critical dependency. Do not trade
identity, ownership, data durability or refund integrity for a promised clock time.

## Required final report

Report source SHA, web/API image digests, migration set, live URLs, deployment
time, actual user journeys tested, backup destination and restore result, known
limits, disabled features and exact rollback action. Say explicitly which tests
were local, staging or production. Never include secrets or full user recordings.

