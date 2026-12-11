# Instructions for the next AI agent

You have the repository and this folder. You do not have the chat that wrote it. The audit date is 11 December 2026. Treat later commits and a newer setup-record section as newer facts.

## Before you change anything

1. Read `AGENTS.md`, `cursor-handoff/README.md`, this file, and the latest dated section of `docs/STAGING-SETUP-RECORD-2026-12-09.md`.
2. Read `docs/PROTOTYPE-V10-INTEGRATION.md` before visual work. v10 is the reference. v7 and v8 are history.
3. Read `docs/API-CONTRACT.md` before an API change, then read the controller. The contract is missing some routes. The code wins.
4. Run `git status -sb` and `git rev-parse HEAD`. The audit snapshot is in [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md). If HEAD is not `7cc059f` or the four-file Explore diff is different, update your plan. Do not assume the diff is still uncommitted.
5. Read `apps/web/node_modules/next/dist/docs/` when you touch Next.js behavior. The installed Next is 16.4.6. `apps/web/AGENTS.md` is a generated warning, not the product spec.

## Files to read first for a task

| Task | Read first |
| --- | --- |
| Any task | `AGENTS.md`, this folder's README, setup record latest section |
| UI | `docs/PROTOTYPE-V10-INTEGRATION.md`, `apps/web/src/features/connected/mode.ts`, `Shell.tsx`, the page under `apps/web/src/app/` |
| API | The controller, then the service, then `docs/API-CONTRACT.md` |
| Auth | `apps/api/src/auth/README.md`, `auth.config.ts`, `auth.service.ts` |
| Media | `apps/api/src/media.ts`, `apps/api/src/media-policy.ts`, `apps/api/src/worker.ts`, `apps/web/src/features/connected/upload.ts` |
| Deploy or data | `docs/OPERATIONS.md`, `cursor-handoff/DECISIONS_LOG.md`, setup record. Do not deploy because a code task feels done. |
| Staging SSH | `docs/WINDOWS-SSH.md`. Keys are on the operator's machine. Do not claim a login you did not make. |

## Conventions

- Connected mode is the product. Preview fixtures are not users.
- Plans, staff, and privacy are decided on the server.
- Mutations go through `assertMutation` and the web `api()` helper.
- New schema is a new SQL file. Applied files stay byte-stable.
- One integration owner for the lockfile, migrations, and the shared contract.
- Hair only, until a product decision says otherwise.
- Commerce capabilities stay false.
- Renewal stays false.
- Report PASS / FAIL / BLOCKED / NOT RUN. Say what you did not run.
- Commit only when the user asks. Do not push unless they ask.
- Do not put secrets, signed URLs, or the tester's email in git or in this folder.

## Extra caution

- The image table in `docs/CURSOR-HANDOFF.md` and `docs/LAUNCH-STATUS.md` were stale on 11 December 2026. Confirm the setup record before you quote a digest.
- Uncommitted Explore work may be in the tree. Do not revert it to clean the status, and do not start a competing search rewrite.
- Do not run `migrate.ts` from a Windows CRLF checkout against the staging database. See [ISSUES_AND_KNOWN_LIMITATIONS.md](ISSUES_AND_KNOWN_LIMITATIONS.md).
- Do not `docker compose down -v`.
- Do not restore an old dump over `matlao_postgres_data`.
- Do not recreate the tunnel, Access app, B2 bucket, Osu place, or Hair post.
- Do not enable `ACCESSLOBBY_SESSION_RENEWAL_ENABLED`.
- Do not import `apps/web/src/features/account/actor.ts` into connected data loading.
- Do not serve preview mode on a public origin.
- Do not add a route that sets `accounts.plan` or inserts `staff_roles` as a side effect of a UI task.
- Do not treat `?postId=` on a media URL as an authorization check.
- Do not log environment values. CI's redaction step exists because logs leak. Follow that habit.
- `tmp-inspect-ingress.sh` is untracked and was not reviewed. Do not run it blindly.
- Root copies of operations docs are untracked duplicates. Edit `docs/`.

