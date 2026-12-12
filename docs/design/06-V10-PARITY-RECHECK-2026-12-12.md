# Document 6 · v10 parity re-check, 12 December 2026 (23:00 Accra)

**Baseline:** the v10 prototype source in `references/prototypes/v10/src`.
**Under review:** `main` at `02e1968` (includes PRs 56, 65 and 67), and staging.matlao.com, observed between 23:05 and 23:15 UTC while signed in as the staff test account.

This document supersedes the counts in [Document 2](02-V10-STAGING-PARITY.md), which was taken at 17:55. Since then, Saved, post detail, Studio, Library, waveform, Featured members, share lists, the remaining v10 pages, v10 title typography and Data Saver have reached main.

## Method

1. **Code inventory.** Every prototype feature module and route was read, giving 145 capabilities and rules. Each was traced to the connected web app (`apps/web/src/features/connected`) and the API (`apps/api/src`), with file evidence.
2. **Owner rules.** The Matlao documents in the project files were read: the v10 design review, the v10 live audit, the 8 December product and commercial design, the handoff, the blueprint chat owner turns and the voice brief. That gave 55 rules, each checked against `DECISIONS_LOG.md` and the code.
3. **Staging in a browser.** All 23 v10 routes were loaded on staging. For each, the title font, size and weight were recorded. 14 main routes were checked for horizontal overflow at 390 and 834 px.

Code tracing is evidence of capability. It is not proof of behaviour. Items marked "implemented" were not all exercised end to end on staging. Staging holds very little content (one account with published posts), so many visual states could not be compared with the prototype's sample data.

## Answer

**No. Staging is not yet at full v10 parity.**

| Measure | Result |
|---|---|
| Prototype capabilities and rules inventoried | 145 |
| Not applicable (the prototype simulates something the real app replaces, such as the account chooser, device-only publishing or the update prompt) | 11 |
| Not in the prototype (main only) | 3 |
| **In scope** | **131** |
| Implemented | 78 (60%) |
| Partial | 22 (17%) |
| Missing | 17 (13%) |
| In other work, not merged or not built (Plans, Shop, Promote and its ledger, delivery and attribution panels) | 14 (11%) |
| v10 routes present on staging | 21 of 23 (`/plans/` and `/promote/` open the unavailable page) |
| Page titles matching v10's measured font, size and weight | All 14 pages measured (Explore and Saved 36px/760; Activity and Find your people 49.6/750; Library 51.2/700; Studio 33.6/770; Community, Collections and People 72/600; Products and services 67.2/600) |
| Horizontal overflow at 390 and 834 px | None on 14 routes. The admin tab bar and the Explore chip row scroll sideways by design |

## Missing (17)

| # | Area | v10 capability | v10 evidence | Main today | Recommended correction |
|---|---|---|---|---|---|
| 15, 68 | Feed, Explore | Style chips filter the feed and grid | `feed/Feed.tsx:545-585`, `discovery/Gallery.tsx:231` | Disabled with "Style classification is not available yet" | Add style classification to posts (staff tag, then AI), then switch the chips on |
| 46 | Comments | Remove your own comment | `social/SocialActions.tsx:325-338` | No member delete route | `DELETE /comments/:id` for the author, keeping a placeholder when there are replies |
| 47 | Comments | Report a comment | `SocialActions.tsx:318-324` | Reports cover posts and attachments only | Extend reports to comments, with a staff queue entry |
| 52 | Safety | Report and block from the feed card menu | `SocialActions.tsx:714` | Post page only | Add a card "More" menu with Report and Block |
| 58 | Activity | Reports tab with receipts, status and appeal | `app/activity/page.tsx:297-320` | Activity has Updates and Enquiries only | Reports tab listing the member's reports and outcomes, with an appeal |
| 62 | Activity | Close an enquiry | `activity/page.tsx:247` | The server honours 'closed', but there is no route or button | `POST /enquiries/:id/close` and a button |
| 66 | Explore | Search by @handle | `discovery/Gallery.tsx:51-55` | Searches display names only | Match handles in `/search` |
| 70 | Explore | Multi-photo mosaic tile | Gallery tiles | Single image | Port the mosaic tile |
| 76 | Post | Services: filter by area, plus "other providers in your area" | `look/Services.tsx:195-300` | Not found | Area filter on the Services tab |
| 83 | Studio | Take a photo or record a video in the app | `studio/CameraCapture.tsx` | Upload only | Camera capture with `getUserMedia`, falling back to the file picker |
| 84 | Studio | Record the narration in the app | `studio/Studio.tsx:124-210` | Upload only | MediaRecorder recording with a 60 s / 30 s progress bar. This matters most: narration is required |
| 89 | Studio | Optional public credit (no credit, this account, someone else) | `studio/StylingCreditField.tsx` | Not found | Credit field on posts |
| 93 | Studio | Use my location to find the nearby neighbourhood | `studio/UseMyLocation.tsx` | Not found | Geolocation lookup against approved places |
| 101 | Library | Private folders and tags | `studio/FileOrganization.tsx` | Not found | Folders and tags on media |
| 106 | Listings | Hair category on an offering | `listings/Listings.tsx:206` | Not found | Category field |
| 108 | Listings | Edit an offering | `Listings.tsx:168` | No PATCH route | `PATCH /offerings/:id` and an edit form |
| — | Owner rule | The creator's own service stays pinned and sticky in the services list (voice brief) | Owner, about 7 Dec | Not found | Pin the owner's own offering first |

