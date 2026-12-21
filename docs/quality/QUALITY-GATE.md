# Matlao Quality Gate

Part of the [Product Experience and Quality Standard](README.md) (M-136). Applies to every new feature, page, screen, service, component, workflow, integration and meaningful update, by any person or AI agent.

## Before building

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

A change is finished only when the answer to each question is yes, or it truly does not apply. The same questions are in the [pull request template](../../.github/pull_request_template.md); CI refuses a pull request that changes `apps/` while one is left open.

| Question | Typical evidence | Chameleon requirements |
| --- | --- | --- |
| Does it genuinely solve the person's problem, with nothing unnecessary added? | The need, named; what was removed or simplified | CX-01, CX-02, CE-11 |
| Is it intuitive and consistent with Matlao? | Uses design-system components, tokens and terms | CX-03, CX-04, CX-08 |
| Is the whole journey clear, with an obvious next step and an easy way back? | Walk-through from entry to after completion | CX-02, CX-06, CA-03, CA-07 |
| Are all states handled and worded? | Screenshots or tests of loading, empty, error, success | CX-05, CX-07, CA-04, CA-06 |
| Does every interaction work, including validation and failure paths? | Tests; a hand run on staging | CE-04, CE-09, CT-01 |
| Is it accessible? | Keyboard pass, focus visible, labels, contrast, 24px targets, 200% zoom, screen-reader names | CX-09, CX-10 |
| Is it responsive? | Screenshots at 390, 834 and 1440 px; no sideways scroll or covered controls | CX-03, CX-09, CA-02 |
| Does it perform and fail gracefully? | `/api` reads and rounds before and after (M-111); slow part does not block the rest | CE-01, CE-02, CE-03, CE-05, CE-07, CA-05 |
| Does it keep trust? | Server-confirmed money, privacy and deletion; honest wording; person in control | CA-01, CT-01, CT-02, CT-03 |
| Was it tested with real use or evidence, and is the audit updated? | Audit entry added or closed | CX-11, CT-03, CT-04 |

If an important answer is no, fix it before calling the work complete. If it truly cannot be fixed now, record it in the [experience audit](EXPERIENCE-AUDIT.md) with a severity and owner, and say so in the pull request. An unrecorded known weakness fails the gate.

### Chameleon requirements and hard stops

The gate is Matlao's copy of the Chameleon standard, not a second one. The last column names the requirements of Chameleon's implementation standard each question covers: CX (experience, 11), CA (context adaptation, 8), CE (engineering, 11) and CT (trust, 4), 34 in all. Their full wording, with the evidence each needs, is in the owner's Chameleon Master Knowledge Base (`records/chameleon-requirements.json` in the private working kit, 21 December 2026; never copied into this repository because the kit holds private conversations). Where a question and a requirement differ, the stricter wording applies.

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

- **Quality gate answered** ([quality-gate.yml](../../.github/workflows/quality-gate.yml), `scripts/quality/check-pr-gate.mjs`): a pull request that changes `apps/` must keep every gate question, each ticked or marked `N/A: <reason>`, and give evidence.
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

The check is a **ratchet**: [experience-baseline.json](../../scripts/quality/experience-baseline.json) holds today's counts per file. A file may never gain findings and a new file starts at zero. When you fix findings, run `node scripts/quality/check-experience.mjs --update` and commit the lower baseline. Never raise it by hand. Use `--list` for line numbers.

A finding that is genuinely fine is accepted only with a written reason on its line or the line above, `experience-ok: <why>` (a CSS comment, `//` or `{/* */}`). Reviewers check the reason.

## What people check

Everything CI cannot: whether the need is real, whether the journey makes sense, the wording, the visual fit with v10, real-device behaviour, screen-reader output, and the service behind the screen (staff steps, notifications, support). Visual acceptance against v10 is by side-by-side screenshots, not memory (design system section 20).

## Keeping the standard

- **Every change:** the gate above.
- **Every release to production:** a short click-through of the journeys the release touched, at phone and desktop width, recorded in the audit.
- **Monthly:** a whole-product pass by journey (join, discover, post, engage, sell and buy, plans, account, staff) against the [audit](EXPERIENCE-AUDIT.md) dimensions, re-scoring each area and reviewing feedback, Insights, searches with no results, errors and support themes.
- **Quarterly:** a manual accessibility audit (keyboard, screen reader, 200% zoom, 320px width) and a usability session with real members.
- Lower the experience baseline whenever findings are fixed; aim for zero.
