# Document 5 · Improvement and implementation log

Branch `fix/v10-design-foundations`, started on `main` `09c2753`, rebased onto `dfa6fd4`. Started 12 December 2026, 17:47 UTC.

## Problems discovered

| ID | Problem | Where found | Severity |
| --- | --- | --- | --- |
| P1 | "Matlao feed" heading and "Showing N posts." lines visible on Feed, Explore, Saved and Community | Staging (computed `position: static` on `.sf-sr`); source: class used in `Feed.tsx` and `post-pages.tsx`, never defined in the connected stylesheets | High: visual noise on the main screen, v10 deviation |
| P2 | Admin > Article writer Health table unstyled (`ct-table` undefined) | Staging screenshot; source | Medium (staff only) |
| P3 | Feed people row scattered across the column with few people (v10 `space-between` assumes five samples) | Staging screenshot; local build | Medium |
| P4 | No semantic tokens; literals everywhere | Stylesheet analysis | High for maintainability |
| P5–P20 | Missing or partial v10 items | [Parity report](02-V10-STAGING-PARITY.md) | See the plan below |

## Changes made

| Change | Files | Why it is better | Validation |
| --- | --- | --- | --- |
| Restored v10's `.sf-sr` visually hidden utility, byte-for-byte the v10 rule | `apps/web/src/app/globals.css` | Fixes P1: the heading stays for screen readers and disappears visually, as in v10 | Local build: computed `position: absolute`, 1×1px on Feed; Explore status line 1px wide ([after-feed-d](evidence/after/after-feed-d.jpg)) |
| Health table uses the compact admin table with a scroll wrapper and `scope="col"` headings | `features/connected/ArticleSettings.tsx` | Fixes P2; same table as Admin > Users; headers announced correctly | Local build: header on `--color-bg-subtle`, uppercase, bordered wrapper ([after-admin-health-d](evidence/after/after-admin-health-d.jpg)) |
| People row aligns left until it holds v10's seven items | `features/connected/connected.css` | Fixes P3 without touching the v10 stylesheet; full rows still look like v10 | Local build at 1440 and 390 ([after-people-m](evidence/after/after-people-m.jpg), [after-people-d](evidence/after/after-people-d.jpg)) |
| Added `tokens.css`: semantic colour, type, space, radius, elevation, motion and layout tokens pointing at the v10 primitives | `apps/web/src/app/tokens.css`, `app/layout.tsx` | Fixes the root of P4 without changing any pixel; gives one place to change a value | Typecheck, tests, build; no existing declaration overridden |
| Admin stylesheet uses tokens for field borders and table headers | `features/connected/admin.css` | First consumer of the tokens; same computed colours | Local build: header background `rgb(246, 244, 239)` as before |
| Five design documents and evidence screenshots | `docs/design/*` | Future work does not need to repeat the investigation | Reviewed against the evidence listed in each |

## Validation results

| Check | Result |
| --- | --- |
| `pnpm typecheck` (web) | Passed (before and after rebase) |
| `pnpm test` (web) | 68 passed on `febf1ff`; 69 after rebasing on `dfa6fd4`; 71 passed, 0 failed after merging `main` `2985b65` (stepped Studio and share lists) |
| `pnpm build` (web, `INTERNAL_API_ORIGIN` pointing at a local stand-in) | Passed, all routes built |
| Browser check (headless Chrome, local build, stand-in API) | Fixes visible as described at 1440 and 390; no horizontal overflow on 15 routes at 1440, 834, 390 |
| Staging | **Not deployed by this work.** Merging to `main` releases to staging automatically (M-038); merge only when the "Review and fix Matlao web app" thread is not testing on staging. After release, check Feed, Explore and Admin > Article writer on staging. |
| API tests | Not run: no API change |

## Not changed, and why