## Partial (22)

| # | Area | What is there | What is missing |
|---|---|---|---|
| 9 | PWA | Offline page | In-app offline banner |
| 12 | Feed | For you ranks follows | Interests and saved-style weighting |
| 29 | Card | "Made with AI" on the post page | On feed tiles (M-030 chose the post page; keep it, but record the deviation) |
| 32 | Card | Service chip links to post#services | Opening in place, with a count |
| 37 | Share | Native share or copy link | Photo picker, note and copy with caption |
| 45 | Comments | 3,000-character limit | v10 uses 500 (decide which to keep) |
| 50 | Sign-in return | Returns to the page | Reopening the comment or enquiry composer |
| 53 | Safety | Block API and server-side effects | Any web screen: block, unblock, block list |
| 55 | Safety | Reporting third-party offerings | Reporting any offering |
| 90 | Studio | Choose or create a collection | Default "Inspiration" collection |
| 91 | Studio | Hair domain fixed | Domain selector (only Hair open) |
| 97 | Studio | Review summary | Preview card that looks like the post |
| 98 | Rule | 10 videos a month for Free to Plus | Pro 30, Max 80, Ultra 160, and the counter (approved by M-050) |
| 103 | Library | "In a post" filter | Which post or offering uses each file |
| 105 | Listings | One operating area | Several neighbourhoods |
| 111, 112 | Attachments | The server rules for third-party services and the creator opt-out | Any web screen for either |
| 120 | Profile | Header and collections | Shortcuts to Find accounts, Activity, Listings and Community. No link to /discover-people/ or /makers/ anywhere |
| 121 | Community | People list | Follow buttons and filters |
| 123 | Find your people | Interest chips for the visit | Saved interests and ranking use |
| 131 | Articles | Status line and notification | Writing-progress panel |
| 139 | Staff | Moderator, editorial, admin | Campaign, finance and shop roles |

## In other work (14)

These are not merged or not built:
- **PRs 63 and 66 (billing thread):** Plans page, plan explainer, Shop catalogue, cart and checkout, the feed shop rail, shop search results, delivery quote and refund rules, shop market settings, and Shop in the account menu.
- **Promote, not built:** campaign builder, posting-account permission, ledger and beneficiaries, delivery panel, attribution lab, and sponsored Explore results. Reserved: decision M-058, migration 0037.

## Owner rules not yet in code (from the project files)

- **Plans and money:**
  - Plan-specific narration maximums (2/2/2/3/5/5 minutes).
  - Per-plan storage, article, product and seat allowances.
  - Admin-editable limits for every plan rule. Today only Featured is editable.
  - The renewal reminder and downgrade lifecycle (M-017).
  - Paid promotion with the creator opt-out.
- **Editing:** WYSIWYG editors for extra context and article edits. Both are plain text boxes today.
- **Places and onboarding:** publishing with a provisional locality, and optional onboarding for interests and suggested follows.
- **Navigation and shop strips:** the transparent category strip above the bottom bar, and the shop strip after every 12 posts.

## Also observed on staging

- `/community/editorial/` tells the staff test account "This page isn't available for your account". That account lacks the curated-account management role, so this is correct role behaviour. It is not a defect.
- `/look/<id>/` and `/maker/<id>/` redirect to the post and profile pages. An unknown id shows "must be a valid identifier", which is clear but technical wording.
- Decision ids M-052 and M-056 to M-058 are cited on main but recorded only in unmerged PR 63 and the Promote work. They are not missing; they land when those merge.

## Main-only additions (not in v10)

Kept on purpose:
- sign out of Matlao or of all apps
- the install offer (M-053)
- resumable uploads
- privacy settings for each file, post and collection, with share lists (M-037, M-047)
- public rankings
- offering reviews (M-026)
- the full staff admin
