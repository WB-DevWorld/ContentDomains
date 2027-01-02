# Standards assessment

How Matlao compares with recognised standards on 24 December 2026, at `50148c1`. **This is our own reading, not an audit. Matlao holds no certificate and claims no compliance.** Evidence was read in the code, the CI files, GitHub's settings and matlao.com's public answers.

**In place**: we found it working. **Partly**: some of it. **Missing**: not found. Priority 1 is before the shop opens to the public, 2 is within three months, 3 is when the project grows.

## Security

### OWASP Top 10:2025

Why: the most common ways web apps are broken into. Matlao holds private messages, addresses and money records.

| Risk | State | Evidence | Gap and next step | Priority |
| --- | --- | --- | --- | --- |
| A01 Broken access control | Partly | Ownership, role, plan and blocks checked in the API for each request; staff duties read fresh each time; many tests act as the wrong person | No signed-in test with two real people on the launch version (TD-01, TD-07) | 1 |
| A02 Security misconfiguration | Partly | matlao.com sends a content security policy, HSTS and frame limits; the app's containers run without root; three database logins | The policy still allows inline scripts, which Next.js needs without extra work. Try nonces | 3 |
| A03 Software supply chain | Partly | One frozen lockfile; every CI action pinned to a commit; updates wait 3 to 14 days; `pnpm audit --prod` found nothing on 24 December | Dependabot alerts are on since 26 December; small updates merge by themselves once M-240 is switched on | 2 |
| A04 Cryptographic failures | In place | HTTPS; sign-in tokens and AI keys sealed with AES-256-GCM; session tokens stored only as hashes | No smooth way to change the sealing keys ([what happens](INCIDENT_AND_RECOVERY.md#if-a-key-leaks)) | 3 |
| A05 Injection | In place | SQL with parameters; React escapes text; CodeQL runs on each change | CodeQL's findings could not be read with our access. The owner should look once | 2 |
| A06 Insecure design | Partly | Money rules, blocks and privacy written as decisions; independent review | No written threat model. Start with money, uploads and staff powers | 2 |
| A07 Authentication failures | In place | AccessLobby does it; one-time code with PKCE; limits on attempts; password asked again for risky acts | A real suspension has not been tried (TD-06) | 1 |
| A08 Integrity failures | Partly | Webhooks are signed and then checked with the provider; images named by digest | The images are not signed. The approval checks are enforced by GitHub since 26 December | 2 |
| A09 Logging and alerting | Partly | Request ids, cleaned logs, staff actions recorded | No proven alert for a failed release, failed backup or a site that is down (TD-13) | 1 |
| A10 Exceptional conditions | Partly | One error filter hides details; failed payments stay unpaid; jobs retry | A partner that is slow or half-working was tested only with stand-ins | 2 |

### OWASP ASVS 5.0

A list of checks for web app security. **UNKNOWN**: nobody has gone through it. RECOMMENDED: use level 1 for everything and level 2 for payments, sign-in and staff pages, one chapter at a time. Priority 2.

### ISO/IEC 27001:2022 (managing information security)

Meant for an organisation, not one app. It matters when business customers ask.

| Needed | State |
| --- | --- |
| Rules for access, changes, suppliers and backups | Partly: [delivery](../DELIVERY.md), [operations](../OPERATIONS.md), [security policy](../SECURITY.md) |
| A risk list with owners | Started: [risks](RISKS.md). Owners still to be named |
| An incident plan | Started: [incidents and recovery](INCIDENT_AND_RECOVERY.md). Never practised |
| A list of what we hold, supplier reviews, staff training, internal audit | Missing |

Priority 3. Certification is not advised now.

### Secure development and DevSecOps

| Practice | State | Next step | Priority |
| --- | --- | --- | --- |
| Security checks on each change | In place: CodeQL, GitGuardian, pinned actions, second review | | |
| Secrets stopped before they are public | In place: GitHub's secret scanning and push protection are on since 26 December | [Settings](../SECURITY.md#repository-settings-owner-to-enable) | Done |
| Rules enforced by machine | In place: a ruleset on `main` since 26 December, nobody can go around it | [Delivery](../DELIVERY.md#switching-it-on) | Done |
| Outside penetration test | Missing | Before opening to everyone | 2 |

## Privacy

Relevant: Ghana's Data Protection Act 2012 (Act 843), and GDPR if people in Europe are served.

| Needed | State | Next step | Priority |
| --- | --- | --- | --- |
| Clear notice | In place, not reviewed by a lawyer (owner's choice, M-152) | One legal review ([R-11](../retrospective/RECOMMENDATIONS.md#r-11)) | 2 |
| See and take your data; delete it | Both exist, and a test finds no text left behind (M-177); the sign-in name and email go after 90 days | Check it on staging | 1 |
| Keep only what is needed | Partly: no rule for how long originals are kept (TD-52) | The owner's rule, then a job | 2 |
| Registration with Ghana's Data Protection Commission | UNKNOWN from this repository | The owner confirms | 1 |
| Agreements with suppliers that receive personal data | UNKNOWN | List them from [integrations](INTEGRATIONS.md#personal-data-where-it-goes) | 2 |

## Quality and accessibility

### WCAG 2.2, level AA

Partly. It is the project's own standard (M-136): focus, labels, 24-pixel targets and text sizes were worked on, and CI refuses new known faults. Automatic checks (axe), keyboard and enlarged pages run with the browser journeys on every pull request (M-213). **Not shown:** a [screen reader](../quality/SCREEN-READER-SESSION.md) and a cheap phone in a real person's hands (TD-07), and staff pages. No conformance is claimed. Priority 1: one session with a screen reader on join, post and buy.

### ISO/IEC 25010:2023 (what a good product is)

| Quality | Reading | Weakest point |
| --- | --- | --- |
| Does what is needed | Broad; much untested by people | TD-01 to TD-05 |
| Performance | Good in tests on a copy | TD-08 |
| Works with others | Clear contracts with partners | Changing partner fields |
| Easy to use | Strong effort, few outside people watched | TD-07 |
| Reliable | Safe retries, tested backups | One server |
| Secure | See above | Alerts, enforcement |
| Easy to change | Good tests, clear modules | Very large files (TD-40) |
| Adaptable | Settings and containers; hair assumed in places | TD-30 |
| Safe for people | Blocks, reports and moderation | Moderation staffing is not written down |

## Engineering

| Standard or practice | State | Evidence and gap | Priority |
| --- | --- | --- | --- |
| ISO/IEC/IEEE 12207 (life cycle) | Partly | Requirements, decisions, tests, releases and upkeep are written down. No formal process, and none is needed at this size | 3 |
| Twelve-Factor app | Mostly in place | Settings outside the code, one build for many environments, separate worker, logs as a stream. **Gap:** staging builds its own images, production uses CI's (TD-14) | 2 |
| Automated tests and CI | Partly | About 1,000 tests on each change with a real database step. 22 browser journeys, from finding a maker to buying, selling and staff work (M-176, M-196). **Gap:** none on staging after a release (TD-10) | 2 |
| Infrastructure as code | Partly | Containers, timers and scripts are here. DNS, firewall, the shared proxy and Cloudflare are set by hand | 3 |
| GitHub practice | Partly | Templates, code owners, contributing guide, security policy. **Gap:** protected `main` | 1 |
| Semantic versioning | Not used | An app that is always at its newest version is named by commit. Fine as it is | None |
| Conventional Commits | Not used | Plain sentences with a decision number. Fine as it is | None |
| SOLID, DRY, KISS | Mixed | One application and few layers keep it simple. Large services and several dialog versions do not | 3 |
| Licence | Missing (TD-72) | The code is public with no licence file, so nobody else has permission to reuse it. If that is what the owner wants, say it in the README | 2 |

## What to do first

1. Done 26 December: secret scanning, push protection and Dependabot alerts.
2. Done 26 December: the approval rules are enforced by GitHub ([DELIVERY.md](../DELIVERY.md#switching-it-on)).
3. Alerts that reach a person when a release or backup fails or the site is down.
4. Check on staging that deleted text is erased (M-177).
5. Signed-in checks with two people, one using a screen reader.

Look at this page again every three months, after a serious incident, and before opening to everyone. Sources: [OWASP Top 10:2025](https://owasp.org/Top10/2025/0x00_2025-Introduction/), [ISO/IEC 25010:2023](https://www.iso.org/standard/78176.html).