| Item | Reason |
| --- | --- |
| Post detail layout, stepped Studio, Library organisation, waveform, featured members, Saved, share lists | Owned by the "Get Matlao ready for real users" thread (`feat/v10-studio-steps`, `feat/v10-library`, `feat/v10-waveform`; Saved merged as PR #49 and post detail as PR #50 during this audit) |
| Sign-in, keys, AI key wording ("needs OPENAI_API_KEY on the server"), production | Owned by the "Review and fix Matlao web app" thread |
| Shop, plans, promotion | Commerce is off until the owner approves it |
| Report and block on feed cards | Needs a block API first (Document 4, A10) |
| Converging the two neutral families | Visible change; needs the owner's side-by-side approval |
| Migrating every literal to tokens | Large visual-risk refactor; do it file by file when each file is next edited |
| Style chips that do not filter | Removing a v10 control is a product choice; recommended, not done |

## Prioritised plan

**Critical (before real users)**
1. Confirm on staging the post detail from PR #50 (tabs, related rails) and Saved from PR #49.
2. Stepped Studio with camera capture (other thread).
3. Report and block from every post surface; block API.
4. Manual accessibility pass (keyboard, screen reader, 200% zoom) and real-phone check on staging, per Chameleon.

**High**
5. Library organisation (other thread); Activity Reports tab with report receipts.
6. Share panel with numbered photo choice and caption note.
7. Community: Follow and search on people cards; collections index as cover grid.
8. Hide style chips until style classification exists; take hashtag suggestions from data.
9. Member-facing notification wording (no raw reason codes); admin wording without environment variable names.
10. Add the undefined-class check to CI.

**Medium**
11. One dialog component; migrate `ct-dialog` and `ct-ex-dialog`.
12. Standard breakpoints; token migration of `connected.css` and `admin.css`.
13. Handles in the post author projection; portraits in the people row and account menu.
14. Split `features/connected` into pages, components, data and styles.

**Longer term**
15. Decide the single neutral family with the owner.
16. Optional public credit contract.
17. Split `content.service.ts`; client cache for social state.
18. Serve fields of inspiration from the API when a second field opens.

## Remaining verification

Guest and second-person views on staging, posts with services and multiple photos, enquiries, Saved after PR #49's release, keyboard and screen-reader journeys, real phones on weak networks.

## 12 December 2026, 22:40 · All v10 pages and v10 typography (M-055)

Branch `feat/v10-all-pages`. The owner asked for every v10 page on staging and for v10's typography to be replicated.

- **Typography:** the `--type-title-*` tokens and the matching rules in `connected.css`. These title sizes, weights and fonts were measured in a local build at 1440 px, and each matches the prototype's measured value:

  | Page | Font | Size and weight |
  | --- | --- | --- |
  | Activity | DM Sans | 49.6px / 750 |
  | Library | DM Sans | 51.2px / 700 |
  | Studio | DM Sans | 33.6px / 770 |
  | Explore and Saved | DM Sans | 36px / 760 |
  | Community, Collections, People to follow | Cormorant | 72px / 600 |
  | Products and services | Cormorant | 67.2px / 600 |
  | Find your people | DM Sans | 49.6px / 750 |

  Admin stays compact and uses DM Sans.
- **Pages:** these pages are new. People to follow and Find your people use the v10 markup with real people. Products and services opens the offerings page. The editorial seed preview opens the curated accounts page. The look and maker addresses redirect. `/views/` is the v10 preview harness.
- **Not yet built:** Promote (next PR) and Plans (billing PR 63).

## 13 December 2026 · Post page, popups and comments (M-080)

Branch `feat/v10-post-page-inline`. Compared the local build with the v10 prototype side by side at 390, 834 and 1440 px (stand-in API, same photos): post page, Services tab, Report or block open, photo viewer, feed filters, people filter, Explore filter. The post page now uses v10's carousel, action row with •••, comment threads, Services block and "Read the full explanation". Reports, enquiries and feed comments open in place. `v10-social.css` is back to an exact copy of the prototype; the v10 Services rules were ported into `v10-post-detail.css` unchanged.

## 13 December 2026 · Explore search bar and Filters button

Branch `feat/explore-search-v10`. Ported v10 `gallery.css` `.mx-header`, `.mx-toolbar`, `.mx-filter`, `.mx-categories` and `.mx-results` (with the 795 px and 610 px container rules) onto Explore's `ct-ex-*` classes in `v10-explore.css`. The search and clear buttons are icons, Filters has v10's icon and plum badge, and the header shows "Domains" on phones. Header links stay on one scrolling row on phones because Explore has a fifth link (Rankings) that v10 lacked. Compared at 320, 390, 834 and 1440 px with the prototype; the filter dialog was rechecked at 390 px.
