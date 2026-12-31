# AI agent guide

How to be useful in this repository quickly, and the traps earlier agents fell into. Part of the [retrospective](README.md).

[AGENTS.md](../../AGENTS.md) holds the binding rules and comes first. This page adds experience, not rules. If they differ, AGENTS.md wins. Any AI tool or person can use it.

## Your first half hour

1. Read AGENTS.md and the three files it names, as it requires. They are long. Then go back to the entries about your task in the [status](../handoff/IMPLEMENTATION_STATUS.md), and to your subject in the [decision log](../handoff/DECISIONS_LOG.md) with every addendum.
2. Look at reality: `git fetch origin main`, `git log -10 origin/main`, the open pull requests, and [issue 264](https://github.com/WB-DevWorld/ContentDomains/issues/264) while the launch is on.
3. Ask what else is under way in the same files. Agree on a contract (fields, addresses, wording) by message before two people build.
4. Get a decision number and a migration number from the coordinator. Check again just before merging: numbers have collided several times.
5. Write the finish line in one sentence: who does what, and what they see.

## Which notes to believe

For what Matlao **does**, from strongest to weakest: the running system today, the code on `main`, a merged pull request, a dated test record, the status page, an audit, a chat. When two disagree, check the stronger one and correct the weaker.

For what Matlao **should do**, the owner's decisions win, and code never corrects them (M-230). A difference is written down and asked about: [which source wins](../../PROJECT_KNOWLEDGE_INDEX.md#which-source-wins).

## Words to use

| Word | Only when |
| --- | --- |
| Planned | It is written down, not started |
| Built | It is on a branch |
| Merged | It is on `main` |
| On staging | Staging reports that commit |
| Tested | You name who or what tested it, how, and what was imitated |
| Live | matlao.com reports that commit |

Say "not checked" plainly. It has never been held against anyone here; a wrong "done" has.

## Traps

| Trap | What to do instead |
| --- | --- |
| "It does not exist" after one search | Search supplied files, decisions, branches and code; name what you searched (L-06) |
| Tests pass, so the database is fine | Connect as the runtime role; add grants with the table or function (L-03) |
| Reading an order as paid when it is "authorised" | Read the captured amount back from the provider (L-13) |
| A list without a limit | Page it and cap it. Test with a hundred times more (L-08) |
| Waiting for a partner while drawing a page | Show the last answer, fetch behind it, limit the wait (L-09) |
| Fetching page data by hand | Use `useResource`; see the request rules in AGENTS.md (M-111) |
| Fetching only after sign-in is known | This adds a round trip. An earlier shared note said the opposite and was wrong |
| A wizard step stored in one place and worked out in another | Let one follow the other, or the page moves on while someone types ([PR 267](https://github.com/WB-DevWorld/ContentDomains/pull/267)) |
| New styles that change another page | Use the page's prefix and tokens. Shop pages use `shp-` |
| `next dev` for a visual check | Our browser security policy breaks it. Build, then `next start`, with a stand-in API |
| Treating a stand-in as proof | Say "with a pretend Medusa". Then list what the real one must still show |
| New table with personal data | Add it to deletion and download in the same change (L-16) |
| `… \| head -1` in a script that stops on errors | Read the whole list, then take one (L-21) |
| Believing a check protects you because nothing is red | See it fail once. A workflow that ends in `startup_failure` checks nothing (L-26) |
| Dates written into a test | Pass the time in. Fixed dates have stopped every pull request twice (L-11) |
| Making the design fit today's API | Build what is missing. The approved design is the target (L-29) |
| Asking for approval, then changing one word | Approval is for one commit. Finish first, ask last (L-07) |
| Asking the owner for something you can test | Test it. Read the exact error (L-20) |
| Taking a question as an instruction | Answer it. Change things only when asked |
| Changing settings on a shared server | Touch only Matlao's own files and containers (L-24) |

## Before you ask for a review

- [ ] `pnpm test`, `pnpm typecheck` and `pnpm build` passed after the last change, or you say what did not run.
- [ ] You looked at the page at 390, 834 and 1440 px, by keyboard, signed out and signed in, or you say which you could not do.
- [ ] Empty, slow, failed and repeated requests behave.
- [ ] For money: early, late, twice, cancelled, refunded, wrong amount, test money.
- [ ] For accounts: two people, two tabs, blocked, suspended, deleted.
- [ ] Requests per page counted before and after.
- [ ] Every line of the quality gate is answered truthfully ([gate](../quality/QUALITY-GATE.md)).
- [ ] No name, address, key or server detail in code, notes, tests or pictures.
- [ ] `node docs/handoff/check-memory.mjs <base commit> --pr` and `node scripts/quality/check-experience.mjs` pass.

## Merging and releasing

1. Agree the order. While a release is held, do not merge to `main`, not even notes: each merge starts a staging release and can make others ask for approval again.
2. Bring in `main`. Try the merge first with `git merge-tree --write-tree origin/main HEAD`.
3. Wait until **every** check has finished, not only the first ones.
4. A reviewer who did not write the change reads the final commit. A new commit needs a new review.
5. If an owner path changed, ask the owner last, with one clear question and the exact commit.
6. After merging, check that staging reports your commit, open the page, and update your own status row.

## Working with the owner

- Begin with the result in plain English. No code names, no decision numbers.
- One question at a time, with your recommendation and what happens if there is no answer.
- For money, show amounts: "a service of 200, the client pays …, the seller receives …".
- Never write the owner's name, email or private words in this public repository.

## Leaving

Update the status row, add a decision if one was made, name the branch and commit, say what was not checked, and give one exact next action. If you learned something the next person could not guess, add it to [lessons learned](LESSONS_LEARNED.md).
