# Matlao Quality Gate

Part of the [Product Experience and Quality Standard](README.md) (M-136). Applies to every new feature, page, screen, service, component, workflow, integration and meaningful update, by any person or AI agent.

## Before building

Read the [ten ease-of-use checks](README.md#easy-to-use-ten-checks-for-every-page-m-154) (M-154) and apply them to each page you touch.

Write down, in the pull request or the task:

1. **The need.** Who it is for and the problem it solves, with evidence where there is any (audit entry, feedback, Insights, a support request).
2. **The fit.** Which existing pages, components, words and journeys it touches. Prefer improving or removing something over adding.
3. **The whole experience** before the visuals: entry point, steps, every state, what happens after, and how to undo.
4. **Design system check:** the components and tokens it uses; anything new goes through [design system section 18](../design/03-DESIGN-SYSTEM.md).
5. **Accessibility, responsiveness, performance (M-111), reliability and security** considered up front.
6. **States:** loading, empty, error, slow or offline, permission, partial and success, with their wording.
7. **Effects** on existing journeys and other parts of Matlao.
8. **How it will be tested,** and with whom.

## The gate

A change is finished only when the answer to each question is yes, or it truly does not apply. The ten questions are Chameleon's portfolio review questions Q01–Q10 (M-140), shared by every peer app; Matlao's own checks sit under each. Together they cover all 20 Constitution pillars and all 34 requirements. The same questions, with their IDs, are in the [pull request template](../../.github/pull_request_template.md); CI refuses a pull request that changes `apps/` while one is missing or left open.

| ID | Question | Matlao's typical evidence | Chameleon pillars | Chameleon requirements |
| --- | --- | --- | --- | --- |
| Q01 Need | Who benefits, and what can we remove? | The need, named; what was removed or simplified; ease checks 1 to 5 (M-154) | P01, P02, P03 | CX-01, CX-02, CE-11 |
| Q02 Fit | Does Matlao speak in its own voice? | Design-system components, tokens and terms; v10 look; ease checks 6 and 7 (M-154) | P05, P10, P11, P19 | CX-03, CX-04, CX-08 |
| Q03 Journey | Can people start, finish, leave and return, across services? | Walk-through from entry to after completion, with no dead end for any kind of account (M-154); hand-offs to AccessLobby, Paystack or Medusa confirmed by the side that owns them | P03, P06, P07, P09 | CX-02, CX-06, CA-03, CA-07, CA-08 |
| Q04 States | Can a person tell what is true right now? | Loading, empty, error, slow, offline, partial, success; nothing unconfirmed shown as done | P04, P05, P15, P16 | CX-05, CX-07, CA-04, CA-06, CT-03 |
| Q05 Correctness | Does the intended effect happen once, within authority? | Tests incl. repeated and concurrent requests; a hand run on staging | P15, P16, P18 | CE-04, CE-09, CT-01 |
| Q06 Inclusion | Can the supported audience complete the whole task? | Keyboard, focus, labels, contrast, 24px targets, 200% zoom, screen-reader names | P01, P08, P11 | CX-09, CX-10 |
| Q07 Adaptation | What changes as context changes, and what stays protected? | 390, 834 and 1440 px, Data Saver, change of account or device mid-task | P04, P05, P06, P08, P09 | CA-01, CA-02, CA-04, CA-05, CX-03, CX-09 |
| Q08 Performance | Is completion dependable and proportionate in cost? | `/api` reads and rounds before and after (M-111); bytes; AI and provider calls per result; capacity evidence | P13, P14, P15, P17, P18 | CA-05, CE-01, CE-02, CE-03, CE-05, CE-06, CE-07, CE-10 |
| Q09 Trust | Who can act, spend, see, correct or reverse the result? | Server-confirmed money, privacy and deletion; honest wording; AI use scoped and visible | P06, P16, P18 | CA-01, CA-07, CA-08, CE-08, CT-01, CT-02, CT-03 |
| Q10 Evidence | What improved, who checked it, and what would reopen it? | Each check marked Verified, Failed or Unknown; audit entry added or closed | P10, P12, P19, P20 | CE-11, CT-03, CT-04, CX-11 |

**The four requirements the earlier table left out** (all SHOULD; record a reason when one is not met):

- **CA-08** cross-app journeys keep stable identity, authorisation, consent and domain ownership, with no unauthorised data propagation (evidence: scoped integration tests, revocation and rejection cases). In Matlao: AccessLobby sign-in, Medusa checkout, Paystack payment and refund.
- **CE-06** infrastructure is tuned by evidence: compute, storage, connections, workers, logging, headroom (evidence: metrics, load tests, capacity and cost records). In Matlao: the capacity report (M-114) and Prometheus metrics.
- **CE-08** deterministic or lighter methods come before expensive AI; AI has an approved data scope, validated output, visible pending states, safe fallbacks and review (evidence: cost and quality comparison, AI failure tests). In Matlao: AI-written articles and category fill.
- **CE-10** bandwidth, cost and resource use are measured per completed outcome, with method and uncertainty (evidence: resource and cost per task against a baseline). In Matlao: bytes and requests per page on mobile data.

**Evidence words** (Chameleon, M-140): **Verified** (a scoped check has a result, a date, the build and the conditions), **Failed** (open or link an audit finding), **Unknown** (missing, blocked, stale or for another build; name the next check) and **Not applicable** (with the actual reason). A screen-reader test not done on an affected screen is Unknown, not N/A.

If an important answer is no, fix it before calling the work complete. If it truly cannot be fixed now, record it in the [experience audit](EXPERIENCE-AUDIT.md) with a severity and owner, and say so in the pull request. An unrecorded known weakness fails the gate.

### Chameleon requirements and hard stops

The gate is Matlao's copy of the Chameleon standard, not a second one. The last two columns name the pillars and the requirements of Chameleon's implementation standard each question covers: CX (experience, 11), CA (context adaptation, 8), CE (engineering, 11) and CT (trust, 4), 34 in all; every one appears at least once. Their full wording, with the evidence each needs, is in the owner's Chameleon Master Knowledge Base (`records/chameleon-requirements.json` in the private working kit, 21 December 2026; never copied into this repository because the kit holds private conversations). Where a question and a requirement differ, the stricter wording applies.

**Hard stops.** Whatever else passes, these block the change until fixed (Chameleon quality chapter): an authorisation or account-isolation failure; privacy or security harm; misleading people, including showing a pending or unconfirmed result as done (CT-03); an unsafe action; unacceptable loss of data, money or work; a critical accessibility blocker; failed recovery on an essential journey; an unmet release control. A good score elsewhere never makes up for one (CT-04). Each is S1 below.

**Three views of the evidence.** For a journey that matters, compare what the person understood, what the server's record says, and what the next staff member or operator can see and recover. Say which checks were not done, on which devices, and with real or sample data.

### Severity

| Level | Meaning | Rule |
| --- | --- | --- |
| **S1 Blocker** | Breaks a journey, loses data or money, misleads, or locks someone out (including accessibility blockers) | Never shipped. Fix before merge. |
| **S2 Major** | Serious friction, confusion or inconsistency on a main journey | Fix before merge unless the owner accepts it in writing; then an audit entry. |
| **S3 Minor** | Noticeable roughness, off-pattern detail, secondary journey | Fix now if cheap, otherwise an audit entry. |
| **S4 Polish** | Refinement or delight | Audit entry; batch with related work. |

## What CI checks

CI cannot judge experience, but it stops the mechanical regressions so reviewers can spend their attention on the rest.

- **Quality gate answered** ([quality-gate.yml](../../.github/workflows/quality-gate.yml), `scripts/quality/check-pr-gate.mjs`): a pull request that changes `apps/` must keep all ten questions by ID (Q01–Q10), each ticked or marked `N/A: <reason>`, and give evidence. Deleting a question fails. Dependency bots are exempt.
- **Second review and owner approval** ([governance.yml](../../.github/workflows/governance.yml), M-138): an independent AI review checks that the answers are true before label `ai-review-passed`; owner paths also need `owner-approved`. See [delivery](../DELIVERY.md).
- **Experience checks** (`node scripts/quality/check-experience.mjs`, run in [verify.yml](../../.github/workflows/verify.yml)): parses every `.tsx` file and stylesheet in `apps/web/src`. Rules:

| Rule | Catches |
| --- | --- |
| `img-alt` | images without alt text |
| `button-type` | buttons that could submit a form by accident |
| `click-needs-keyboard` | clickable `div`, `span`, `li` and similar with no keyboard route |
| `native-dialog` | `alert`, `confirm`, `prompt` instead of Matlao's own confirmation patterns |
| `field-label` | inputs, selects and textareas without a label |
| `positive-tabindex` | tab order overrides |
| `css-outline-none` | focus rings removed without a replacement |
| `css-raw-colour` | hex or rgb colours outside the token layer |
| `css-tiny-text` | text under 12px (0.75rem, the M-043 floor) |

The check is a **ratchet**: [experience-baseline.json](../../scripts/quality/experience-baseline.json) lists every accepted finding by file, rule and the text of its line (M-138; it held only counts before, so one fix could hide a new problem). No new finding may appear, and a new file starts at zero. CI compares against the baseline on the pull request's base branch, so a pull request cannot raise its own allowance, and the committed baseline may only shrink. When you fix findings, run `node scripts/quality/check-experience.mjs --update` and commit the smaller baseline. Editing a line that already has a raw colour counts as new: move that colour to a token while you are there. Use `--list` for line numbers.

A finding that is genuinely fine is accepted only with a written reason on its line or the line above, `experience-ok: <why>` (a CSS comment, `//` or `{/* */}`). Reviewers check the reason.

## What people check

Everything CI cannot: whether the need is real, whether the journey makes sense, the wording, the visual fit with v10, real-device behaviour, screen-reader output, and the service behind the screen (staff steps, notifications, support). Visual acceptance against v10 is by side-by-side screenshots, not memory (design system section 20).

## Keeping the standard

- **Every change:** the gate above.
- **Every release to production:** a short click-through of the journeys the release touched, at phone and desktop width, recorded in the audit.
- **Monthly:** a whole-product pass by journey (join, discover, post, engage, sell and buy, plans, account, staff) against the [audit](EXPERIENCE-AUDIT.md) dimensions, re-scoring each area and reviewing feedback, Insights, searches with no results, errors and support themes.
- **Quarterly:** a manual accessibility audit (keyboard, screen reader, 200% zoom, 320px width) and a usability session with real members.
- Lower the experience baseline whenever findings are fixed; aim for zero.
