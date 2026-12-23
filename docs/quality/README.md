# Matlao Product Experience and Quality Standard

**Status:** standing owner instruction, adopted 21 December 2026 (M-136). Permanent and non-negotiable. It is Matlao's product constitution and part of Matlao's Chameleon adoption.

**Where it sits.** Chameleon is the owner's experience and engineering standard (Constitution v1.0, Execution Playbook, adoption pack; kept on the owner's PC, not in git). On 21 December 2026 the owner's **Chameleon Master Knowledge Base** (`Chameleon-Master.html` and its working kit, in the owner's private Chameleon folder) widened Chameleon from interface to the whole product and its operation for every peer app. Its baseline is Constitution v1.0 and the owner's decisions; its 34 requirements (CX, CA, CE, CT) and hard stops are mapped into [the quality gate](QUALITY-GATE.md#chameleon-requirements-and-hard-stops); its proposed actions ACT-01 to ACT-13 are proposals, not decisions. For Matlao it says the product "should feel social". Under M-043, v10 governs how Matlao looks and Chameleon governs behaviour, wording, states, settings transparency, accessibility (WCAG 2.2 AA) and performance. This standard is Matlao's own addition to Chameleon: it sets the bar that both must reach, and it adds three permanent practices that make the bar enforceable:

| Practice | Where it lives | What it does |
| --- | --- | --- |
| **Matlao Design System** | [docs/design/03-DESIGN-SYSTEM.md](../design/03-DESIGN-SYSTEM.md), tokens in [`tokens.css`](../../apps/web/src/app/tokens.css), staff pages in [07-ADMIN-DOCTRINE.md](../design/07-ADMIN-DOCTRINE.md) | One source of truth for visual and interaction standards. |
| **Matlao Experience Audit** | [EXPERIENCE-AUDIT.md](EXPERIENCE-AUDIT.md) | The living, central record of every part of the product, its weaknesses, improvements, design decisions and outstanding quality requirements. |
| **Matlao Quality Gate** | [QUALITY-GATE.md](QUALITY-GATE.md), the [pull request template](../../.github/pull_request_template.md), CI ([quality-gate.yml](../../.github/workflows/quality-gate.yml), the experience checks in [verify.yml](../../.github/workflows/verify.yml)) | No new feature or meaningful update is finished until it passes the experience and functionality review. |

Latest explicit owner decisions still win on specifics (AGENTS.md). Where a decision and this standard seem to pull apart, record the conflict in the audit and ask the owner; never quietly lower the bar.

---

## 1. The guiding principle

Every aspect of Matlao must deliver an exceptional, seamless, intuitive and world-class experience.

This is a permanent, non-negotiable, product-wide standard. It applies to every existing feature, page, screen, component, workflow, interaction, service, and every future addition to Matlao.

The objective is not simply to make Matlao look beautiful. It is to build a product that works beautifully, feels effortless, earns trust, anticipates people's needs and consistently exceeds expectations. Every detail, every interaction and every touchpoint contributes to how Matlao is perceived.

## 2. Audit the whole experience

Before improving something, inspect and evaluate it. Do not limit an audit to the homepage or the visible interface, and do not assume something is good because it already exists. Examine:

- **Interface:** layouts, typography, colour, spacing, hierarchy, buttons, forms, icons, navigation, imagery, motion, responsive behaviour and component consistency.
- **Experience:** ease of use, discoverability, navigation, information architecture, interaction patterns and cognitive load.
- **Customer journey:** first impressions, onboarding, joining, sign-in, discovery, decisions, transactions, task completion, follow-ups and returning visits.
- **Service experience:** how services are delivered, response times, reliability, communication, support, issue resolution and transparency, before, during and after.
- **Functionality:** every feature, button, form, workflow, integration, validation, and loading, error and success state.
- **Content and communication:** language, instructions, notifications, microcopy, empty states, errors, confirmations and calls to action.
- **Accessibility and inclusion:** different abilities, devices, technical familiarity and access needs.
- **Performance and reliability:** load speed, responsiveness, stability, perceived performance and graceful failure.
- **Trust and security:** privacy, data handling, payment confidence, transparency, control and clear communication.
- **Mobile and responsive:** phones, tablets, laptops and desktops.
- **Operations:** the internal systems, processes, integrations and people that deliver the experience. The service behind the interface must match the interface.

