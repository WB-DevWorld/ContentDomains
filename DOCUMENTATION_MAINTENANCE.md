# Keeping the documents true

These rules are part of finishing any change (M-159). They apply to people and AI agents.

## With every change

A change is finished when its documents are too, in the same pull request.

| If you change | Also change |
| --- | --- |
| An API address, a page, a setting or a migration | Run `node scripts/docs/generate-reference.mjs`. A new setting goes in [.env.example](.env.example) with a note |
| What an address accepts or returns | [API contract](docs/API-CONTRACT.md) |
| A table's purpose or a database rule | [Database design](docs/DATABASE.md) |
| How to start, test or build | [README](README.md) and [Contributing](CONTRIBUTING.md) |
| How to release, back up, watch or repair | [Operations](docs/OPERATIONS.md), [runbook](docs/PRODUCTION-RUNBOOK.md) or [delivery](docs/DELIVERY.md) |
| A payment, shop, wallet or promotion rule | Its page under [docs/commerce](docs/commerce/MEDUSA.md) or the billing page, and the member policy if members are promised something |
| A staff page's buttons or words, or a promise in a member policy | The [staff guide](docs/staff/README.md) that describes it |
| What data is kept, shared or deleted | [Privacy notice](docs/legal/matlao/privacy-notice.md); the owner approves its words |
| A significant choice | A new entry at the end of the [decision log](docs/handoff/DECISIONS_LOG.md). Never edit an old one. Name it in [what was asked for](docs/knowledge/REQUIREMENTS.md): in the table, or in the list below it |
| Something the owner asked for, or how far it is built | Its line in [what was asked for](docs/knowledge/REQUIREMENTS.md). The left side changes only by the owner's decision (M-230) |
| Any work under `apps/`, `ops/` or `scripts/` | A row in the [implementation status](docs/handoff/IMPLEMENTATION_STATUS.md) |
| Something you fixed that was a known issue | Move it to [Fixed](docs/retrospective/KNOWN_ISSUES_AND_TECHNICAL_DEBT.md#fixed) with the pull request |

If none applies, say so in the pull request.

## Rules for writing

1. **One home for each fact.** Link to it from elsewhere. Before a new page, look in the [index](PROJECT_KNOWLEDGE_INDEX.md) for one that should grow instead.
2. **Say how you know.** Use these words when it matters:

   | Label | Means |
   | --- | --- |
   | **VERIFIED** | Read in the code, or seen running. Name the commit, date or test |
   | **HISTORICAL** | True on its date, kept as a record |
   | **INFERRED** | Our reading of several facts. It could be wrong |
   | **RECOMMENDED** | Advice, not a decision |
   | **UNKNOWN** | Nobody has checked. Say so plainly |

3. **Merged, on staging, tested and live are four different things.** Use the word that is true ([meanings](docs/retrospective/AI_AGENT_GUIDE.md#words-to-use)).
4. **A dated record stays as written.** Put a line at its top that says what replaced it.
5. **No empty pages** and no "to be written". A gap belongs in the known issues.
6. **Plain English.** Result first, short sentences, amounts as examples.
7. **This repository is public.** No secret, address of a server, person's name, private conversation or business figure. The [security policy](docs/SECURITY.md#never-commit) has the full list.
8. **Never claim more than you did.** No standard is "met" without evidence, and no test "passed" unless it ran.

## What the machine checks

`node scripts/docs/check-docs.mjs` runs with the tests on every pull request. It refuses:

- a link or heading that does not exist;
- a document that cannot be reached from the [index](PROJECT_KNOWLEDGE_INDEX.md);
- a generated list that no longer matches the code;
- a decision from M-230 on that [what was asked for](docs/knowledge/REQUIREMENTS.md) doesn't name;
- a setting the app reads that is missing from `.env.example`;
- text that looks like a key, a server address or a folder path from someone's computer. This is a net for common mistakes, not a guarantee.

After a merge to `main` it only reports, so that two good changes that meet cannot stop a release to staging. Until a list is put right, the check fails on **every** open pull request that runs again, whoever caused it. Put it right at once: bring in `main` and run `node scripts/docs/generate-reference.mjs`.

It cannot tell whether a sentence is true. The reviewer reads the changed pages against the code.

## On a rhythm

| When | What | Who |
| --- | --- | --- |
| Every change | The table at the top | Its author; the reviewer checks |
| About every 15 minutes during a launch | The launch status, on GitHub first and then the owner's local copy | The launch thread only |
| The day it is learned | A lesson that would change what the next person does, in the pull request that taught it. If it can save another team money, data or a day, [tell them](docs/retrospective/FROM_OTHER_TEAMS.md#how-we-share) | Its author |
| Once a day while work is active | What is new here and in the other teams' lessons; what applies to Matlao is checked and written down | The lessons thread ([steps](docs/retrospective/README.md#keeping-it-current)) |
| Every three days while work is active | Fixed issues, finished recommendations, history. Compare [what was asked for](docs/knowledge/REQUIREMENTS.md) with the changes since the last time, and report only differences. Walk the index for pages the last changes made wrong | The lessons thread ([steps](docs/retrospective/README.md#keeping-it-current)) |
| After each release to matlao.com | What was released and what it changed | Whoever released it |
| After any failure members could notice | What happened, how it was found, the fix, and a lesson if it teaches one | Whoever fixed it |
| Every three months | Read each "current" page of the index against the code. Try the README on a clean computer. Restore a backup | A named person, agreed with the owner |

## Two copies

GitHub holds the only master. The owner's local project folder is a copy of it, plus private files that never come here. Update it by pulling. If something was written there first, save it, bring it here through a pull request, then pull.
