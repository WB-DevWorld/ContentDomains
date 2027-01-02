# How changes reach Matlao members

Owner decisions of 21 December 2026: **M-138** (agent pull requests merge on their own after green checks and an independent AI review, except migrations, money, sign-in, CI and deployment, which wait for the owner) and **M-139** (every production release is approved by the owner, as before). This page describes the pipeline that carries them out. It is the reference for every agent and person who opens a pull request.

## The path of a change

| Step | What happens | Automatic? |
| --- | --- | --- |
| 1. Branch | One goal per branch, from fresh `main`, in its own worktree. Unfinished work stays behind a setting or is not linked, so `main` is always releasable. | Agent |
| 2. Pull request | The template's change notes, the quality gate (Q01–Q10, M-136/M-140) and the project memory section are filled in honestly. | Agent |
| 3. Checks | `verify` (tests, build, typecheck, migrations twice on real PostgreSQL, grants, API smoke, experience ratchet against the base), `journeys` (find, ask, post, remove, recording, book and delete in a real browser, [guide](../tests/journeys/README.md)), `containers (api)`, `containers (web)`, `gate`, `continuity`, `CodeQL analyze`. | CI |
| 4. Second review | A reviewer that did not write the change reads the final diff and the gate answers, and posts its findings on the pull request. Blocking findings are fixed first. With none left, it comments `Reviewed-SHA: <final commit>` and adds `ai-review-passed`. | Second agent |
| 5. Owner approval | Only when the change touches an owner path in [.github/CODEOWNERS](../.github/CODEOWNERS). The owner says yes in her own words; the agent then comments `Approved-SHA: <final commit>` linking her message, and adds `owner-approved`. | Owner |
| 6. Merge | The agent turns on auto-merge (squash); GitHub merges as soon as every required check is green. Approvals name an exact commit, so any new commit needs new approvals. | GitHub |
| 7. Staging | The staging timer releases the newest green `main` within about 5 minutes: backup, migrations, health and revision check, automatic rollback of the app (not the database) on failure. | Server |
| 8. Production | Only on the owner's typed approval of a named commit (M-139), by the steps of [own servers, section 4](PRODUCTION-SPLIT.md#4-release-and-going-back) in Dokploy. `scripts/deploy-production.sh` was for the old single server: never release with it there again, it would start a second Matlao. Only the way back in that page still uses it. | Owner + agent |

## What waits for the owner

- **Owner paths (M-138):** `apps/api/migrations/`, money (`billing`, `bookings`, `shop`, `wallet`, `promotions`, `intelligence`, `commerce`), sign-in and staff rights (`auth`, `admin`, `grant-review-role`, the web `proxy.ts`), personal data deletion and export (`content/account-data.ts`), the database connection and app entry points (`database.ts`, `main.ts`, `worker.ts`), CI and review rules (`.github/`, `scripts/governance/`, the quality and memory checkers), deployment, servers and backups (`ops/`, deploy, backup and host scripts). The list lives in `.github/CODEOWNERS`; the `Owner approval` check reads it, from the base branch plus the pull request's own additions, and counts a renamed or moved file under both its old and new path.
- **Production releases (M-139):** every one.
- **Anything irreversible** outside the repository (live keys, deleting data, messages to members) by the project's standing rules.

Agents open these pull requests as the owner's own GitHub account, so GitHub cannot record her "review". The `Approved-SHA` comment is the record: an agent writes it only after the owner approves that change in her own words, and links her message. Writing it any other way breaks M-138. Only comments from the repository's owner, members or collaborators, or from an account named in `CODEOWNERS` on `main`, count, so strangers on this public repository cannot approve anything. The name is needed because GitHub does not tell the workflow about a private membership. If that account is ever renamed, change `CODEOWNERS` the same day, because someone else could take the old name.

**How the two answers are given (M-172).** The `Governance signal` workflow runs on the pull request and has no rights. When it ends, `Governance` runs **from `main`**, reads the pull request from GitHub, and writes two commit statuses on its last commit: `Owner approval` and `Second review`. `pending` means it still waits. It reads CODEOWNERS from both `main` and the pull request and never runs the pull request's code, so a pull request cannot switch off its own gate by editing the checker, a workflow or CODEOWNERS. It answers only for open pull requests to `main`, because a status stays on the commit: a pull request stacked on another branch gets its answers when it is pointed at `main`. When a list cannot be read in full it gives no answer, and nothing merges. Write the approval comment first and add the label after it: the label starts the check. To ask again by hand: Actions › Governance › Run workflow, with the pull request's number.

What this does not stop: anyone who can push a branch here can write a workflow that posts a status of the same name. It guards against mistakes and against strangers, not against someone who already has write access and means harm. Such a change shows as a change to `.github/`.

