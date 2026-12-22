# V10 social integration: repair and acceptance record

## Scope

Base source: `91adc5744d1db82a1a9d6e1e5376f2830460c002`.
The existing v10 reference remains unchanged. Its intended layout and interactions
determine the connected implementation; missing API capabilities must be built.
An existing API limitation is not permission to reduce the reference experience.

The base commit's [CI run 48584802174](https://github.com/WB-DevWorld/ContentDomains/actions/runs/48584802174)
failed in the Next.js production build. `FeedConversation` constructed a `message`
field but tested `value.body`. Besides the TypeScript error, that check prevented
inline comment submission. The later PostgreSQL, API smoke and container gates
did not run in that workflow.

## Repairs

| Issue | Result in the repaired source |
| --- | --- |
| Inline comments could not submit or build | Validate the actual message; fence requests to the initiating session; retain a request ID for an uncertain retry and create a new one after a confirmed submission. Refresh the comment preview. |
| Cursor could expose a never-published collection's name and owner | Establish owner/public visibility before pagination. A cursor does not grant access. |
| Removed or blocked posts trapped private bookmarks | Unsave deletes only the requesting account's own bookmark without requiring access to its former target. Saving still requires an accessible published post. |
| Delayed social writes could update a replacement viewer | Abort/fence writes and notifications to the initiating person, account, session epoch and target. Re-fetch viewer-specific public projections when authority changes. |
| Saved and collection screens stopped at their first page | Add cursor-based loading, retry, deduplication, announced result counts and stale-response rejection. A confirmed unsave removes its card. |
| Masthead authentication links lost the selected post/photo | Preserve pathname, query and anchor for Sign in and Create an account. |
| New social grants lacked direct runtime execution evidence | Extend real-PostgreSQL acceptance to insert, read, update and delete all four `0008` tables as `matlao_runtime`, rolling back every fixture. |

No migration, dependency, retained prototype, deployment secret, host or running
image was changed by this repair. Migration `0008_social.sql` is still the
unreleased additive migration introduced by the base source.

## Local validation performed

`pnpm verify` passed: API/web tests, API build, optimized Next.js production build
and both TypeScript checks. The web suite passed 108 tests. The API content
persistence suite passed all 22 tests, including the collection-visibility and
bookmark-removal regressions. `git diff --check` and the database acceptance
script syntax check passed.

An isolated Chromium exercise used the production-built web app, the actual Nest
content controller/services and a disposable PGlite database with all eight
migrations. Authentication and media responses were fixtures. This establishes
browser/API behavior, not AccessLobby, B2, restricted PostgreSQL-role or staging
acceptance.

Observed browser/API results:

- Saved loaded 20 then 23 items; unsaving removed the card and its owned row.
- A public collection loaded 12 then 23 published posts.
- Two deliberate inline comments with the same text produced distinct request
  IDs and two persisted comments; the preview refreshed.
- Changing from fixture person A to B caused a fresh viewer read. A's private
  saved state and delayed follow response did not enter B's screen.
- Guest authentication links preserved the post ID, selected photo query and
  comments anchor.
- The actual API refused unpublished collection metadata even with a cursor.
- All three feed modes remained available at 390, 900 and 1280 pixels.
- No browser errors were recorded.

