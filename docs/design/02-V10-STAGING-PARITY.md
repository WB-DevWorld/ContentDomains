# Document 2 · v10 prototype vs staging parity report

12 December 2026 · Africa/Accra · Baseline: [v10 prototype audit](01-V10-PROTOTYPE-AUDIT.md) · Implementation under review: `https://staging.matlao.com`

> **Re-check, 12 December 2026, 23:15:** see [Document 6](06-V10-PARITY-RECHECK-2026-12-12.md). 60% of the 131 in-scope v10 capabilities are implemented, 17% are partial, 13% are missing and 11% are in other work.

> **Update, 12 December 2026, 22:40 (M-055):** the owner put every v10 page in scope, so the "Excluded" rows (Shop, Plans and Promote) are now in scope. `feat/v10-all-pages` adds People to follow, Find your people, Products and services, the editorial seed page, the look and maker addresses and `/views/`, and it matches v10 page-title typography. Shop and Plans arrive with billing PR 63 and Promote with its own PR. The counts below are the 17:55 baseline and have not been re-observed on staging.

## Answer

**No. Staging does not yet implement everything in v10 correctly and completely.** The shell, feed composition, Explore, Fields of inspiration and the brand are faithful or close. Post detail, Studio, Library, Activity, Community, Collections, Saved (as observed) and sharing are partial or missing. Shop, plans and promotion are deliberately off because commerce is not approved, so they are recorded as *intentionally excluded* rather than defects.

Of the 64 inventory items below: **18 exact match (28%)**, **13 functional match with visual deviation**, **4 visual match with functional deviation** (3 of them fixed in this work), **11 partial**, **8 missing**, **6 intentionally excluded**, **2 additional** and **2 unverified**. Further additions in staging that v10 does not have are listed separately. Counting only the 56 items that are in scope (not excluded or additional), 18 are exact (32%), 28 are present with differences (50%), 8 are missing (14%) and 2 are unverified.

## Method and evidence

| Source | What it shows | Limits |
| --- | --- | --- |
| Staging, signed in as Admin User (Ultra, admin) in the owner's Edge, 12 Dec 17:55–18:00 UTC | 14 pages read as text and accessibility names, computed styles, screenshots in [evidence/staging](evidence/staging) | Read only: nothing was liked, saved, posted or reported. One published post on staging. The browser window could not be resized, so staging was seen at 950px wide only. |
| Local build of the same `main` source (`febf1ff`) with a stand-in API | Responsive layout at 1440, 834 and 390, horizontal overflow, target sizes | Sample data only. Proves layout of the code, not staging data or server behaviour. |
| Source comparison | Stylesheet diffs (v10 file vs connected file), class names used but never defined, component structure | Source is not a journey. |
| Prototype | [Document 1](01-V10-PROTOTYPE-AUDIT.md) | Browser-local samples. |

Staging was running the `main` revision before PR #49 (Saved) and PR #50 (post detail). Both merged into `main` while this audit ran (18:00 and 18:04 UTC), so Saved and post detail are recorded as observed and flagged for a re-check after the automatic release. Source on the new `main` shows the post-detail tabs (Comments, Services) and the three related rails.

Status labels: **Exact** · **Functional match, visual deviation** (FV) · **Visual match, functional deviation** (VF) · **Partial** · **Missing** · **Excluded** (intentionally off by owner decision) · **Additional** · **Unverified**.

## Item-by-item comparison

### Global shell

| # | Item | Status | v10 | Staging | Impact and recommendation |
| --- | --- | --- | --- | --- | --- |
| 1 | Brand mark and wordmark | Exact | Plum `#5D2748` square, cream `#FFE4C6` strands | Same SVG, byte-identical to v7/v10; matches the supplied logo files pixel colours (`#5d2748`, `#ffe4c6`, wordmark `#2c222c`) | Keep. |
| 2 | Masthead layout, heights, destinations | Exact | Feed, Explore, Saved, Community; 74/66/58px | Same stylesheet (`v10-shell.css` is identical to `shell-social.css`, 0 changed lines) | Keep. |
| 3 | Search with `/` shortcut, phone expand | Exact | As audited | Same component logic | Keep. |
| 4 | Activity bell, Create pill | Exact | | Same | Keep. |
| 5 | Account menu | FV | Portrait, Switch account, preview note | Initials monogram, no Switch account (AccessLobby has one identity per session), adds Admin and Sign out | Correct adaptation. Add a portrait once profiles carry one. |
| 6 | Phone bottom bar | Exact | Five destinations | Same | Keep. |
| 7 | Skip link and focus ring | Exact | `#9b617c` 3px | Same `globals.css` | Keep. |
| 8 | Data saver | FV | Account switch + feed filter | Account switch; feed filter says "turn it on from your account menu" | Real smaller renditions exist (M-031). Fine. |

