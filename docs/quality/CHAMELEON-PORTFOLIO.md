# Chameleon experience standard for every app

Adopted across the whole portfolio on 21 December 2026 (**M-140**). It applies Chameleon Constitution v1.0 (20 pillars P01–P20, 8 non-negotiable constraints) through three practices that every product keeps, and one shared set of review questions. Matlao's [Product Experience and Quality Standard](README.md) (M-136) is the first worked example. The Constitution is unchanged and still governs; this is the common method beneath it.

> Every existing and future Chameleon experience must help people understand their choices, complete the intended task, verify what happened and recover when something goes wrong. The responsible team owns the journey through hand-off, fulfilment, correction and exit. Removing a feature or simplifying a process can be the best improvement.

## Three practices each product keeps

| Practice | Minimum shared obligation | Stays local | Matlao's version |
| --- | --- | --- | --- |
| One maintained reference | Audience, main job, tone, visible promises, components or interface contracts, failure states, service owner, tests; versioned, with a maintainer. An API needs examples, error meanings, retry and compatibility rules. | Visual language, layout, vocabulary, design targets | [Design system](../design/03-DESIGN-SYSTEM.md), tokens, [admin doctrine](../design/07-ADMIN-DOCTRINE.md) |
| One experience audit | Stable finding IDs, journey, evidence, severity, impact, owner, recheck trigger, history. | Evidence location, labels, backlog, cadence | [Experience audit](EXPERIENCE-AUDIT.md), EA-xxx, S1–S4 |
| One completion review | Start with the need; check the full task, adverse conditions, operator support and undo; record requirements, evidence and the decision for the named scope. | Automation, PR format, devices, tools | [Quality gate](QUALITY-GATE.md), Q01–Q10 in the PR template, CI checks |

**The hand-off check** belongs in all three. Where an outcome depends on another person, product or service, define the event that proves success, record broken hand-offs in the audit, and test both the starting and the receiving side. A confirmed sign-in does not prove membership. A submitted request does not prove delivery. A payment does not prove the goods are set aside.

## Ten review questions

Each product answers these for every meaningful change, in proportion to what could go wrong. Together they cover all 20 pillars and all 34 requirements (CX-01–11, CA-01–08, CE-01–11, CT-01–04). Matlao's [quality gate](QUALITY-GATE.md) shows the full mapping.

| ID | Question | Pillars |
| --- | --- | --- |
| Q01 Need | Who benefits, and what can we remove? | P01, P02, P03 |
| Q02 Fit | Does the product speak in its own voice? | P05, P10, P11, P19 |
| Q03 Journey | Can people start, finish, leave and return across boundaries? | P03, P06, P07, P09 |
| Q04 States | Can a person tell what is true right now? | P04, P05, P15, P16 |
| Q05 Correctness | Does the intended effect happen once, within authority? | P15, P16, P18 |
| Q06 Inclusion | Can the supported audience complete the whole task? | P01, P08, P11 |
| Q07 Adaptation | What changes as context changes, and what stays protected? | P04, P05, P06, P08, P09 |
| Q08 Performance | Is completion dependable and proportionate in cost? | P13, P14, P15, P17, P18 |
| Q09 Trust | Who can act, spend, see, correct or reverse the result? | P06, P16, P18 |
| Q10 Evidence | What improved, who checked it, and what would reopen it? | P10, P12, P19, P20 |

## Evidence words

- **Verified:** a scoped check has a result, a date, the build or version, the conditions and who checked. Say whether it was automated, manual, a participant or the field.
- **Failed:** the result did not meet the expectation. Open or link a finding and keep the failing example.
- **Unknown:** evidence is missing, partial, blocked, stale or for another build. Name the next check.
- **Not applicable:** give the actual reason. A screen-reader test not done on an affected screen is Unknown, not N/A.

Severity follows the same four levels everywhere: S1 blocks the change, S2 is fixed before acceptance unless the release authority records an exception with expiry and retest, S3 is tracked, S4 is refinement. Scores from different products use different scales: never average them across products, and a critical failure always stays visible.

## Learning from each other

Every product records what it learns in a form others can reuse: the lesson, the evidence, which question it belongs to, and what another product should copy or avoid. Matlao keeps the shared record in [CROSS-APP-LEARNING.md](CROSS-APP-LEARNING.md) until the owner's central Chameleon master holds it. When a product adopts a lesson, it adds a dated line to the record. Sensitive evidence stays in the product that owns it; only a redacted lesson is shared.

On 23 December 2026 the owner asked for the ease-of-use lessons from Promote and the platform-wide pass to join Chameleon and reach every project (XL-009 to XL-024). Start with the [ten checks](README.md#easy-to-use-ten-checks-for-every-page-m-154); adapt them to each product.

## Adoption status

| Product | Adopted | Reference | Audit | Completion review | Next step |
| --- | --- | --- | --- | --- | --- |
| Matlao | 21 Dec 2026 (M-136, M-140) | Yes | Yes, 13 of 18 areas unscored | Yes, CI-checked (Q01–Q10) | Score the remaining areas with browser journey tests |
| AccessLobby, DonLoft, POII, Tool Tracker, CETECH (ERPNext, PIM, Bridge, Delivery Engine), MindMesh, others | 21 Dec 2026 by decision (M-140) | Unknown | Unknown | Unknown | Each product's own project records its adoption, starting from the three practices above |
