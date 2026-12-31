# Risks

What could seriously hurt Matlao, and what we do about it. 24 December 2026. The judgement of chance and harm is ours (INFERRED). Faults already found are in [known issues](../retrospective/KNOWN_ISSUES_AND_TECHNICAL_DEBT.md) and are only linked here.

| ID | Risk | Chance | Harm | What protects us today | What is still needed | Whose |
| --- | --- | --- | --- | --- | --- | --- |
| K-01 | Money goes wrong on the first real orders | Medium | High | Payment read back from the provider; test and live kept apart; everything off until opened | A full practice order, a rejected payment and a refund (TD-01 to TD-03) | Owner, launch thread |
| K-02 | Everything depends on one person for approvals, keys, accounts and knowledge | High | High | This knowledge base; written decisions | A second trusted person with sealed access, and a list of who may do what if the owner cannot be reached | Owner |
| K-03 | The server stops or is lost | Low | High | Encrypted backups elsewhere every hour, restored nightly as a test | The rebuild on one server is scripted and practised with made-up data. The one of matlao.com's three servers is [by hand](INCIDENT_AND_RECOVERY.md#rebuilding-matlaocom-on-its-split-servers) and was never practised: practise it. Also practise the first with a real backup on an empty server, with one command (TD-73) | Operator |
| K-04 | Uploaded originals are lost | Low | High | Kept at a storage provider, separate from the server | They are **not** in our backups. The second copy is built and one command switches it on; it waits for the owner's bucket and key (TD-70) | Owner, operator |
| K-05 | A failure goes unseen | High | Medium | Health addresses, logs, optional alerts | Alerts are built, and the two sites check each other every minute; name who hears them and send a test (TD-13) | Owner, operator |
| K-06 | An agent merges or releases something it should not | Medium | High | Written rules, second review, typed approval for production, enforced on `main` by GitHub since 26 December | Someone with write access can still write a false answer ([delivery](../DELIVERY.md)) | Owner |
| K-07 | A key or private detail is made public here | Medium | High | Rules, GitGuardian, the documents check | Secret scanning and push protection are on since 26 December; act as if old history is known (TD-50) | Owner |
| K-08 | A partner is slow, down or changes its answers | High | Medium | Time limits, last good answer, switches | Contracts tested against the real systems before each launch step | Each team |
| K-09 | Harmful posts, or misuse of private messages | Medium | High | Reports, blocks, limits, moderation, invitations only | Named people and answer times for moderation before opening wider | Owner |
| K-10 | A legal or tax problem: returns, credit in the wallet, sellers' money, personal data | Medium | High | Published policies; closed credit with no paying out | One legal review; the owner confirms registration for data protection | Owner |
| K-11 | People do not come, or do not return | Medium | High | Invitations by area | Watch real people and measure answers to enquiries ([R-09](../retrospective/RECOMMENDATIONS.md#r-09)) | Owner |
| K-12 | AI writes something untrue, or costs too much | Medium | Medium | Written only from what was said; budgets; switches; marked as AI | A sample read each month | Staff |
| K-13 | Too much is built and too little is proven | High | Medium | New features are off by default | Prove one income feature before the next ([R-12](../retrospective/RECOMMENDATIONS.md#r-12)) | Owner |
| K-14 | The notes grow until nobody reads them | High | Medium | The index, one home for each fact | Shorten the status page (R-05) | Lessons thread |
| K-15 | Work on another project disturbs Matlao, or the reverse | Low | High | matlao.com has servers of its own since 29 December. Only the management (Dokploy, the provider's account) is shared; staging still shares a server | Change only Matlao's own parts (L-24) | Operator |

**Keeping it true.** Add a risk when someone sees one. Change the row when the protection changes. When a risk happens, write what happened in the history and a lesson. The whole list is read every three months ([rhythm](../../DOCUMENTATION_MAINTENANCE.md#on-a-rhythm)).
