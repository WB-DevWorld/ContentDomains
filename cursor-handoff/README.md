# Matlao handoff — start here

Audit date: 11 December 2026.  
Repository: [WB-DevWorld/ContentDomains](https://github.com/WB-DevWorld/ContentDomains).  
Branch: `feat/production-foundation`.  
This package does not replace `AGENTS.md` or the living memory in `docs/handoff/`. Those files are the shared tracker. This folder is a separate, dated audit of architecture, routes, and the staging notes as they stood during that pass.

The detailed tables in this folder were written when local HEAD was `7cc059f` and staging was operator-reported at `267e79c` with nine migrations. Later commits on this branch, through `52b2690`, were already on GitHub before this folder was pushed. They were not re-audited here. The newest section of `docs/STAGING-SETUP-RECORD-2026-12-09.md` ("public profile and collections") reports staging source `3b7a9d77e056e5e4be8b988433585162644f1bf5`, migration `0010_account_profiles.sql`, and CI run 48784054626. Read that section and `git log` before you trust a pin, digest, or "uncommitted Explore" note below.

## What this project is

Matlao is an inclusive, social-first progressive web app for visual inspiration, conversation, and local discovery. Hair is the only content domain the API will publish. AccessLobby is the only identity authority. Matlao owns accounts, content, media references, and staff grants. Backblaze B2 stores bytes. Official checkout, paid plans, and promotions are off.

The product target written in the repository is a controlled release by 11 December 2026. That date is today, and it is a target only. Public production is not accepted. Staging has one published Hair post and one personal Free account. A second person, self-service signup, and production are still open.

## Purpose of this handoff

A later agent should be able to continue from the repository plus this folder, without this chat. Read this file, then the documents below, before editing code or touching a host.

## Evidence classes

Use these labels. Do not promote one class into another.

| Label | Meaning |
| --- | --- |
| Verified in this audit | Read from the working tree or git on 11 December 2026. Tests were not executed. Hosts were not contacted. GitHub Actions was not re-queried. |
| Operator-reported | Written by an operator session in `docs/`. This audit did not repeat the host check. |
| Historical | True of an earlier revision. Do not treat it as the current pin. |
| Unverified | Not checked. |

## Current status (short)

The first three rows are the newer record, read from git and the setup record when this folder was pushed. The audit tables further down still describe the earlier `267e79c` / `7cc059f` snapshot.

| Layer | State |
| --- | --- |
| Branch when this folder was pushed | `feat/production-foundation` at `52b2690` before this commit. Even with origin at that moment. |
| Staging, newest operator note | The staging server. API, worker, and web source `3b7a9d7`. Migration `0010_account_profiles.sql` applied. Renewal off. Same published Hair post. Rollback directory `/opt/matlao/rollback/pre-profile-20261211T130343Z`. This push did not recheck the host. |
| Production | The production server remains unqualified in that note. |
| Earlier audit snapshot | HEAD `7cc059f`. Staging then recorded as `267e79c`, nine migrations. An uncommitted Explore diff was in the working tree. Later commits on the branch include Explore and profile work. Re-check `git status` before assuming that diff is still uncommitted. |
| v10 UI | Reference for intended UI. The profile note says the profile is not v10-complete. |

Older paragraphs in `docs/LAUNCH-STATUS.md`, `docs/CURSOR-HANDOFF.md`, and `docs/STAGING-NEXT-STEPS.md` still describe `93915bb` or eight migrations as current. Trust the latest section of `docs/STAGING-SETUP-RECORD-2026-12-09.md` for what is deployed, and the source tree for what is implemented. Details are in [ISSUES_AND_KNOWN_LIMITATIONS.md](ISSUES_AND_KNOWN_LIMITATIONS.md).

## Documents in this folder

| Document | Use it for |
| --- | --- |
| [PROJECT_OVERVIEW.md](PROJECT_OVERVIEW.md) | Purpose, users, scope, stack |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Processes, directories, data flow, schema, routes |
| [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) | What exists, what is partial, where the code lives |
| [DECISIONS_LOG.md](DECISIONS_LOG.md) | Decisions that should survive a new session |
| [ISSUES_AND_KNOWN_LIMITATIONS.md](ISSUES_AND_KNOWN_LIMITATIONS.md) | Bugs, blockers, stale docs, risks |
| [DEVELOPMENT_GUIDE.md](DEVELOPMENT_GUIDE.md) | Install, run, test, deploy, conventions |
| [NEXT_STEPS.md](NEXT_STEPS.md) | Ordered work and the first task |
| [AI_HANDOFF_INSTRUCTIONS.md](AI_HANDOFF_INSTRUCTIONS.md) | How to work, what not to repeat, how to keep this folder current |

## Where the next agent should start

1. Read `AGENTS.md`, this README, [AI_HANDOFF_INSTRUCTIONS.md](AI_HANDOFF_INSTRUCTIONS.md), and the latest section of `docs/STAGING-SETUP-RECORD-2026-12-09.md`.
2. Run `git status` and `git rev-parse HEAD`. Compare them with the snapshot in [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md). If they differ, the tree moved after this audit.
3. The audit found an uncommitted Explore diff in `content.service.ts` and `Destinations.tsx`. Later commits may already have landed that work. Run `git status` and `git log` before editing those files.
4. Do not recreate the tunnel, Access application, B2 bucket, Osu place, or Hair post. Do not restore `/opt/matlao/backups/matlao-20261211T105139Z.dump` or any earlier dump onto the live database.
5. Do not enable payments, promotions, online session renewal, or preview mode on a public origin.

## How this folder stays true

When a feature lands, a decision is made, a defect is found, or a deployment pin changes, update the matching file in `cursor-handoff/` in the same change. Rules are in [AI_HANDOFF_INSTRUCTIONS.md](AI_HANDOFF_INSTRUCTIONS.md). If this folder and the setup record disagree, the setup record's latest dated section wins for the host, and the code wins for behavior.

## Existing docs that still matter

These remain the operator record. This folder summarizes them and flags where they conflict. Do not delete them.

- `docs/STAGING-SETUP-RECORD-2026-12-09.md` — current host evidence
- `docs/STAGING-NEXT-STEPS.md` — acceptance sequence; sections 7 and 8 are stale
- `docs/CURSOR-HANDOFF.md` — execution rules; the image table and a later paragraph are stale
- `docs/PROTOTYPE-V10-INTEGRATION.md` — v10 port map
- `docs/API-CONTRACT.md` — HTTP contract; studio drafts and health routes are missing from it
- `docs/ARCHITECTURE.md` — product architecture decisions from 9 December 2026
- `docs/OPERATIONS.md` — deploy, backup, rollback procedure
- `docs/LAUNCH-STATUS.md` — still describes the previous pin; do not use it as the live revision
- `apps/api/src/auth/README.md` — AccessLobby settings and the staging client name

Untracked copies of `OPERATIONS.md`, `STAGING-SETUP-RECORD-2026-12-09.md`, and `WINDOWS-SSH.md` sit in the repository root. They are not the same bytes as `docs/`. Edit `docs/`, not those root copies.
