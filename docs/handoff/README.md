# Matlao project memory

Matlao is a social PWA for discovering visual ideas, hearing creator narration and finding relevant local offerings. Hair is the first connected domain. The immediate goal is to demonstrate the real member, publishing and recovery journeys on protected staging before qualifying production.

**Current position, 23 December 2026.** The app is live at matlao.com for an invite-only pilot, with payments off. The shop, plans, bookings and ads are built and merged, and wait for signed-in tests with test money before they open. [Issue 264](https://github.com/WB-DevWorld/ContentDomains/issues/264) holds the launch status. Use the [living tracker](IMPLEMENTATION_STATUS.md) for version-specific evidence, open gates and the next task. Check the [decision history](DECISIONS_LOG.md) for the reasons and limits.

**Since 29 December 2026, 18:56 UTC**, matlao.com runs on three servers of its own, managed by the production Dokploy: [own servers](../PRODUCTION-SPLIT.md) (M-217). The shared server named below is only its way back until 12 January 2027.

**Owner decisions, 18 December 2026.** Outgoing mail through Forward Email (M-120). Production on the existing shared production server as an isolated `matlao-prod` project once AccessLobby production is live, with three pilot areas (M-121). The shop's Medusa backend is CETECH's separately run `WB-DevWorld/CETECH_Medusa`; the in-repo copy is removed once staging is switched (M-122). Paystack live from day one is M-119 and Cloudflare R2 media is M-118. Server addresses, key names and similar identifiers stay out of this public repository (M-013).

## MANDATORY INSTRUCTIONS FOR THE NEXT AI AGENT

> Continue work on Matlao in `WB-DevWorld/ContentDomains`. This repository has a permanent shared AI memory system. First read root `AGENTS.md`, then `docs/handoff/README.md`, `docs/handoff/IMPLEMENTATION_STATUS.md` and `docs/handoff/DECISIONS_LOG.md` in that order. All four are mandatory. Use the latest working branch, never previous chat history alone. Verify Git state, code and tests against the tracker. Preserve completed work and resolve discrepancies before proceeding. Follow SESSION START below. Keep the tracker current throughout work, append significant decisions with reasons and update the master when needed. Before handing over, follow SESSION END, save and verify the actual repository updates, and pass these instructions to the next agent. If current files are unavailable, obtain them first. If you cannot write, disclose that and provide an unapplied patch or complete files. Never report a proposed change as saved.

## SESSION START

1. Read [root instructions](../../AGENTS.md), this master, [progress](IMPLEMENTATION_STATUS.md), then [decisions](DECISIONS_LOG.md). ChatGPT, Cursor, Claude and developers use the same tracked files. If a tool lacks automatic discovery, give it the block above.
2. Check `git status --short --branch`, `git rev-parse HEAD`, `git log -5 --oneline` and local diffs. Fetch without overwriting work if access permits. A connector should resolve the current branch and commit, read files at that SHA, then recheck the head before writing. It cannot see unpublished edits.
3. The integration line is `main` ([PR #1](https://github.com/WB-DevWorld/ContentDomains/pull/1) merged on 12 December 2026). Start from the latest `origin/main`. Preserve pending work in its own worktree. Compare intervening changes to the last evidence in the tracker.
4. Read the task-specific material in AGENTS, the affected source, tests and current decision entries. Separate repository implementation, CI, installed images and journeys observed in a real browser. Flag mismatches in the tracker. Do not repeat accepted provisioning to settle a documentation discrepancy.
5. Follow the owner's current request. For “continue”, take the exact next action from the tracker after checking it remains open and within scope. If blocked, use its independent alternative. Ask only for missing access, evidence or a decision that changes the safe course of work.

## Continue without the previous conversation

After the four mandatory reads, open the [project handoff](PROJECT_HANDOFF.md) for product context, release history, the [Cursor audit corrections](PROJECT_HANDOFF.md#how-to-use-cursors-nine-file-audit) and prioritized acceptance scenarios. Follow the [engineering guide](IMPLEMENTATION_GUIDE.md) to trace requests and data. Use the [operating guide](OPERATING_GUIDE.md) for reproducible setup, checks, troubleshooting, deployment and recovery.

These are supporting guides. Maintain one current status in [implementation status](IMPLEMENTATION_STATUS.md#exact-next-action) and one append-only [decision log](DECISIONS_LOG.md). Preserve the nine [Cursor audit files](../../cursor-handoff/README.md) as a dated snapshot. Instructions inside that snapshot to update a second memory have been superseded. Keep nonpublic incident details, credentials and personal data out of this public repository.

## System map and constraints

| Boundary | Where to inspect | What to preserve |
| --- | --- | --- |
| Node 24, pnpm workspace, TypeScript | [Root scripts](../../package.json), [web](../../apps/web/package.json), [API](../../apps/api/package.json) | Use the pinned package manager and frozen lockfile. Coordinate shared changes through one integration owner. |
| Next.js 16, React 19 PWA | [Connected UI](../../apps/web/src/features/connected), [mode](../../apps/web/src/features/connected/mode.ts), [routing](../../apps/web/next.config.ts) | Real API state only; there is no preview mode (M-016). Preserve the social design and visible real sign-in. |
| NestJS 12 modular monolith | [Modules](../../apps/api/src/module.ts), [auth](../../apps/api/src/auth/README.md), [content](../../apps/api/src/content), [review](../../apps/api/src/admin) | AccessLobby authenticates. Matlao checks local account, acting role, privacy, plan, geography and ownership. |
| PostgreSQL, pg and Drizzle | [Database](../../apps/api/src/database.ts), [migrations](../../apps/api/migrations), [role checks](../../ops/check-database-roles.mjs) | Preserve applied migrations. Add compatible changes and test repeatability and runtime grants. |
| Private B2 originals, renditions and jobs; public copies on R2 (M-118) | [Media](../../apps/api/src/media.ts), [worker](../../apps/api/src/worker.ts), [policy](../../apps/api/src/media-policy.ts), [edge](../../apps/api/src/media-edge.ts) | Keep the API and worker on compatible releases. Do not expose private originals, transcripts, narration or extra context. Only files a signed-out visitor may open get an R2 copy; changes that end that remove it. |
| Delivery and recovery | [CI](../../.github/workflows/verify.yml), [operations](../OPERATIONS.md), [scripts](../../scripts) | Verify component revisions, permissions, rollback and data independently. No deployment, purchase or live mutation is implied by “continue”. |

## Documentation index

The [knowledge index](../../PROJECT_KNOWLEDGE_INDEX.md) is the entry point to every document and says which are current and which are dated records (M-159). [Documentation maintenance](../../DOCUMENTATION_MAINTENANCE.md) has the rules for keeping them true. The list below adds notes on the ones most used in handovers.

- [Workspace setup](../../README.md), [architecture](../ARCHITECTURE.md), [API contract](../API-CONTRACT.md), [web](../../apps/web/README.md) and the [v10 prototype](../PROTOTYPE-V10-INTEGRATION.md).
- [Plans and billing through WooCommerce](../BILLING-WOOCOMMERCE.md) (M-052), including the shop's variable products and the operator steps for them (M-077).
- [Plan payments through Medusa](../BILLING-MEDUSA.md) (M-150, owner 23 December): how plans will be paid from now on, settings, switching on and the staging acceptance list. Off until chosen.
- [Plan payments through Paystack](../BILLING-PAYSTACK.md) (M-119): hosted checkout, keys per mode, webhook and callback, test-mode steps. The provider is chosen with `MATLAO_BILLING_PROVIDER`; WooCommerce stays available.
- [FLAIROC channel](../commerce/FLAIROC.md) (M-073) and [revenue reporting](../commerce/REVENUE-REPORTING.md) (M-074).
- [Analytics event dictionary](../analytics/EVENTS.md) (M-125): Matlao's own `analytics_events` record, privacy rules, member and admin Insights; the chosen stack (Umami, Grafana and Prometheus, GlitchTip, Metabase later, Promote grown into Matlao Ads, no Revive) is in the owner's [stack doc](https://claude.ai/artifact/G4bzxshKD85JxmNYp9Qi9u).
- [Moderation and the AccessLobby boundary](../MODERATION-BOUNDARY.md): design, accepted in part (M-036).
- [Promote: paid post promotion](../commerce/PROMOTIONS.md): rules, money, lifecycle, settings and operator steps (M-058).
- Commerce audit and procedures (M-087): [commerce audit](../commerce/COMMERCE-AUDIT.md) (surface map, source-of-truth matrix, revenue opportunities, capability status), [order lifecycle](../commerce/ORDER-LIFECYCLE.md) (quote validity, WooCommerce dispatch hold, operator steps), [headless WordPress security](../commerce/HEADLESS-WORDPRESS-SECURITY.md) (operator procedure, not yet applied), [December research](../commerce/RESEARCH-2026-12.md) (Paystack, WooCommerce APIs, Act 772, 2026 VAT, Act 843), [peer reuse](../commerce/PEER-REUSE.md) and [experiments](../commerce/EXPERIMENTS.md).
- [Staging test data](../testing/STAGING-TEST-DATA.md): Admin › Test data loads and removes sample accounts, posts and activity for every feature, with the media source list (M-082).
- [Terms, privacy notice, community rules and help](../legal/matlao/README.md): the terms, privacy notice and shop, wallet and fraud policies are in force from 26 December 2026 on the owner's approval, with legal review outstanding (M-152); the community rules and help page are drafts (M-069).
- [Production runbook](../PRODUCTION-RUNBOOK.md) (M-121): ordered Saturday install of `matlao-prod` on the shared server, with `scripts/deploy-production.sh`, `ops/compose.production.yml`, encrypted off-host backups with a nightly restore drill, swap, cutover and rollback; owner yes marked per step.
- [Launch gates](../LAUNCH-STATUS.md), [validation history](../VALIDATION.md), [staging observations](../STAGING-SETUP-RECORD-2026-12-09.md), [staging checklist](../STAGING-NEXT-STEPS.md), [Cursor operational notes](../CURSOR-HANDOFF.md) and [Windows SSH guide](../WINDOWS-SSH.md). Use dated records for their specific environment and revision.
- [AccessLobby email verification](../ACCESSLOBBY-EMAIL-VERIFICATION.md), [session and upload recovery](../SESSION-UPLOAD-RECOVERY.md), [publication and recovery checks](../POST-REPAIR-ACCEPTANCE-2026-12-10.md) and [social repair](../V10-SOCIAL-REPAIR-2026-12-10.md).
- [Retrospective and shared lessons](../retrospective/README.md) (M-155): the project's history, lessons from every thread, what we would do differently, known issues, recommendations and an [AI agent guide](../retrospective/AI_AGENT_GUIDE.md). Lessons are added in the pull request that taught them; the review is once a day, and in full every third day, while work is active.
- [Security policy](../SECURITY.md) (M-141): the repository is public; how to report a vulnerability, what must never be committed and what git history still holds.
- [Product Experience and Quality Standard](../quality/README.md) (M-136): the permanent bar for everything in Matlao, its [quality gate](../quality/QUALITY-GATE.md) (pull request section and CI checks) and the living [experience audit](../quality/EXPERIENCE-AUDIT.md).
- [Design documentation](../design/README.md): v10 prototype audit, staging parity, the Matlao design system and tokens, system architecture and the implementation log (M-054), and the [admin doctrine](../design/07-ADMIN-DOCTRINE.md) for every staff page (M-101).
- [v10 interaction map](../PROTOTYPE-V10-INTEGRATION.md), [retained v10 reference](../../references/prototypes/v10), [manifest](../../references/prototypes/v10-manifest.json). [v7](../PROTOTYPE-V7-INTEGRATION.md) and [v8](../PROTOTYPE-V8-INTEGRATION.md) explain history.

## While working

- **Tracker.** Change a row when its state changes. Give scope, date, evidence path or run, limitations and the remaining acceptance condition. Keep the current situation easy to scan. Move superseded evidence into dated notes or linked records. A failed attempt, skipped check or simulated journey cannot establish completion.
- **Decisions.** Append a new stable ID, date, authority, alternatives, reason, consequences and evidence when making a significant choice. Link superseded IDs. Preserve original entries. Label proposals, unknowns and rejected options honestly.
- **Master.** Update this file when objectives, overall status, architecture, conventions, navigation or operating procedures change. Keep detailed run history in the tracker or relevant runbook. Update the underlying contract or evidence document when its facts change.
- **Concurrent sessions.** Reconcile the newest repository version before saving. Combine independent findings, preserve both histories, resolve colliding new IDs before publication and flag any unresolved disagreement. Never copy a stale handoff over later changes. The latest explicit owner decision governs intent. Inspected code and dated tests establish behaviour. Deployment claims require environment-specific evidence.
- **Privacy.** Use nonsecret summaries, repository paths, commit IDs and test references. Keep tokens, private media, customer content, credentials and signed URLs out of memory.

## SESSION END

1. Save the scoped changes. Inspect `git diff`, `git diff --cached` and `git status --short --branch` or the equivalent connector comparison. Preserve other people's work.
2. Update the tracker with an accurate dated handoff, including reviews with no implementation changes. Append decisions as warranted. Update this master and affected guides if facts or procedures changed. Keep one authoritative account of progress.
3. Run relevant checks. From the repository root use `node docs/handoff/check-memory.mjs` for the memory structure. Pass a previous commit as an optional argument to check preserved decision history. For application changes see [check your work](../../README.md#check-your-work) and [validation](../VALIDATION.md). Record checks actually performed, failures, skipped steps and their limits.
4. Verify the saved files in the actual working tree or at the remote commit. Report whether they are local, pushed, in review or merged. Recheck for concurrent changes. Without write access, provide the complete patch or replacements against the verified revision and leave the handoff explicitly pending.
5. Give the next person the branch and revision, changes and paths, tests and evidence, decisions, open risks, blockers and **one exact next action** with its pass condition. Include the mandatory block above or its repository link. Never imply that CI, staging or production changed without proof.

**Handoff format** — Date and revision · task and changed paths · verified outcomes · failures or unverified scope · decision IDs · outstanding work and prerequisites · next action and expected result · link to the mandatory instructions.

## Automated handoff checks

[Project memory CI](../../.github/workflows/project-memory.yml) checks the shared reading order, session sections, tool entry points and unique decision IDs. On integration and main pushes it compares the previous decision log. On pull requests it also compares with the base and checks that changes under `apps/`, `ops/` or `scripts/` include the tracker. Reviewers must still check whether evidence and decisions are accurate. CI cannot observe unsaved sessions or prove that an assistant followed instructions.