### Feed

| # | Item | Status | v10 | Staging | Impact and recommendation |
| --- | --- | --- | --- | --- | --- |
| 9 | Hidden page heading and list status | **VF → fixed** | "Matlao feed" and "Showing N posts." are screen-reader only (`.sf-sr`) | Visible on Feed, Explore, Saved and Community: `.sf-sr` was never ported, computed `position: static` | Visual noise at the top of the main screen. **Fixed in this work** (Document 5). |
| 10 | Tabs For you · Following · Surprise me | Exact | | Same | Keep. |
| 11 | Filters dialog | FV | Domain, person, chips, style, place, hashtag | Same fields, plus all 20 fields in Domain; style chips and Style select both shown with "do not filter posts" note; hashtag chips are fixed (`#updo #curls #knotless`) | Remove the duplicate style control until style classification exists; take hashtag chips from real data. |
| 12 | People row | FV → fixed | Post, five portraits, People | Initials (no portraits); with one real person the v10 `space-between` scattered the row across the column | **Fixed**: aligns left until the row is full. Portraits wait for profile portraits. |
| 13 | Post card header | FV | Portrait, name, place · date, Follow | Initials, name, place · date, Follow | Portraits are data, not design. |
| 14 | Media, carousel, counter, full-photo viewer | Exact (code) | | Same component; staging post has one photo, so carousel seen only locally | Keep. |
| 15 | "AI concept" badge | FV | Dark pill on the photo | Quiet "Made with AI" note (M-030 owner decision) | Intentional. |
| 16 | Voice-note pill | Partial | Real waveform bars | Plain progress track | Missing waveform pipeline. **Owned by "Get Matlao ready for real users"** (`feat/v10-waveform`). |
| 17 | Like, comment, share, save | VF | Comment opens a dialog in place | Comment count links to the post page | Leaves the feed. Recommend the v10 dialog once post detail lands. |
| 18 | ••• report or block on the card | **Missing** | Report and block from the card | No overflow button; report only on post detail; no block anywhere in the web app | Safety affordance missing from the main surface. Add after a block API exists. |
| 19 | Share panel (photo n of N, note into caption) | Partial | Panel with numbered photo picker and caption note | Native share sheet or clipboard with `?photo=` link | Works; the caption-note and photo picker are missing. |
| 20 | `@handle` before caption | FV | Handle | Display name | Handles exist in profiles (M-010) but are not in the post projection. |
| 21 | Collection, hashtag, "N services" links | Partial | All three | Collection shown; services link only where attachments exist | Verify with a post that has services. |
| 22 | Latest comment preview and Reply… | Exact | | Same, with reply target captured | Keep. |
| 23 | Conversations aside | Exact | | Same, real comments | Keep. |
| 24 | More to explore aside | Exact | | Same | Keep. |
| 25 | Shop rail after twelve posts | Excluded | | Off | Commerce not approved. |

### Post detail

