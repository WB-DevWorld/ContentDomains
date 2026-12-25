# Contributing to Matlao

For anyone about to change this repository. AI agents read [AGENTS.md](AGENTS.md) first.

## Before you start

1. You need Node 24, Corepack (it brings the right pnpm), Docker for a local database, and `ffmpeg` if you work on uploads.
2. Follow the [quick start](README.md#quick-start). You do not need any key: without them, sign-in, uploads, payments and AI are simply unavailable.
3. Look for the work in [implementation status](docs/handoff/IMPLEMENTATION_STATUS.md) and open pull requests, so you do not repeat someone's.

## Making a change

1. One goal per branch, from fresh `main`. Use a separate worktree if others work at the same time.
2. Pass the [quality gate](docs/quality/QUALITY-GATE.md) questions before building, not after: need, fit, whole journey, every state.
3. Unfinished work stays behind a setting that is off, so `main` can always be released.
4. Change the documents in the same pull request ([rules](DOCUMENTATION_MAINTENANCE.md)).
5. Run the checks below, open the pull request and fill in its form honestly. "Not checked" is a good answer. A wrong "done" is not.

A change to migrations, money, sign-in, staff rights, deleting or exporting personal data, CI, deployment or backups waits for the owner's yes. Everything else merges after green checks and a second, independent review of the exact final commit. [How changes reach members](docs/DELIVERY.md) has the full path.

## How the code is written

- TypeScript throughout. Match the file you are in.
- **The server decides.** Ownership, plan, blocks and staff rights are checked in the API. What the page hides is only a courtesy.
- Every signed-in write checks the session, the origin and a token against forged requests, usually through `assertMutation`. Sensitive writes also call `assertRecentPassword`.
- SQL is written by hand with parameters (`$1`), never by joining text.
- Page data goes through `useResource`. A first screen needs about five reads at most, in one or two rounds ([the rules](AGENTS.md#api-requests-m-111)).
- No list without a limit. No wait on a partner without a time limit.
- A payment counts only after the provider was asked and the amount and currency match.
- Styles use the [design system's](docs/design/03-DESIGN-SYSTEM.md) values. No new hard-coded colours.
- Comments say why, not what.
- Commit messages: a short sentence in plain words that says what changed. The repository does not use Conventional Commits.

## Tests

| Command | What it does |
| --- | --- |
| `pnpm --filter @matlao/api test` | API and worker tests, on a database built in memory |
| `pnpm --filter matlao-social-pwa test` | Web tests: rules and page source. They do not open a browser |
| `pnpm test:journeys` | Find, ask, post, book and delete in a real browser. [Prepare it first](tests/journeys/README.md) |
| `node --test scripts/test/*.test.mjs` | Deployment, approval, quality and document rules |
| `pnpm verify` | API and web tests, both builds, all types |
| `node scripts/quality/check-experience.mjs` | No new experience findings |
| `node docs/handoff/check-memory.mjs <base commit> --pr` | The shared memory was kept |

CI repeats these and adds what a computer usually lacks: a real PostgreSQL 17 with the live app's limited rights, the built containers and their routing.

**The browser tests cover five journeys at phone width**, and there is no automatic sign-in on staging ([TD-10 and TD-11](docs/retrospective/KNOWN_ISSUES_AND_TECHNICAL_DEBT.md#delivery-and-running)). If you change a page on one of those journeys, change its test in the same pull request. For everything else, look at the page yourself at 390, 834 and 1440 pixels, by keyboard, signed in and signed out, and write down which of these you could not do. Judge the look on a build served with `next start`: the browser security policy interferes with `next dev`.

What a good test covers here: the wrong person, the same request twice, the missing right, the late or partial payment, a hundred times more rows. Pass the time in; a fixed date has stopped every pull request twice.

## Reporting a problem

A security problem goes to the address in the [security policy](docs/SECURITY.md#reporting-a-vulnerability), never in a public issue. Anything else: open an issue with what you did, what you expected and what happened.
