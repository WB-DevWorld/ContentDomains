# Matlao knowledge index

**Start here.** Every document about Matlao can be reached from this page, and a check on every pull request keeps it that way. It says where each kind of knowledge lives. It does not repeat it.

Matlao is a social web app for sharing visual ideas, explaining them by voice, and finding people and products nearby. Hair is its first subject. It is live at [matlao.com](https://matlao.com) for invited members.

## I want to

| Goal | Read, in this order |
| --- | --- |
| Know what Matlao is and why | [Overview](docs/knowledge/PROJECT_OVERVIEW.md), [success and scope](docs/handoff/PROJECT_HANDOFF.md#what-success-looks-like), [project history](docs/retrospective/PROJECT_HISTORY.md) |
| Know what is true today | [Issue 264](https://github.com/WB-DevWorld/ContentDomains/issues/264) for the launch, [implementation status](docs/handoff/IMPLEMENTATION_STATUS.md) for each piece of work |
| Start changing the code | [Contributing](CONTRIBUTING.md), [README](README.md), [architecture](docs/ARCHITECTURE.md), [reference lists](docs/reference/README.md) |
| Start as an AI agent | [AGENTS.md](AGENTS.md), then the [AI agent guide](docs/retrospective/AI_AGENT_GUIDE.md). [CLAUDE.md](CLAUDE.md), [Copilot](.github/copilot-instructions.md) and [apps/web/AGENTS.md](apps/web/AGENTS.md) point to the same rules |
| Run or repair the live app | [When something goes wrong](docs/knowledge/INCIDENT_AND_RECOVERY.md), [operations](docs/OPERATIONS.md), [operating guide](docs/handoff/OPERATING_GUIDE.md), [matlao.com's own servers](docs/PRODUCTION-SPLIT.md) |
| Serve members day to day: orders, refunds, support, reports | [Staff guides](docs/staff/README.md) |
| Release a change | [How changes reach members](docs/DELIVERY.md) |
| Know why something is the way it is | [Decision log](docs/handoff/DECISIONS_LOG.md) (M numbers), [technical decisions looked at again](docs/retrospective/TECHNICAL_DECISIONS.md) |
| Take over Matlao | [Knowledge transfer](docs/knowledge/KNOWLEDGE_TRANSFER.md#taking-over-matlao-itself), [risks](docs/knowledge/RISKS.md) |
| Learn from this project for another one | [Patterns to copy and to avoid](docs/knowledge/KNOWLEDGE_TRANSFER.md), [lessons learned](docs/retrospective/LESSONS_LEARNED.md), [what we would do differently](docs/retrospective/WHAT_WE_WOULD_DO_DIFFERENTLY.md), [shared ease-of-use lessons](docs/quality/CROSS-APP-LEARNING.md) |
| Write or correct a document | [Documentation maintenance](DOCUMENTATION_MAINTENANCE.md) |

## Which source wins

Ask first which question it is (M-230):

- **What should Matlao do?** The owner's decisions, newest first: the [decision log](docs/handoff/DECISIONS_LOG.md) and [what was asked for](docs/knowledge/REQUIREMENTS.md). Code never changes the answer.
- **What does Matlao do?** The running system, then the code on `main`, then a merged pull request, then a dated test record. If a page describes the code wrongly, correct the page.
- **Why?** The decision log and the [project history](docs/retrospective/PROJECT_HISTORY.md).

If the first two answers differ, neither is corrected in silence: write **Different** in [what was asked for](docs/knowledge/REQUIREMENTS.md) and ask the owner. Old records, open proposals and new advice come after all of these.

## Where each kind of knowledge lives

**Current** means kept in step with the code. **Record** means true on its date and kept as history: do not follow it as an instruction.

### The project

| Subject | Document | Kind |
| --- | --- | --- |
| Layout, quick start | [README](README.md) | Current |
| What it is, for whom, what is in and out | [Project overview](docs/knowledge/PROJECT_OVERVIEW.md) | Current |
| What was asked for, and whether it exists | [Requirements](docs/knowledge/REQUIREMENTS.md) | Current, checked on every pull request that carries a decision |
| Risks | [Risks](docs/knowledge/RISKS.md) | Read again every three months |
| Against recognised standards | [Standards assessment](docs/knowledge/STANDARDS.md) | Our own reading, every three months |
| For other teams | [Knowledge transfer](docs/knowledge/KNOWLEDGE_TRANSFER.md) | Current |
| Words used here | [Glossary](docs/knowledge/GLOSSARY.md) | Current |
| Shared memory and handover rules | [Handoff master](docs/handoff/README.md) | Current |
| Status of each piece of work | [Implementation status](docs/handoff/IMPLEMENTATION_STATUS.md) | Current |
| Decisions and their reasons | [Decision log](docs/handoff/DECISIONS_LOG.md) | Current, only added to |
| Launch status | [Issue 264](https://github.com/WB-DevWorld/ContentDomains/issues/264), [pointer, and where the January tasks are](docs/status/LAUNCH_STATUS.md) | Current |
| Goals and acceptance scenarios | [Project handoff](docs/handoff/PROJECT_HANDOFF.md) | Goals current, release notes a record of 11 December |
| History and retrospective | [Retrospective](docs/retrospective/README.md) | Read once a day for anything new while work is active |
| Learning between teams | [Lessons from other teams](docs/retrospective/FROM_OTHER_TEAMS.md) | Read once a day while work is active |

### How it is built

| Subject | Document | Kind |
| --- | --- | --- |
| Architecture, parts, data flows | [Architecture](docs/ARCHITECTURE.md) | Current |
| Outside systems and what they receive | [Integrations](docs/knowledge/INTEGRATIONS.md) | Current |
| Following a request through the code | [Engineering guide](docs/handoff/IMPLEMENTATION_GUIDE.md) | Written 11 December. Paths checked, versions and counts older |
| Database | [Database design](docs/DATABASE.md), [all tables](docs/reference/DATABASE-TABLES.md) | Current |
| API | [API contract](docs/API-CONTRACT.md), [all addresses](docs/reference/API-ROUTES.md) | Current |
| Web app | [Web README](apps/web/README.md), [all pages](docs/reference/WEB-PAGES.md) | Current |
| Settings | [All settings](docs/reference/SETTINGS.md), [template](.env.example) | Current |
| Sign-in | [AccessLobby integration](apps/api/src/auth/README.md), [sessions and upload recovery](docs/SESSION-UPLOAD-RECOVERY.md) | Current |
| Moderation | [Moderation boundary](docs/MODERATION-BOUNDARY.md) | Accepted in part (M-036) |
| Design | [Design documents](docs/design/README.md), [design system](docs/design/03-DESIGN-SYSTEM.md), [staff pages](docs/design/07-ADMIN-DOCTRINE.md) | Current, except the dated audits |
| Quality and accessibility | [Standard](docs/quality/README.md), [gate](docs/quality/QUALITY-GATE.md), [audit](docs/quality/EXPERIENCE-AUDIT.md), [screen reader session](docs/quality/SCREEN-READER-SESSION.md) | Current |

### Money and the shop

| Subject | Document |
| --- | --- |
| Shop system (Medusa) and connected stores | [Medusa](docs/commerce/MEDUSA.md), [order lifecycle](docs/commerce/ORDER-LIFECYCLE.md), [FLAIROC](docs/commerce/FLAIROC.md) |
| Paying for plans | [Through Medusa](docs/BILLING-MEDUSA.md) (chosen), [Paystack](docs/BILLING-PAYSTACK.md), [WooCommerce](docs/BILLING-WOOCOMMERCE.md) (older, still available) |
| Promote, ads and wallet | [Promotions](docs/commerce/PROMOTIONS.md), [wallet](docs/commerce/WALLET.md) |
| Revenue and figures | [Revenue reporting](docs/commerce/REVENUE-REPORTING.md), [event dictionary](docs/analytics/EVENTS.md) |
| Older shop work | [Commerce audit](docs/commerce/COMMERCE-AUDIT.md), [research](docs/commerce/RESEARCH-2026-12.md), [WordPress security](docs/commerce/HEADLESS-WORDPRESS-SECURITY.md), [tracking plugin](integrations/woocommerce/matlao-tracking/README.md) |
| Product information in the long term | [Debate of 24 December](docs/research/architecture-debate-2026-12/README.md): proposals, not approved |
| Ideas to test and reuse | [Experiments](docs/commerce/EXPERIMENTS.md), [peer reuse](docs/commerce/PEER-REUSE.md) |

### Running it

| Subject | Document |
| --- | --- |
| Servers, storage, backups, monitoring, staff rights | [Operations](docs/OPERATIONS.md) |
| What is kept or may be removed on the servers, commands nobody runs there, and what to do after a Docker crash | [Storage on the servers](docs/STORAGE.md) |
| Incidents, leaked keys, rebuilding | [When something goes wrong](docs/knowledge/INCIDENT_AND_RECOVERY.md) |
| Versions given to members | [Releases](docs/knowledge/RELEASES.md) |
| Production install, backup, restore, rollback | [matlao.com's own servers](docs/PRODUCTION-SPLIT.md); a single server: [production runbook](docs/PRODUCTION-RUNBOOK.md) |
| matlao.com on its own servers, the work split for speed: servers, settings, start, move, releases, backups, what to do when one is lost (live since 29 December 2026) | [Own servers](docs/PRODUCTION-SPLIT.md) |
| Merging, approvals, releases | [Delivery](docs/DELIVERY.md) |
| Security rules for this public repository | [Security policy](docs/SECURITY.md) |
| Test data on staging | [Staging test data](docs/testing/STAGING-TEST-DATA.md) |
| Staff: [orders, MoMo and delivery](docs/staff/ORDERS.md), [returns and refunds](docs/staff/RETURNS.md), [support and reports](docs/staff/SUPPORT.md), [the first days](docs/staff/FIRST-DAYS.md) | [Staff guides](docs/staff/README.md) |
| What members are promised | [Policies and help](docs/legal/matlao/README.md) |

### Records

Kept because they are evidence. They describe their own date.

- 9 to 11 December: [setup record](docs/STAGING-SETUP-RECORD-2026-12-09.md), [next steps](docs/STAGING-NEXT-STEPS.md), [validation](docs/VALIDATION.md), [launch gates](docs/LAUNCH-STATUS.md), [deployment handoff](docs/CURSOR-HANDOFF.md), [Cursor audit](cursor-handoff/README.md), [email verification](docs/ACCESSLOBBY-EMAIL-VERIFICATION.md), [social repair](docs/V10-SOCIAL-REPAIR-2026-12-10.md), [publication checks](docs/POST-REPAIR-ACCEPTANCE-2026-12-10.md), [Windows SSH](docs/WINDOWS-SSH.md).
- Prototypes: [v10](docs/PROTOTYPE-V10-INTEGRATION.md) (the design reference), [v8](docs/PROTOTYPE-V8-INTEGRATION.md), [v7](docs/PROTOTYPE-V7-INTEGRATION.md).
- Architecture: [first page, 9 December](docs/archive/ARCHITECTURE-2026-12-09.md), [system architecture, 12 December](docs/design/04-SYSTEM-ARCHITECTURE.md).
- Later: [launch assessment, 12 December](docs/launch/LAUNCH-ASSESSMENT-2026-12-12.md), [staging sign-in move, 15 December](docs/ACCESSLOBBY-NEW-STAGING-SWITCH.md), [cross-app adoption, 21 December](docs/quality/CHAMELEON-PORTFOLIO.md).

## Looking for a usual document name

| Usual name | Here |
| --- | --- |
| Vision, objectives, scope | [Project overview](docs/knowledge/PROJECT_OVERVIEW.md), [project handoff](docs/handoff/PROJECT_HANDOFF.md#what-success-looks-like) |
| Project history | [Project history](docs/retrospective/PROJECT_HISTORY.md) |
| Project status, roadmap, backlog | [Issue 264](https://github.com/WB-DevWorld/ContentDomains/issues/264), [implementation status](docs/handoff/IMPLEMENTATION_STATUS.md), [recommendations](docs/retrospective/RECOMMENDATIONS.md) |
| Key and architectural decisions | [Decision log](docs/handoff/DECISIONS_LOG.md), [reviewed](docs/retrospective/TECHNICAL_DECISIONS.md) |
| Development guide, coding standards, contributing | [Contributing](CONTRIBUTING.md) |
| Testing strategy | [Contributing](CONTRIBUTING.md#tests), [browser journeys](tests/journeys/README.md) |
| Build, deployment, CI/CD | [Delivery](docs/DELIVERY.md), [operations](docs/OPERATIONS.md) |
| Dependency management | [Delivery](docs/DELIVERY.md#dependency-updates) |
| Troubleshooting | [Operating guide](docs/handoff/OPERATING_GUIDE.md#diagnose-by-symptom), [traps](docs/retrospective/AI_AGENT_GUIDE.md#traps) |
| System design, tech stack, data flows | [Architecture](docs/ARCHITECTURE.md) |
| Integrations | [Integrations](docs/knowledge/INTEGRATIONS.md) |
| Security and privacy | [Security policy](docs/SECURITY.md), [privacy notice](docs/legal/matlao/privacy-notice.md), [what partners receive](docs/knowledge/INTEGRATIONS.md) |
| Monitoring and logging | [Operations](docs/OPERATIONS.md#logs-request-ids-and-alerts) |
| Incident response, disaster recovery | [When something goes wrong](docs/knowledge/INCIDENT_AND_RECOVERY.md) |
| Changelog, release notes | [Releases](docs/knowledge/RELEASES.md), then the merged pull requests |
| Risks and mitigations | [Risks](docs/knowledge/RISKS.md) |
| Reusable patterns, team knowledge transfer | [Knowledge transfer](docs/knowledge/KNOWLEDGE_TRANSFER.md) |
| Future recommendations | [Recommendations](docs/retrospective/RECOMMENDATIONS.md) (R numbers) |
| Glossary | [Glossary](docs/knowledge/GLOSSARY.md) |
| References | [Standards](docs/knowledge/STANDARDS.md), [shop research](docs/commerce/RESEARCH-2026-12.md) |
| Backup | [matlao.com's own servers](docs/PRODUCTION-SPLIT.md), [operations](docs/OPERATIONS.md) for staging |
| Known issues, technical debt | [Known issues](docs/retrospective/KNOWN_ISSUES_AND_TECHNICAL_DEBT.md) (TD numbers), [experience audit](docs/quality/EXPERIENCE-AUDIT.md) (EA numbers) |
| Lessons learned, best practices | [Lessons learned](docs/retrospective/LESSONS_LEARNED.md) (L numbers) |

## Numbers used in the notes

| Number | Means | Kept in |
| --- | --- | --- |
| M | A decision | [Decision log](docs/handoff/DECISIONS_LOG.md) |
| EA | A finding about how a page works for people | [Experience audit](docs/quality/EXPERIENCE-AUDIT.md) |
| XL | A lesson shared between apps | [Cross-app learning](docs/quality/CROSS-APP-LEARNING.md) |
| L, TD, R | A lesson, a known issue, a recommendation | [Retrospective](docs/retrospective/README.md) |
| Q | A question of the quality gate | [Quality gate](docs/quality/QUALITY-GATE.md) |

## What is not here

Passwords and keys, server addresses, private business plans, customer information and private conversations are kept by the owner, outside this public repository. A new team needs the owner's operations record and access to the services named in [operations](docs/OPERATIONS.md) before it can run the live app.
