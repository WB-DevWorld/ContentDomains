# Matlao engineering instructions

## NON-NEGOTIABLE: PROJECT MEMORY PROTOCOL

Before performing any project-related task, locate and read this root `AGENTS.md`, then read these files in order.

1. [Master project memory](docs/handoff/README.md)
2. [Implementation status](docs/handoff/IMPLEMENTATION_STATUS.md)
3. [Decision history](docs/handoff/DECISIONS_LOG.md)

These files are the project's persistent knowledge base and shared source of truth. Every AI agent, including ChatGPT, Codex, Cursor and Claude, and every human handing work over must use the same repository files. A request to “continue” starts this protocol.

- **Start.** Verify the repository, branch, current revision, local changes and any parallel work. Follow the master file's SESSION START. Inspect relevant code, tests and recent decisions before acting. Reconcile incoming changes against the current branch. Do not repeat accepted work or assume access to earlier conversations.
- **During work.** Keep the implementation aligned with recorded decisions. Update `IMPLEMENTATION_STATUS.md` as facts or tasks change. Append significant choices, reasons and supersessions to `DECISIONS_LOG.md` when made. Update the master `README.md` when knowledge, architecture or operating instructions change. Preserve history. Flag contradictions with evidence. Never invent decisions, history or results.
- **Before ending.** Follow SESSION END. Save changes and update project memory in the repository. Record work and paths, evidence, failures, unverified scope, remaining tasks, blockers, decisions and the exact next action. Verify the saved diff. Hand over the branch and revision with the mandatory next-agent instructions. Never maintain a competing chat, editor or private memory.
- **Access limits.** If current files are unavailable, obtain them through the checkout, connector or a current export. Request the latest files if necessary before assuming contents or editing. If unable to write, state that explicitly and provide a complete patch against the identified revision or full updated files. Report it as unapplied. Never claim a repository update from a suggestion, local draft or failed write.

**No project session is considered properly handed over until its persistent memory has been updated.**

This repository belongs to Eco MVP of Peers Apps. Matlao is an inclusive, social-first PWA.

## Authority and scope
- Latest explicit user decisions override historical proposals. On 12 December 2026 the owner approved the December 8 blueprint's prices, quotas and renewal terms and asked for every number to be admin-configurable (M-050, M-052). On 18 December 2026 the owner chose Paystack live from day one for the invite-only pilot (M-119). Plan payments go through Paystack's hosted checkout (card and Mobile Money) when `MATLAO_BILLING_PROVIDER=paystack`. Headless WooCommerce (headless.matlao.com; staging-headless.matlao.com on staging) stays available as a provider and is still the default. On 23 December 2026 the owner decided plan payments go through CETECH's Medusa instead (M-150, `MATLAO_BILLING_PROVIDER=medusa`, off until it passes on staging). Manual MoMo stays allowed. Matlao stays the only subscription scheduler, and card auto-renew is not built. Live charging in production needs the owner to set live Paystack keys (`sk_live_` only in live mode) after the test-mode steps pass on staging. Promotion (M-017 terms) is built as Promote (M-058). On 21 December 2026 the owner approved GHS 0.025 a view (GHS 25 per 1,000); migration 0078 stores it as approved (M-131).
- AccessLobby is the only production identity authority. Authenticate centrally and authorize every resource locally. Never accept browser actor/plan/staff overrides in connected mode.
- Use v10 as the latest owner-supplied prototype and interaction reference; see docs/PROTOTYPE-V10-INTEGRATION.md. Preserve the restored v7 mark, inclusive language, neutral photo numbering and social emphasis. The owner clarified that the earlier frontend exclusion applied only to that infrastructure prompt; bounded connected frontend work may now continue alongside acceptance. V7/v8 remain history. Match the intended v10 UI/UX and build missing API capabilities; the existing API is not a ceiling on fidelity. Preserve real server authority. The app has no preview mode or browser-local simulations (M-016); the prototype stays in references/prototypes/v10. Latest reference does not automatically approve every prototype commercial rule or establish final visual acceptance.
- Keep personal and organization ownership distinct. Public content must exclude private narration, its transcript and extra context. A public narration shows its transcript to everyone (M-018) and plays before the transcript is ready (M-221).
- Posts require separate narration, collection, domain and a fine locality. Minimum narration is 60 seconds. Ultra permits 30 seconds. Articles require 300 grounded useful words. Do not invent missing facts.
- A post shows at most one product or service chosen by its author: their own, or somebody else's service they recommend, always with the provider's name (M-220, 30 December 2026). The provider is told and can take it off for good. Products never attach to someone else's post. Geography exemption never overrides blocks/moderation.
- The Free follow limit of 20 governs new incoming follows only, and not accounts curated by Matlao (M-225). Preserve existing followers. Limit comments to three levels.
- Cancellation and refund progress are separate. No dispatch while any required payment is missing. Never activate simulated payments outside staging: a plan changes only on a payment Matlao has verified with its provider (a WooCommerce order read back as paid, a Medusa plan payment read back as paid for the exact amount, M-150, or a Paystack transaction verified with matching amount and currency, M-119), except a server-recorded simulated payment on staging (`MATLAO_BILLING_MODE=simulate`, refused on matlao.com, M-056).

