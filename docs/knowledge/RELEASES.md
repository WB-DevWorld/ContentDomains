# Releases to matlao.com

Every version members have been given. Staging takes each merge by itself and is not listed. Versions are named by commit; the repository has no tags. `https://matlao.com/api/health/ready` says which one is live.

| Released (UTC) | Commit | What it brought | Database |
| --- | --- | --- | --- |
| 18 December 2026, about 21:45 | [`e1b32e3`](https://github.com/WB-DevWorld/ContentDomains/commit/e1b32e3e) | matlao.com opens by invitation (M-121) | 68 migrations |
| 19 December 2026, 14:06 | [`84a21e7`](https://github.com/WB-DevWorld/ContentDomains/commit/84a21e79) | The return page after a shop payment ([PR 202](https://github.com/WB-DevWorld/ContentDomains/pull/202)). Replaced on 24 December | 68 migrations |
| 24 December 2026, 13:23 | [`27e41a1`](https://github.com/WB-DevWorld/ContentDomains/commit/27e41a1f) | Everything merged since then up to [PR 281](https://github.com/WB-DevWorld/ContentDomains/pull/281): among others new shop pages, delivery choices, bookings, Promote in three steps, surveys and the policies. Released with payments off, so no order can be paid. Replaced on 27 December | 98 migrations |
| 27 December 2026, 20:32 | [`d4d79da`](https://github.com/WB-DevWorld/ContentDomains/commit/d4d79da6) | Staging's releases 1 to 6, up to [PR 344](https://github.com/WB-DevWorld/ContentDomains/pull/344): among others booking hours, everyday-word search, faster posting, public pages that open with their content, alerts, deletions that survive a restored backup, and an email address never shown as a name. Shop and payments stay closed. Replaced on 29 December | 113 migrations |
| 29 December 2026, 18:56 | [`753f9af`](https://github.com/WB-DevWorld/ContentDomains/commit/753f9af2) | matlao.com moves to servers of its own (M-217), with staging's releases 7 to 9, up to [PR 368](https://github.com/WB-DevWorld/ContentDomains/pull/368). About 3 minutes without saving. **Live now** | 122 migrations |

**Checked after the release of 27 December:** the health address answers `d4d79da`; signed out, the main pages open without errors; the interruption was about 5 seconds; a backup with the new script passed its restore test. **Not checked yet:** a sign-in, and the new staff pages.

**Checked after the release of 24 December:** the health address answers `27e41a1`; signed out, the main pages open and joining asks for an invitation code before the AccessLobby form (launch thread, 13:27). The owner signed in on matlao.com the same afternoon and it worked (15:46). **Not checked yet:** staying signed in there after 16 minutes with "Keep me signed in".

**Checked after the move of 29 December:** all tables equal to the last backup of the old server; the health address answers `753f9af`; the main pages open; the owner signed in, and uploaded a photo that was processed; the hourly backup runs. **Not checked yet:** a published post, a notice, a payment message.

**Not released yet.** What was merged after `753f9af` is on staging only. The [launch status](https://github.com/WB-DevWorld/ContentDomains/issues/264) says what comes next.

**After a release** add a row here: the time, the commit, what members will notice in a sentence or two, and what was checked by whom. The full list of changes is the pull requests between two commits. How to release and go back: [own servers, section 4](../PRODUCTION-SPLIT.md#4-release-and-going-back).
