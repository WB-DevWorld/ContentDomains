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

| Question | Typical evidence |
| --- | --- |
| Does it genuinely solve the person's problem, with nothing unnecessary added? | The need, named; what was removed or simplified |
| Is it intuitive and consistent with Matlao? | Uses design-system components, tokens and terms |
| Is the whole journey clear, with an obvious next step and an easy way back? | Walk-through from entry to after completion |
| Are all states handled and worded? | Screenshots or tests of loading, empty, error, success |
| Does every interaction work, including validation and failure paths? | Tests; a hand run on staging |
| Is it accessible? | Keyboard pass, focus visible, labels, contrast, 24px targets, 200% zoom, screen-reader names |
| Is it responsive? | Screenshots at 390, 834 and 1440 px; no sideways scroll or covered controls |
| Does it perform and fail gracefully? | `/api` reads and rounds before and after (M-111); slow part does not block the rest |
| Does it keep trust? | Server-confirmed money, privacy and deletion; honest wording; person in control |
| Was it tested with real use or evidence, and is the audit updated? | Audit entry added or closed |

If an important answer is no, fix it before calling the work complete. If it truly cannot be fixed now, record it in the [experience audit](EXPERIENCE-AUDIT.md) with a severity and owner, and say so in the pull request. An unrecorded known weakness fails the gate.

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
