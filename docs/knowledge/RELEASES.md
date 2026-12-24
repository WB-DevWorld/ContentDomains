# Releases to matlao.com

Every version members have been given. Staging takes each merge by itself and is not listed. Versions are named by commit; the repository has no tags. `https://matlao.com/api/health/ready` says which one is live.

| Released (UTC) | Commit | What it brought | Database |
| --- | --- | --- | --- |
| 18 December 2026, about 21:45 | [`e1b32e3`](https://github.com/WB-DevWorld/ContentDomains/commit/e1b32e3e) | matlao.com opens by invitation (M-121) | 68 migrations |
| 19 December 2026, 14:06 | [`84a21e7`](https://github.com/WB-DevWorld/ContentDomains/commit/84a21e79) | The return page after a shop payment ([PR 202](https://github.com/WB-DevWorld/ContentDomains/pull/202)). **Live now**, checked on 24 December at 10:25 | 68 migrations |

**Waiting.** `27e41a1`, 73 commits later and with 30 more migrations. It needs a signed-in check on staging and the owner's approval of that exact commit. The [launch status](https://github.com/WB-DevWorld/ContentDomains/issues/264) says where it stands.

**After a release** add a row here: the time, the commit, what members will notice in a sentence or two, and what was checked by whom. The full list of changes is the pull requests between two commits. How to release and go back: [runbook](../PRODUCTION-RUNBOOK.md#later-releases).
