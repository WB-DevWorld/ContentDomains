## Change and evidence

- Scope and paths
- Checks run, outcomes and any unverified behaviour
- Remaining risks, blockers and exact next action

## Quality gate

Matlao's Product Experience and Quality Standard (M-136) and the Chameleon review questions Q01–Q10 (M-140, [docs/quality/QUALITY-GATE.md](../docs/quality/QUALITY-GATE.md)) apply to every change to the product. Keep all ten lines and their IDs. Tick a question only when it is true, or write `N/A: <reason>` on its line. CI fails a pull request that changes `apps/` while a question is missing or left open.

- [ ] **Q01 Need.** It solves a real member, seller or staff problem, named here, and nothing unnecessary was added (a removed step counts as an improvement).
- [ ] **Q02 Fit.** It reuses the design system (docs/design/03-DESIGN-SYSTEM.md) and existing components, terms and patterns; anything new is recorded there.
- [ ] **Q03 Journey.** What comes before and after is clear: the next step is obvious, the person can go back, change their mind or recover, and any hand-off to another service (AccessLobby, Paystack, Medusa) is confirmed by the side that owns it.
- [ ] **Q04 States.** Loading, empty, error, offline or slow, success and permission states are designed and worded (sent, processing, confirmed, failed); nothing unconfirmed is shown as done.
- [ ] **Q05 Correctness.** Every button, form, link and integration was tried, including validation, failure paths, a repeated request and a concurrent one where money or records change.
- [ ] **Q06 Inclusion.** Keyboard, visible focus, labels, contrast, 24px targets, 200% zoom and screen-reader names were checked (WCAG 2.2 AA).
- [ ] **Q07 Adaptation.** Checked at 390, 834 and 1440 px and with Data Saver; no sideways scroll or covered controls; safe progress survives a change of device, data mode or account.
- [ ] **Q08 Performance.** /api reads and rounds counted before and after (M-111); no slow part blocks the rest; cost per completed result (bytes, AI or provider calls) is proportionate.
- [ ] **Q09 Trust.** Money, privacy and deletion are confirmed by the server, wording is honest, AI use is scoped and visible, and the person stays in control.
- [ ] **Q10 Evidence.** Tested against real use or evidence, each check marked Verified, Failed or Unknown, and the experience audit (docs/quality/EXPERIENCE-AUDIT.md) is updated with anything found or fixed.

Evidence: <!-- screenshots, /api counts, test runs, or why none apply; say which checks are Unknown -->

## Project memory

- [ ] I read `AGENTS.md` and its three mandatory files, reconciled the current branch and updated progress with evidence.
- [ ] I appended significant decisions and updated the master where needed. I checked the memory files and included the next-agent instructions from `docs/handoff/README.md` in the handoff.
