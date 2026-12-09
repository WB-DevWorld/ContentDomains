# Cursor: execute the Matlao launch

## Objective and authority

The owner has authorized starting implementation now and targeting a live
production login release by 11 December 2026, Africa/Accra. The earlier research-only
restriction has been superseded. Continue routine code, configuration, isolated
deployment and verification work; do not ask again whether to start.

Repository: WB-DevWorld/ContentDomains. Integration branch:
feat/production-foundation. Read AGENTS.md, LAUNCH-STATUS.md, API-CONTRACT.md,
ARCHITECTURE.md and OPERATIONS.md before changing code.

This is a production foundation derived from the supplied v4 frontend. The
owner's 9 December report now records an isolated staging deployment of bddf1a9,
with public HTTPS, identity and media still blocked. Start with
STAGING-NEXT-STEPS.md; do not repeat a first deployment over its existing volume.
Preserve the original Matlao visual design and other host workloads.

## Latest frontend reference: v7

The owner has now supplied Matlao-Next-PWA-v7.zip and identified it as the latest
cumulative prototype. Use references/prototypes/v7 and
PROTOTYPE-V7-INTEGRATION.md for new frontend work. The reference copy is exact;
it has not replaced apps/web or either deployed image. Its static export,
browser-local actor and storage simulations cannot replace the connected
session, API or deployment configuration. Preserve the b9b44bf routing repair
and carry each v7 behaviour onto a real connected contract.

## Existing access

| Purpose | Target |
| --- | --- |
| Staging server | ubuntu@49.12.212.170 |
| Production server | ubuntu@49.13.152.39 |
| Staging application | https://staging.matlao.com |
| Production application | https://matlao.com |
| Staging shop, when qualified | https://staging-headless.matlao.com |
| Production shop, when qualified | https://headless.matlao.com |

The subsequent host inspection supersedes the earlier client-availability
assumption: Matlao's staging client and registry row are absent. Complete the
current AccessLobby owner request, live DNS proof, independent review and private
provisioning workflow. Do not create an IAM-only client or edit legacy allowlists
as a substitute. Production needs its own approved identity configuration and
operational acceptance; do not repurpose the staging issuer silently.

Backblaze still requires provisioning. Use WINDOWS-SSH.md to help the owner
unlock their existing key with the Windows OpenSSH Authentication Agent service.
No secrets in chat or source control.

## First two hours: establish evidence

For the already running staging stack, use STAGING-NEXT-STEPS.md to continue from
the reported evidence. The original discovery sequence below remains a checklist
for facts not yet established, not an instruction to recreate accepted resources.

1. Fetch the branch, inspect its current diff and run the root verification.
2. Run scripts/host-preflight.sh over the existing SSH access on each host.
   Inspect current Dokploy applications, routes, free memory/disk and database
   backups. Preserve other workloads. Create isolated Matlao projects if no
   assigned projects exist.
3. Confirm DNS and HTTPS route ownership for the two app domains. Only the web
   service is publicly routed. PostgreSQL and the Nest API have no public ports.
4. Register and activate Matlao through the current approved AccessLobby process,
   then confirm issuer, API base, client ID, authentication method,
   verified-email requirement, admission and exact callback on each environment:
   APP_ORIGIN/api/auth/callback. Sign-out returns to APP_ORIGIN/.
5. Provision independent private B2 buckets and restricted application keys,
   configure exact-origin CORS, then store settings in each protected environment.
6. Record the exact source revision and dependency/image digests. Keep an
   evidence note containing no secrets.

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