## Dependency updates

Updates follow one system for all the owner's projects ([shared rules](https://github.com/WB-DevWorld/Monitoring-Stack/blob/main/updates/README.md), M-240). Matlao's own choices are in [.github/update-policy.json](../.github/update-policy.json).

1. **Found** by Dependabot every week, and security repairs at once. It waits 3 days after a release (14 for majors), so a freshly hijacked package is not picked up. Repairs and features come in separate pull requests.
2. **Tested** by every check a normal pull request needs. Bot pull requests skip the gate questions, the handoff entry and the AI review.
3. **Judged** by the update keeper, `.github/workflows/update-keeper.yml`: level 1 fully automatic, 2 automatic after testing, 3 needs approval, 4 restricted.
4. **Merged** up to level 2, one in a run, Monday to Thursday from 01:15 to 06:00 in Ghana. Level 2 is open for at least 4 days first. Web framework packages count one level higher. The sign-in and database libraries (`jose`, `pg`, `drizzle-orm`) always wait for approval. A security repair of level 1 or 2 doesn't wait for the days, so it merges within about a day, never without the checks.
5. **Checked again** on `main`: the keeper starts `verify.yml`, and merges nothing more until the newest code has passed it. If it fails, nothing more merges by itself and an issue names the pull request to revert.
6. **Staging** gets them with the next release of Matlao. A merge made with a workflow's token starts no `push` run, and the release script takes only commits that have one (the installed copy must be from 26 December or later). That is on purpose: several teams share the staging server and take turns. The staging script looks back only three commits: if three updates merged on top of an unreleased change, release it with the next merge or name its commit.
7. **matlao.com** gets them only with a release the owner approves (M-139). The keeper never releases.

Base images, GitHub Actions and everything else in an owner path stay level 3: they wait for the owner, as before. What was seen, merged, tested and where it arrived stands on the branch [`update-records`](https://github.com/WB-DevWorld/ContentDomains/tree/update-records), once the keeper has run.

**To stop it:** `"automatic": 0` in the policy, or `mode: report` in the workflow; for every project at once, `stop` in the group's [group.json](https://github.com/WB-DevWorld/Monitoring-Stack/blob/main/updates/group.json).

## Switching it on

**On since 26 December 2026, 19:04 UTC** (ruleset 30577447), on the owner's typed yes. GitHub refuses a merge into `main` until all nine checks are green on the final commit, and nobody can go around it. If a needed release is stuck, the owner can set the ruleset to Evaluate for a moment in Settings › Rules.

These are GitHub repository settings, which agents in this project cannot change through their connection. `scripts/github/apply-repo-settings.sh --apply` sets them, from a computer with an admin sign-in, and can be run again: a ruleset on `main` with no bypass (pull requests only, no force-push or deletion, the nine required checks), auto-merge, squash merges, deleting merged branches, secret scanning with push protection, vulnerability alerts and Dependabot security updates. Branches need not be up to date before merging, because approvals are tied to exact commits and every merge would otherwise demand fresh ones. Run it without `--apply` first to see the changes. GitHub also added a setting of its own, "extra approval for unattributed changes"; by its documentation it has no effect while no approving GitHub review is required.

**Order, for another repository (M-172):**

1. `--security --apply` switches on secret scanning, push protection and Dependabot fixes. It stops no pull request, so it can go first.
2. With M-172 on `main`, one pull request must show both statuses. Every open pull request gets them at its next commit or label, or by hand.
3. `--apply` switches on the ruleset. Do it when no package of pull requests is halfway, and only require checks whose job is already on `main`.
4. Prove it with a pull request that must be refused. Here [PR 342](https://github.com/WB-DevWorld/ContentDomains/pull/342), with a test that failed on purpose, was reported as blocked. It also lacked the second review, so it does not show each check alone, and no merge was tried.

Since 2 December 2026 GitHub blocks `pull_request_target` in public repositories unless an Actions event policy allows it. Nothing here uses it any more: `Governance` stopped with M-172, and the update keeper (M-240) replaced `Dependency auto-merge`.

## Kill switch

Pause auto-merge (stop writing `Reviewed-SHA` approvals) and tell the owner if, in any 7 days, three merged changes are reverted or a staging release rolls back twice. Resume after the cause is fixed and recorded in the decision log.

## Not built yet

- The browser journeys at 834 and 1440 px, with axe, and again after each staging release (that needs a staging-only test sign-in from AccessLobby), with rollback to the last good image on failure. The journeys at 390 px run on every pull request since M-176.
- Staging deploying the exact GHCR image digest that production uses (it rebuilds from source today).
- Migration linting for locking hazards, and a check that the previous app still runs on the new schema.
- An in-CI AI review job (needs an API key stored as a repository secret by the owner).