This was targeted regression acceptance, not a complete v10 visual comparison.
The repaired commit `919bcee4add53fa641b317d4a379c419d30de9a1` later passed
[CI run 48592417802](https://github.com/WB-DevWorld/ContentDomains/actions/runs/48592417802):
93 API tests, 108 web tests, production builds and typechecks, real PostgreSQL
migrations and runtime grants, API smoke, and both container jobs. Publication
was skipped. That run is not a deployment and does not cover the continuation
below.

## Continuation after 919bcee

Ranked feeds no longer page by offset. A version-2 cursor is bound to the viewer,
mode, seed and filters. Its anchor is the last candidate considered for that page.
Discover score and Surprise draw are frozen when the cursor is issued. The next
page returns posts that still sort strictly after that key. Publication, block
and Following eligibility are checked again while the page is filled, so a post
that becomes ineligible is omitted without skipping the next eligible post.
A post published or newly boosted ahead of the anchor waits for a fresh first
page. An unfollow removes that account from an open Following continuation. A
newly followed account appears there only when its posts sort after the anchor.
An older offset cursor, another viewer, or a changed mode, seed or filter is
rejected. Removing an already returned post, including the anchor itself, does
not move the boundary. Client deduplication remains and is not the skip fix.

A lost like, save or follow response is not repeated and is not shown as success.
The client reads the post or public profile and applies that result only for the
same person, account and session. A read that arrives after navigation, a newer
action, or a different person, account or session is ignored. If the read fails
while that attempt is still current, the control returns to its previous state
and says the outcome could not be confirmed. A confirmed post-page comment asks
the post to reload, so its comment count follows the saved discussion.

A For you post that was already returned can fall behind the frozen anchor when
its author is unfollowed. That page may contain it once. The following cursor
does not return it again, and the feed hides the repeated card. Removing,
blocking or unfollowing a candidate while a page is filled omits that candidate
and still returns the next eligible post. The eligible post after that one stays
on the following page.

Continuation source: `e48a062e7e2efcade116259f3b187f3f0e734a5a`, recorded by
`72dcb455ba2f185f6f581c9449508b80eed8466d`. The focused review is
`93915bba0789ccd864d8064662400b7ddfe06d6e`. Local checks before that review:
API suite 94 passing and web suite 109 passing. A disposable local PostgreSQL
database and two fixture identities exercised the connected feed. That check is
not AccessLobby, B2, staging or the reviewed Hair post.

## Remaining issues and parity work

- Qualified source `93915bba0789ccd864d8064662400b7ddfe06d6e` passed
  [CI run 48603883773](https://github.com/WB-DevWorld/ContentDomains/actions/runs/48603883773).
  CI 48592417802 covers only `919bcee` and does not qualify this release.
- Desktop, tablet and phone comparison against the v10 reference, with equivalent
  content and states, has not been recorded for the connected screens.
- Style classification, interest ranking/diversity, portraits/handles, waveform
  data, actual smaller-image delivery, full profile/post/domain experiences and
  account-persisted domain preferences remain incomplete.
- The Free follow rule still needs complete disappearance/grace-expiry acceptance
  and a usable way to manage existing follows. No fake follows or paid-plan
  changes may be used to qualify real accounts.
- Featured rotation, official commerce, merchandising and additional publishing
  domains remain unfinished. An empty shop route is not working commerce.

No screen is declared v10-complete by this repair. Continue building the required
backend and frontend behavior together, with explicit evidence for each screen.

## Release boundary and next operator task

This section records the 10 December social release. The setup record now has
the later repair release. At the time of this section, protected staging was
running source
`93915bba0789ccd864d8064662400b7ddfe06d6e`. API and worker use
`<local-registry>/matlao-api@sha256:fef982aeb332cb42c7581a6db2108e4a9f759f0c6b469176acbfbe905a988d41`.
Web uses
`<local-registry>/matlao-web@sha256:fdc6216e17d17b88e04fd1db3c810abb3030d7fbbbbfe425a705ccc90530e53a`.
Migration `0008_social.sql` is applied
(`52ecbc929fd04392eae7f38274ef4bad609283637f84f4373112e8b2e55b580b`); the first
seven checksums are unchanged. Renewal remains false. The existing Hair post,
Osu place, collection and four media rows were preserved. See the setup record
for the rollback pair and the pre-change dump. Do not restore that dump over
the live database.

Guest checks on 10 December 2026 saw the existing Hair post in For you and
Surprise me, an empty Following feed, the real 1122×1402 image, the 2:18 public
narration, and the post page. A guest Like opened AccessLobby and wrote no
social row. Saved asked the guest to sign in. There is only one published post,
so another page was not available.

Member likes, private saves, comments, follow refusal, account continuity and
a second verified AccessLobby person were not run. Do not share the first
login, broaden Access, invent follows or change a real plan. Self-service
signup remains separate. Production has not been qualified or changed. No
screen is v10-complete because this social release is running.
