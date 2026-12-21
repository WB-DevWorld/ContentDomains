## Change and evidence

- Scope and paths
- Checks run, outcomes and any unverified behaviour
- Remaining risks, blockers and exact next action

## Quality gate

Matlao's Product Experience and Quality Standard (M-136, [docs/quality/QUALITY-GATE.md](../docs/quality/QUALITY-GATE.md)) applies to every change to the product. Tick each question only when it is true, or write `N/A: <reason>` on its line. CI fails a pull request that changes `apps/` while a question is left open.

- [ ] **Need.** It solves a real member, seller or staff problem, named here, and nothing unnecessary was added (a removed step counts as an improvement).
- [ ] **Fit.** It reuses the design system (docs/design/03-DESIGN-SYSTEM.md) and existing components, terms and patterns; anything new is recorded there.
- [ ] **Journey.** What comes before and after is clear: the next step is obvious, and the person can go back, change their mind or recover.
- [ ] **States.** Loading, empty, error, offline or slow, success and permission states are designed and worded (sent, processing, confirmed, failed).
- [ ] **Works.** Every button, form, link and integration was tried, including validation and failure paths.
- [ ] **Accessible.** Keyboard, visible focus, labels, contrast, 24px targets, 200% zoom and screen-reader names were checked (WCAG 2.2 AA).
- [ ] **Responsive.** Checked at 390, 834 and 1440 px with no sideways scroll or covered controls.
- [ ] **Fast and reliable.** /api reads and rounds counted before and after (M-111); no slow part blocks the rest; failures degrade gracefully.
- [ ] **Trust.** Money, privacy and deletion are confirmed by the server, wording is honest, and the person stays in control.
- [ ] **Evidence.** Tested against real use or evidence, and the experience audit (docs/quality/EXPERIENCE-AUDIT.md) is updated with anything found or fixed.

Evidence: <!-- screenshots, /api counts, test runs, or why none apply -->

## Project memory

- [ ] I read `AGENTS.md` and its three mandatory files, reconciled the current branch and updated progress with evidence.
- [ ] I appended significant decisions and updated the master where needed. I checked the memory files and included the next-agent instructions from `docs/handoff/README.md` in the handoff.