Look for inconsistencies, unnecessary complexity, broken journeys, friction, confusing interactions, weak visual decisions, missing functionality and opportunities. Record what you find in the [experience audit](EXPERIENCE-AUDIT.md).

## 3. Principles

| Principle | What it means in Matlao |
| --- | --- |
| **Simplicity** | Remove unnecessary steps, clutter and distraction. Removing something is often the best change. |
| **Intuitiveness** | People know what to do without instructions. |
| **Consistency** | One design language, interaction system and vocabulary everywhere (design system, Chameleon P05 predictable anchors). |
| **Elegance** | Considered, balanced, polished; v10 governs appearance. |
| **Efficiency** | The least effort, time and confusion to reach the goal; light on data for Ghana's mobile networks (M-111). |
| **Accessibility** | Inclusive from the start: WCAG 2.2 AA across journeys, proven by hand as well as by tools. |
| **Reliability** | Predictable behaviour, feedback for every action, errors prevented, recovery easy. |
| **Transparency** | People always know what is happening, what is expected and what happens next (sent, processing, confirmed, failed). |
| **Delight** | Thoughtful details and meaningful feedback that never cost usability. |
| **Trust** | Every interaction builds confidence; money, privacy and deletion are confirmed by the server, never faked. |

## 4. One cohesive design system

Typography, colour and semantic colour, spacing and sizing, buttons, links, forms, navigation, cards, modals and overlays, icons and imagery, motion and feedback, breakpoints, interaction and accessibility states, and reusable behaviour all follow the [design system](../design/03-DESIGN-SYSTEM.md). Do not introduce a new style, component or interaction pattern without checking how it fits the rest of Matlao (design system sections 18 and 19). Reuse and improve existing patterns; avoid duplicates and divergent implementations.

## 5. Judge the whole journey, not single screens

A screen can look excellent on its own and still make the experience worse. For every interaction ask: what happens just before; what the person expects; whether the next step is obvious; what feedback they get; what happens when something goes wrong; whether they can recover or change their mind; what happens after; and whether it stays consistent as they move around Matlao.

### Easy to use: ten checks for every page (M-154)

On 23 December 2026 the owner asked that what made the new Promote pages easy (M-148) reach every part of Matlao, for every kind of account, now and in future. The yardstick is a sixteen-year-old opening Matlao for the first time. It is a test of clarity only; the terms still set the minimum age. Think about each page before applying a check: keep what already works, and never remove an ability to make a page shorter.

1. **One purpose.** Say in one sentence what the page is for. Something with another purpose gets its own page or goes lower down.
2. **What people came for is on the first phone screen** (390 × 844), above settings, rules and explanations.
3. **One main action.** One filled button at a time. Other actions look secondary.
4. **One step at a time.** A job with several decisions is split into short steps, each with a sensible choice already made, and Back keeps the answers.
5. **Rare and advanced things are folded** under a heading that says what is inside. Prices, rules that cost money and anything irreversible are never hidden.
6. **One name, one place.** A link, the page it opens and every menu use the same name. Account destinations are listed once, in `menu-groups.ts`, and both menus are drawn from it.
7. **Plain words.** Short sentences, no internal terms (eligible, offering, account setting), decision numbers or repeated explanations. "1 like", not "1 likes".
8. **Nothing covers the work.** Floating cards stay off pages where someone is doing a task (`install-rules.ts`).
9. **No dead ends.** A visitor or a lower plan is not sent to a page that can only refuse them. Every empty or refused page says why and gives the next step.
10. **Every kind of person.** Look at it signed out, new and empty, on a paid plan, acting for an organisation and as staff, at 320, 390, 834 and 1440 px, with no sideways scrolling.