## Already done — do not redo it to "be sure"

Source and operator-reported staging, as of the latest setup section:

- Personal AccessLobby sign-in for one Free owner, repeat login, local sign-out, API restart survival
- Four media assets, worker renditions, playback
- Collection, approved Osu, one reviewed Hair post with transcript and a 381-word article
- Same-account in-tab recovery of Studio and editorial text
- Encrypted off-host restore drill in a disposable database
- Feed modes, follows, likes, saves, comments, drafts, and the media frame are in the deployed source `267e79c`
- Guest browser check of the Hair card and route-aware sign-in links
- Nine migrations on that database, renewal off, private API, existing tunnel

Still open, so do not mark them done: member draft on the live account, member social actions, second person, self-service signup, provider logout, production, renewal, commerce, other domains, v10 visual acceptance.

## How to verify before you edit working behavior

- Read the test that already describes the rule. Add a case when you change the rule. Do not delete a privacy test to go green.
- For API behavior, prefer a PGlite or CI Postgres test over a mental trace. Remember which migrations that test applies.
- For UI, run the web test file and then use the connected app. Guest and member are different. Empty, error, and loading states matter. Check a phone width and a desktop width when layout changes.
- After a session or upload change, re-read `docs/SESSION-UPLOAD-RECOVERY.md` so you do not drop the in-tab recovery.
- If you cannot reach staging, say the live journey was not run. A local test is still worth doing. It is not acceptance.

## How to keep this handoff current

This folder is part of the work, not a one-time dump. Update it in the same change as the behavior, or in the same documentation commit as a new setup-record section.

| Event | Update |
| --- | --- |
| Feature implemented or a route's behavior changed | [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) and, if the flow changed, [ARCHITECTURE.md](ARCHITECTURE.md). Update `docs/API-CONTRACT.md` too when the HTTP shape changed. |
| A decision you expect the next agent to preserve | [DECISIONS_LOG.md](DECISIONS_LOG.md) |
| A bug, a stale doc, a failed approach | [ISSUES_AND_KNOWN_LIMITATIONS.md](ISSUES_AND_KNOWN_LIMITATIONS.md) |
| The next useful task changed | [NEXT_STEPS.md](NEXT_STEPS.md) |
| Deployed source, digest, or migration count changed | Point [README.md](README.md) and the status doc at the new setup-record section. Do not copy secrets. The setup record remains the host log. |
| A procedure you actually ran | [DEVELOPMENT_GUIDE.md](DEVELOPMENT_GUIDE.md). Say the command and the result. Remove "not run in the 11 December audit" only for the command you ran. |
| You finished the handoff's suggested first task | Replace that section in [NEXT_STEPS.md](NEXT_STEPS.md). Do not leave "finish the Explore diff" as the first task after it has landed or been discarded. |

Write verified facts and operator-reported facts in different sentences. If you did not open the host, do not say the deploy succeeded.

When you add a document, link it from [README.md](README.md). Do not create a second handoff tree at the repository root.

## Conflict rule

| Question | Winner |
| --- | --- |
| What is deployed right now? | Newest dated section of `docs/STAGING-SETUP-RECORD-2026-12-09.md` |
| What does the software do? | The source you have checked out, including uncommitted diffs you have read |
| What must the product refuse to do? | `AGENTS.md`, then [DECISIONS_LOG.md](DECISIONS_LOG.md) |
| What should the UI become? | `references/prototypes/v10` and `docs/PROTOTYPE-V10-INTEGRATION.md`, without copying fixture identity or payments |
| What did an old paragraph say? | History, if a newer section contradicts it |

## Definition of a good session

You can name the commit you started from, the files you changed, the tests you ran, the journeys you did not run, and the handoff pages you updated. You did not republish the Hair post, reset the database, or turn preview commerce into a connected feature.