## Working together
- One integration owner maintains root manifests/lockfile, shared migrations and API contracts. Parallel work uses separate branches/worktrees and bounded paths.
- Do not commit secrets, databases, customer media, raw private context or deployment credentials.
- Do not rewrite existing applied migrations. Add compatible changes and preserve rollback expectations.
- Verify real ownership, money and privacy boundaries. Passing preview tests is not production evidence.
- Record what was run and what remains unverified. Never mark a deployment or login accepted from an unreachable provider or skipped CI step.
- Do not bypass existing AccessLobby deployment/restore gates.

## Three truths (M-230)
On 31 December 2026 the owner asked for records that stay true, so that the project never has to be rediscovered.
- **Business**: what the owner asked for and approved. **Technical**: what exists. **History**: why. Keep them apart, and compare them.
- Newer code never changes a request. [What was asked for](docs/knowledge/REQUIREMENTS.md) has a line for each; if the code differs, write **Different** there and ask the owner.
- Before significant work read the lines your task touches. Name every new decision on that page, in the same pull request; the documents check refuses one that is missing.
- Company, supplier and money details, other teams' systems as a whole, and open weaknesses are kept outside this public repository, in the private project files under `project-knowledge/`, starting at `00-START-HERE.md`. If you can't open them, say so and ask; never guess and never copy them here.

## Product experience and quality standard (M-136)
On 21 December 2026 the owner made the [Matlao Product Experience and Quality Standard](docs/quality/README.md) permanent and part of Matlao's Chameleon adoption. It applies to everything that exists and everything added later, and it is never optional, temporary or complete.
- Every part of Matlao must be exceptional, seamless, intuitive and trustworthy, not only good-looking. Removing a step is often the best improvement. New functionality must never come at the expense of the overall experience.
- Before building, follow [the quality gate](docs/quality/QUALITY-GATE.md): need, fit, whole journey, design system, every state, accessibility, responsiveness, performance, trust, tests.
- Work is not finished until it passes the gate. Answer the "Quality gate" section of the pull request template; CI refuses an unanswered one for changes under `apps/`.
- `node scripts/quality/check-experience.mjs` must pass: no file may gain experience findings. After fixing findings run it with `--update`. Accept a finding only with an `experience-ok: <reason>` comment.
- Record what you find, fix or knowingly leave in the [experience audit](docs/quality/EXPERIENCE-AUDIT.md).