## 6. Measure quality and keep improving it

Use evidence, not taste alone:

| Evidence | Matlao source |
| --- | --- |
| Real feedback and usability tests | pilot members, [quick questions](../../apps/api/src/surveys) (M-134), support and reports |
| Task completion and abandonment | Matlao's own `analytics_events` and Insights ([events](../analytics/EVENTS.md), M-125) |
| Navigation and interaction difficulty | searches with no results (Admin › Insights), Umami page flows (M-126) |
| Satisfaction | quick questions, pilot interviews |
| Support requests and recurring complaints | reports, enquiries and support mail, logged in the audit |
| Performance and reliability | `/api` reads and rounds per page (M-111), metrics and GlitchTip errors (M-126, M-127, M-128) |
| Accessibility | the automated [experience checks](QUALITY-GATE.md#what-ci-checks) plus keyboard, screen-reader and 200% zoom passes |
| Conversion and engagement | Insights, plan and shop funnels |
| Whole-journey observation | dated click-throughs on staging and production, stored with screenshots |

Prioritise by impact on people, severity, frequency and business importance (the audit's severity scale). Adding features is not the same as improving the product.

## 7. Every new addition inherits the whole standard

Before introducing anything new:

1. Understand the need and the problem being solved.
2. Consider how it fits the existing product.
3. Design the complete experience before the visual details.
4. Keep it consistent with the design system.
5. Consider accessibility, responsiveness, performance, reliability and security.
6. Design every state: loading, empty, error, slow or offline, permission and success.
7. Check how it changes existing journeys and other parts of Matlao.
8. Test the experience before calling it complete.

Never ship something only because it technically works.

## 8. The quality gate

Nothing is finished because it is implemented. Every addition and meaningful update passes the [quality gate](QUALITY-GATE.md). If an important answer is no, fix it first. Do not knowingly accept avoidable inconsistency, poor usability, broken interactions or unfinished experiences.

## 9. Continuous improvement

Revisit the whole experience regularly (the cadence is in the [quality gate](QUALITY-GATE.md#keeping-the-standard)). Audit, review feedback, test assumptions and raise anything that has fallen below the standard. As Matlao grows it must become more cohesive, not more fragmented. The [experience audit](EXPERIENCE-AUDIT.md) is the central record so the standard holds across the product and across development cycles.

## 10. The expectation

Matlao should feel like one thoughtfully designed, intelligently connected, premium product: beautiful without sacrificing usability, powerful without feeling complicated, rich without being overwhelming, sophisticated without being hard to understand. People should feel confident, comfortable, understood and in control. Every service dependable, every interaction purposeful, every screen considered, every journey sensible.

The standard is not to make Matlao merely good, but to make every part of it as exceptional as it can reasonably and consistently be. It applies to everything that exists and everything that will be added. It is never optional, temporary or complete.

**This is not endless polishing.** Sometimes the best experience decision is to remove something.

**The ultimate principle:** Matlao must never become a product where new functionality comes at the expense of the overall experience.

## Sources the owner drew on

- Nielsen Norman Group, [10 usability heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/): consistency, user control, error prevention, system feedback, simplicity.
- GOV.UK [Service Standard](https://www.gov.uk/service-manual/service-standard) and [designing good services](https://www.gov.uk/service-manual/design): real needs, whole journeys, the systems behind the front end, measurable quality.
- GOV.UK [user research](https://www.gov.uk/service-manual/user-research): research with real people throughout development.


**Across the portfolio (M-140, 21 December 2026).** The owner adopted Chameleon's experience standard for every app at once. The shared method, review questions Q01–Q10 and evidence words are in [CHAMELEON-PORTFOLIO.md](CHAMELEON-PORTFOLIO.md); lessons between apps go in [CROSS-APP-LEARNING.md](CROSS-APP-LEARNING.md).