| # | Item | Status | v10 | Staging | Impact and recommendation |
| --- | --- | --- | --- | --- | --- |
| 26 | Two-column composition | **Partial** (re-check: PR #50 merged) | Media left, Comments/Services panel right | One tall column: byline, media, narration, discussion, article, staff tools | Biggest visual gap on a core page. **Owned by the other thread** (`feat/v10-post-detail`). |
| 27 | Comments · Services tabs | Missing (re-check: in PR #50) | | Separate sections | Same owner. |
| 28 | Related rails (creator, similar, different) | Missing (re-check: in PR #50) | Three rails | None | Same owner; needs related-content API. |
| 29 | Report this post | FV | ••• menu | Text button and dialog with 12 reasons | Works; style differs. |
| 30 | Copy link | Additional | Share panel | "Copy link" text button in the header | Fine. |

### Explore, domains, collections, community, profiles

| # | Item | Status | v10 | Staging | Impact and recommendation |
| --- | --- | --- | --- | --- | --- |
| 31 | Explore heading, links, search, Filters | Exact | | Same layout; adds Rankings link | Keep. |
| 32 | Style chips | VF | Filter the grid | Shown with "Style classification is not available yet. These choices do not filter posts." | Honest, but a control that does nothing. Hide until classification ships. |
| 33 | Explore tiles | FV | Multi-photo mosaic for carousel posts, duration chip, AI concept | Single photo, duration chip, save | Mosaic for multi-photo posts missing. |
| 34 | Fields of inspiration | Exact | | Same hero, filters, search, 20 cards, shortlist | Keep. |
| 35 | Collections index | Partial | Album covers | Text cards (name, owner, count) | Use the cover grid from the profile portfolio. |
| 36 | Collection page | FV | Grid with save | Grid, owner privacy and removal tools | Good. |
| 37 | Community | Partial | "Curated accounts" with search, style filter, Follow, Show more | "People with published posts": name and count cards, no search, no Follow | Add Follow and search. Featured members **owned by the other thread**. |
| 38 | Discover people `/discover-people/`, `/makers/` | Excluded | | Routed to "unavailable" | Deliberate; Community covers it. |
| 39 | Public profile | Partial | Portrait, handle, bio, counts, collections | Initials or portrait, handle when saved, counts, collections grid | Portfolio composition matches; data sparse. Guest view unverified. |
| 40 | Own profile `/me/` | Partial | Same plus Add a bio, Add post | Same composition with Edit profile and Account settings | Close. "No public posts" next to settings link reads oddly; make it a muted line. |

### Personal and creation

| # | Item | Status | v10 | Staging | Impact and recommendation |
| --- | --- | --- | --- | --- | --- |
| 41 | Saved | Partial (re-check) | Tile grid, empty state | Observed: heading, plain sentence, visible "Showing 0 posts." PR #49 (merged during this audit) adds a v10 grid | Re-check on staging after the automatic release. |
| 42 | Studio steps 1–4 | **Missing** | Media → Narration → Details → Review | One long form with numbered sections 01–04 | **Owned by the other thread** (`feat/v10-studio-steps`). |
| 43 | Take a photo / Record a video | Missing | Camera capture | Upload from file or library | Same owner. |
| 44 | Optional public credit | Missing | No credit / This account / Someone else | Not present | Needs a credit contract (Document 4). |
| 45 | Library upload | Exact | | Same function, v10 upload panel | Keep. |
| 46 | Library search, type, show, date filters, folders, tags, archive | Missing | | None | **Owned by the other thread** (`feat/v10-library`). |
| 47 | Activity Updates and Enquiries | FV | Tabs | Tabs, real updates, Mark read | Notification text shows raw reason labels ("Other (explain in the note)"); write them for people. |
| 48 | Activity Reports tab | Missing | Report receipts | None | Members cannot see their report outcomes. |
| 49 | Offerings `/offerings/` | Partial | Visual media picker | Filename-based picker (Live audit F09) | Unverified in this pass. |
| 50 | Account chooser `/account/` | Excluded | Sample account picker | AccessLobby sign-in | Correct by M-016. |

### Commerce and staff

| # | Item | Status | Notes |
| --- | --- | --- | --- |
| 51 | Shop shelf | Excluded | Empty shelf "Nothing is listed for sale yet." Commerce off. |
| 52 | Plans | Excluded | Routed to unavailable. |
| 53 | Promote | Excluded | Routed to unavailable. |
| 54 | Staff preview `/admin/` | FV / Additional | Replaced by a real admin area (Overview, Users, Moderation, Editorial review, Articles, Keywords, AI and costs, Keys, Article writer), compact per M-041. |
| 55 | Editorial seed preview | Additional | Real curated accounts and seeding replace it. |

### Responsive, accessibility, states

| # | Item | Status | Evidence |
| --- | --- | --- | --- |
| 56 | No sideways scroll at 1440 / 834 / 390 | Exact | Local build: page width equals viewport on 15 routes at all three widths. |
| 57 | Phone feed composition | Exact (code) | Side-by-side at 390 matches apart from data ([evidence](evidence/after/after-people-m.jpg)). |
| 58 | Accessible names on controls | Exact | No unnamed control on 6 audited routes. |
| 59 | Target size ≥ 24px | Partial | Studio checkboxes 17×17 (label is clickable); inline text links 17–21px tall are WCAG-exempt. |
| 60 | Reduced motion | Exact | Every animated stylesheet has a `prefers-reduced-motion` rule (also M-044). |
| 61 | Loading, empty, error states | FV | v10 empty cards vs connected `ct-empty`/`ct-problem`/`ct-loading` — consistent within the connected app, different from v10 where pages were not ported. |
| 62 | Admin table styling | **VF → fixed** | Article writer Health table used undefined `ct-table`; now the compact admin table. |
| 63 | Keyboard journey through dialogs | Unverified | Not exercised on staging. |
| 64 | Screen reader journey, 200% zoom, real phones, weak network | Unverified | Needs manual testing (Chameleon). |

Unverified also covers: guest views of staging, a second account's view, posts with services, multi-photo posts, and enquiries.

## Additions in staging not in v10

Real AccessLobby sign-in and sign-in problem page · Continue session recovery · password check notice (M-045) · Admin area and tab bar (9 pages) · Moderation queue and panels · Editorial review queue · Curated accounts portal and banner · Organisation banner · Rankings page · Collection privacy and removal · Owner deletion · Staff article panel · "Made with AI" note · Copy link · Offering reviews · Place request. All are intentional and backed by decisions M-016 to M-046. None of them breaks v10's look; the admin area is denser by owner decision (M-041), which Chameleon lists as something to adapt per product rather than a universal default.

## Parity by dimension

| Dimension | Assessment |
| --- | --- |
| Pages and routes | 17 of v10's 24 routes have a connected equivalent (`/look/` → `/post/`, `/maker/` → `/profile/`, `/listings/` → `/offerings/`). The other 7 are replaced on purpose: the sample account chooser (AccessLobby), the editorial seed preview (curated accounts), discover people, makers, plans, promote and the prototype's own viewer. |
| Information architecture | Matches v10 navigation exactly. Post detail and Studio structure differ. |
| Components | Shell, feed card, explore tile, domains, narration player match. Share panel, report menu, waveform, related rails, stepped composer, library tools missing. |
| Visual design | Same tokens, fonts and stylesheets where ported (7 of 9 ported stylesheets identical or within 13 lines). Pages built before the port (Studio, Library, Activity, Community, Collections index, admin) use a second, older component layer (`ct-*`). |
| Behaviour | Real server state everywhere; prototype simulations correctly absent. |
| States | Loading, empty and error exist on every connected page, in the `ct-*` style. |
| Responsive | Same breakpoints; no overflow. Real-device testing outstanding. |
| Content | Sparse staging data hides portraits, handles, carousels and services. |
| Accessibility | Good names and focus; the `.sf-sr` defect exposed hidden text (fixed). Manual testing outstanding. |
| Technical | Faithful CSS ports; 25 class names used in components but defined nowhere (list in Document 4). |

## What is complete, different, missing, broken and improved

- **Complete:** brand, shell, navigation, search, feed tabs and cards, conversations aside, Explore layout, Fields of inspiration, library upload, narration player (apart from waveform), mobile bar, focus and reduced motion.
- **Implemented but different:** account menu, people row, AI label, Filters dialog, comments path, report control, profile, Activity, admin.
- **Missing:** post-detail layout and rails, stepped Studio, camera capture, credit, library organisation, waveform, report menu and block on cards, Reports tab, share panel details.
- **Broken (found and fixed here):** visible screen-reader text, unstyled admin health table, scattered people row.
- **Improved beyond v10:** honest "does not filter yet" notes, real moderation, privacy settings, password checks, compact admin.
- **Cannot yet be verified:** anything needing a second person, real phones, assistive technology or richer data.