## Delivery and merging (M-138, M-139)
On 21 December 2026 the owner decided how changes reach members; [docs/DELIVERY.md](docs/DELIVERY.md) is the reference.
- Agent pull requests merge on their own (turn on auto-merge, squash) once the required checks pass and an independent second AI review, which did not write the change, approves the exact final commit (`Reviewed-SHA: <sha>` comment and `ai-review-passed` label).
- Changes to owner paths in `.github/CODEOWNERS` (migrations, money, sign-in, staff rights, CI and deployment) also need the owner's approval of the exact final commit (`Approved-SHA: <sha>` comment linking her message, and `owner-approved`), given only after she says yes in her own words.
- Every production release still needs the owner's typed approval of a named commit (M-139).

## API requests (M-111)
The owner asked on 14 December 2026 that the API always be handled well. Members use slow mobile data, so:
- The API stays REST only, with no GraphQL. A page that needs many requests gets one combined REST endpoint.
- Page data goes through `useResource` (`apps/web/src/features/connected/resource.ts`), never a raw fetch in an effect. It keeps reads made while sign-in loads, shares identical in-flight GETs and takes primed parts. Do not hold reads until sign-in is known: that adds a round trip.
- A page's first screen needs about five reads at most, in one or two rounds after `/api/auth/me`. No read waits on another unless it needs that answer. Otherwise add `GET /api/<thing>/page`, as `GET /api/posts/:id/page` does. It returns exactly what each part's own endpoint returns. Hand the parts over with `primeResource` and keep their addresses in `page-paths.ts`.
- Never load every item at once: lists are paged and capped. Counting beacons are batched into one request.
- For a new or changed page, count its `/api` reads and rounds on staging before and after. Give the counts in the pull request.

## Documents are part of the change (M-159)
On 24 December 2026 the owner made one complete, current knowledge base a permanent rule of this project.
- Every document can be reached from the [knowledge index](PROJECT_KNOWLEDGE_INDEX.md). Extend the page that already covers a subject before adding one.
- Change the documents in the same pull request as the code; [Documentation maintenance](DOCUMENTATION_MAINTENANCE.md) says which. After changing an API address, a page, a setting or a migration run `node scripts/docs/generate-reference.mjs`.
- Write a lesson down in the pull request that taught it. Before solving a problem, look at [what other teams learned](docs/retrospective/FROM_OTHER_TEAMS.md); tell them the same day when a lesson of ours can help them.
- `node scripts/docs/check-docs.mjs` must pass: links, index, generated lists, settings template, and nothing private in this public repository.

## Task-specific reading

After the mandatory files, use the [project handoff](docs/handoff/PROJECT_HANDOFF.md) for acceptance scenarios, the [engineering guide](docs/handoff/IMPLEMENTATION_GUIDE.md) for code paths and the [operating guide](docs/handoff/OPERATING_GUIDE.md) for procedures. [Cursor’s 11 December audit](cursor-handoff/README.md) is historical. Its instructions to maintain a parallel tracker or decision log are retired. Preserve the audit and update only the living memory in `docs/handoff/`.

After the three memory files, find what your task needs in the [knowledge index](PROJECT_KNOWLEDGE_INDEX.md),
which marks each document as current or a dated record. For API work read the [API contract](docs/API-CONTRACT.md)
and the [generated lists](docs/reference/README.md); for running and releasing read [operations](docs/OPERATIONS.md) and [delivery](docs/DELIVERY.md). For frontend work read the [v10 integration map](docs/PROTOTYPE-V10-INTEGRATION.md). For any staff or admin page read the [admin doctrine](docs/design/07-ADMIN-DOCTRINE.md) (M-101).
For experience from earlier work, traps and known issues read the [AI agent guide](docs/retrospective/AI_AGENT_GUIDE.md) and the [retrospective](docs/retrospective/README.md) (M-155).
Preserve visible real sign-in and the connected social experience. Work in an isolated worktree for parallel changes.
Use the [handoff block](docs/handoff/README.md#mandatory-instructions-for-the-next-ai-agent) for the next agent.
