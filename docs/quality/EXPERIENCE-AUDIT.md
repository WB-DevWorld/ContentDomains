# Matlao Experience Audit

The living, central record required by the [Product Experience and Quality Standard](README.md) (M-136): every part of Matlao, its weaknesses, improvements, design decisions and outstanding quality requirements. Update it in the same pull request as the work. Close an entry only with evidence (a commit, a screenshot, a test or a dated staging check). Never delete an entry: mark it Fixed, Won't fix (with the owner's reason) or Superseded.

**Started:** 21 December 2026, from `main` `6855080`. **Basis so far:** a code-level pass with the new automated experience checks, plus the open findings of earlier dated records (13 December staging click-through, implementation status known issues). **Not yet done:** the first whole-product journey pass on production at phone and desktop width, a manual screen-reader pass, and a usability session with pilot members. Until then, the area scores below stay "Not scored": they are not assumed to be good.

## Area scorecard

Score each area 1 to 5 per dimension on the monthly pass (5 = meets the standard, 3 = works with friction, 1 = broken). Record the date and evidence. "2→4" means the score before and after a fix in the same pass. Columns: Interface, Experience, Journey, Function, Content, Accessibility, Performance, Trust, Responsive, Operations.

| Area | Interface | Experience | Journey | Function | Content | Access | Performance | Trust | Responsive | Operations | Last pass |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Join, invites and sign-in | 4 | 3 | 2→4 | 4 | 3 | 4 | 5 | 3 | 4 | — | 21 Dec, production signed out, partial |
| Feed and Featured | 4 | 3 | 2→4 | 4 | 2→4 | 4 | 5 | 4 | 3→4 | — | 21 Dec, production signed out (no posts yet), partial |
| Explore, search and Rankings | 4 | 4 | 3 | 4 | 4 | 4 | 5 | 4 | 4 | — | 21 Dec, production signed out (empty), partial |
| Post page, comments, report and block | — | — | — | — | — | — | — | — | — | — | Not scored |
| Studio, narration and Library | — | — | — | — | — | — | — | — | — | — | Not scored |
| Profiles, Community and People | 4 | 3 | 3 | 4 | 3 | 3 | 5 | 4 | 4 | — | 21 Dec, production signed out (empty), partial |
| Saved and collections | — | — | — | — | — | — | — | — | — | — | Not scored |
| Activity, notifications and enquiries | — | — | — | — | — | — | — | — | — | — | Not scored |
| Shop, bag and checkout | 4 | 3 | 3 | — | 3→4 | 4 | 5 | 4 | 4 | — | 21 Dec, production signed out, shop off; checkout not tried |
| Plans, billing and wallet | — | — | — | — | — | — | — | — | — | — | Not scored |
| Promote and Matlao Ads | — | — | — | — | — | — | — | — | — | — | Not scored |
| Bookings and services | — | — | — | — | — | — | — | — | — | — | Not scored |
| Insights and quick questions | — | — | — | — | — | — | — | — | — | — | Not scored |
| Account, settings and data | — | — | — | — | — | — | — | — | — | — | Not scored |
| Help, rules, terms and privacy | 4 | 4 | 2 | 4 | 1 | 4 | 5 | 1 | 4 | — | 21 Dec, production: drafts with OWNER TO CONFIRM, no contact address |
| Admin and moderation | — | — | — | — | — | — | — | — | — | — | Not scored |
| Install, offline and notifications | — | — | — | — | — | — | — | — | — | — | Not scored |
| Operations behind the service (support, staff steps, mail, monitoring) | — | — | — | — | — | — | — | — | — | — | Not scored |

## Register

Severity: S1 blocker, S2 major, S3 minor, S4 polish ([definitions](QUALITY-GATE.md#severity)). Status: Open, Re-check (found earlier, not yet confirmed on the current build), Fixed, Won't fix, Superseded.

### Fixed with the standard's adoption (21 December 2026, M-136)

| ID | Area | Dimension | Finding | Sev | Status and evidence |
| --- | --- | --- | --- | --- | --- |
| EA-001 | Many (Account, Activity, Library, Shop, Post, admin queues) | Function | 27 buttons had no `type`; inside a form a button without one submits it by accident (Shop checkout, Library search, Account delete confirmation, article editor). | S2 | Fixed: each states `type="button"`, the checkout button `type="submit"`. `check-experience.mjs` `button-type` 27 → 0. |
| EA-002 | Header search, Explore search, Rankings country picker | Accessibility | Keyboard focus was invisible or faint: the input's outline was removed and the wrapper only changed border colour (header, Explore) or nothing (picker search). | S2 | Fixed: focus ring with `--color-focus` on `.mn-search`, `.ct-ex-toolbar form` and `.rk-picker-search`. Ten other removed outlines checked and documented with `experience-ok` reasons (a wrapper or `::after` draws the ring, or a heading takes focus only to be announced). |
| EA-003 | Feed, post, shop, rankings, admin, social | Accessibility | 23 text styles sat between 0.66rem and 0.75rem (10.5–11.9px), under the M-043 legibility floor. | S3 | Fixed: raised to 0.75rem. Five smaller ones remain (EA-011). Insights chart labels 11px → 12px. |
| EA-004 | Promote | Content, simplicity | Members were shown algebra: "Spend = b × (I + 3C + 5Q), where b is…". | S2 | Fixed: plain words, "You pay GHS … each time your post is shown. A view that leads to a tap costs 4 times that…". |
| EA-005 | Library (camera fallback) | Accessibility | Hidden camera file input had no name. | S4 | Fixed: labelled. |

### Open

| ID | Area | Dimension | Finding | Sev | Status and evidence |
| --- | --- | --- | --- | --- | --- |
| EA-010 | Whole web app | Consistency | 502 hard-coded colours in stylesheets outside the token layer (design system weakness W1); two neutral families (W2). | S3 | Open. Ratchet in `experience-baseline.json`; replace with tokens page by page. |
| EA-011 | Older home/landing styles, social avatars | Accessibility | Five text styles under 0.75rem remain: `.category-overline` 0.66rem, `.hero-eyebrow` 0.6rem, `.image-category` 0.63rem, phone `.nav-item` 0.66rem (globals.css) and avatar initials 0.67rem (v10-social.css). | S3 | Open. The first three classes are not used by any component: remove them (EA-012). Check `.nav-item` and the avatar size visually before raising. |
| EA-012 | Web styles | Simplicity, performance | Unused legacy CSS in `globals.css` (for example `.hero-eyebrow`, `.image-category`, `.category-overline` have no users). | S4 | Open. Remove after a page-by-page visual check. |
| EA-013 | Help, rules, terms, privacy | Trust | Legal pages are drafts "not yet in force", with OWNER TO CONFIRM markers (terms 11, privacy 21, rules 5, help 2 in `docs/legal/matlao`). Production is live, invite-only. On matlao.com/help/ the contact line reads "Write to [OWNER TO CONFIRM: Matlao contact email]", so a member has no way to reach Matlao (checked 21 December). | S1 | Improved 21 Dec (M-137): Help now points to the in-app [Contact Matlao](/help/contact/) form (reference number, answers in Activity, Admin > Contact inbox) and names support@ and privacy@matlao.com. Still open: the owner confirms both addresses, the business name, address and phone (Act 772 s.47), and a lawyer reviews (M-069). |
| EA-014 | Profiles, posts | Consistency | Follow buttons keep separate state per surface and can disagree. | S2 | Re-check (implementation status, 11 December). |
| EA-015 | Library, profiles, people, collections | Function | Library lists only the newest 200 files; profiles, people and collections stop at 12, 20 and 40 items with no "more". | S2 | Re-check (implementation status, 11 December). |
| EA-016 | Admin | Operations | Staff have no route to approve third-party service attachments. | S3 | Re-check (implementation status, 11 December). |
| EA-017 | Community and People | Simplicity, navigation | `/community/` and `/makers/` are near-duplicate pages, and no header item is highlighted on `/makers/`. | S3 | Fixed 21 Dec: the owner chose one page called People. `/people/` replaces `/community/`, `/makers/` and `/discover-people/` (removed, not redirected: owner, nothing launched yet) and keeps every part of the three: name search, area, kind of account, style choices, follow count and Free tip, sponsored cards (unfiltered list only), Collections and Rankings links, "Done, back to my feed". Every link and menu now points at `/people/`. |
| EA-018 | Explore | Simplicity | Two clear controls side by side (× and "Clear search and filters"). | S4 | Open: both still in `Explore` source 21 December; keep one. |
| EA-019 | Join | Interface, first impression | `/join/` was unstyled on desktop, content against the left edge; it is the first page an invited person sees. | S2 | Fixed: styled and centred on production at 1024 and 375 px, 21 December. |
| EA-020 | Install card | Responsive | On phones the install card covered the post's like, comment and save row, and the "Added to bag" message. | S3 | Improved: on staging `17103ab` at 375 px the last content of a post scrolls clear of the card. Still open as S3: until dismissed, the card and the tab bar take about 140 px (17%) of a 812 px screen on every page; consider showing it once per session or only after a second visit. |
| EA-021 | Plans | Content, trust | On a higher plan, lower plans read as a new "Pay GHS …" purchase; only Free said "downgrade". | S2 | Re-check (click-through 13 December). |
| EA-022 | Services | Content | Service price and duration appeared only inside the description text. | S3 | Re-check (click-through 13 December). |
| EA-023 | Studio | Function, content | "2 of 4 chosen" shows a different number of tiles; country list showed "EH" instead of "Western Sahara"; unstyled Choose File button. | S3 | Re-check (click-through 13 December). |
| EA-024 | Admin | Interface | Notifications checkbox floating from its label; Keywords and Library filters with plain browser controls; Rankings filters plain; Limits table overflowing at ~950px; Admin App install says the bar is "at the top" when it is at the bottom. | S3 | Re-check (click-through 13 December). |
| EA-025 | Navigation | Consistency | Back links: own profile says "Explore", other profiles always "Back to feed" even from a post; Activity's Refresh moves between tabs. | S3 | Re-check (click-through 13 December). |
| EA-026 | Signed-out pages | Content | Signed out, comments still offer "Reply", and the public feed shows "A Max and Ultra benefit" under Featured members. | S3 | Re-check (click-through 13 December). |
| EA-027 | Staging operations | Operations | Every staging test account is curated, so seller and Promote journeys cannot be tried end to end; Enquiries failed for a test account. | S2 | Re-check (click-through 13 December). |
| EA-031 | Feed | Content, first impression | On an empty feed with no filter, a first visitor read "No posts in this view yet. Try another filter or return to the full feed." and "Browse all posts" reloaded the same empty view (matlao.com, signed out, 21 December; production has no posts yet). | S2 | Fixed (`fix/experience-audit-1`): the filter message shows only when a filter, person or tab narrows the feed; otherwise "The first looks are on their way" with "Share a look". Test `apps/web/tests/experience-audit.test.ts`. |
| EA-032 | Join and sign-in | Journey, trust | While Matlao is invite-only, every "Create an account" button (header, plans, saved, profile, account) sent people to AccessLobby to create an account, confirm their email and only then be told they need an invite. | S2 | Fixed (`fix/experience-audit-1`): `/api/auth/signup` without a code sends them to `/join/` (or the closed-country note) before any account is made. Test `apps/api/test/signup-invite-redirect.test.ts`. |
| EA-033 | Phone navigation | Responsive, discoverability | At 375 px the bottom bar's fifth item was cut ("Rankin…") under More, and worse at 360 px, a common Android width in Ghana. | S2 | Fixed (`fix/experience-audit-1`): items take a fifth of the bar (at least 56 px) and the edge fade is narrower; Feed, Explore, Create, Shop and Rankings fit whole at 360–390 px (checked by injecting the rule on production at 375 px). |
| EA-034 | Shop | Content | Visitors read system language: "Matlao products appear here once the shop is connected." | S3 | Fixed (`fix/experience-audit-1`): "More products are coming to the Matlao shop soon." |
| EA-035 | Shop | Simplicity | With the shop off and two partner products, visitors still get the full toolkit: shopping country (Ghana, Nigeria, United States), search, sort, source and stock filters. | S3 | Open: hide filters below a product threshold (for example fewer than 8 products). |
| EA-036 | Plans | Transparency, trust | Signed out, `/plans/` asks visitors to sign in instead of showing prices. | — | Closed 21 Dec: by design. Owner: "visitors are not supposed to see plan prices before joining. they can join for free." Also owner: Free members see only plans they can upgrade to; paid members also see Free so they can step down (fixed in `Membership.tsx`, comparison table included). |
| EA-037 | Staging operations | Reliability | Staging at `7ae3cb7` answered 500 on `GET /api/posts` and `/api/featured` (feed showed "This request could not be completed"), 21 December 15:35 UTC. | S1 | Fixed by PR 224; staging `17103ab` answers 200 (checked 15:58 UTC). |
| EA-028 | Security headers | Trust | The Content-Security-Policy is report-only; violations must be reviewed before enforcing. | S3 | Open (implementation status). |
| EA-029 | Whole product | Accessibility | No manual screen-reader, keyboard-only and 200% zoom pass recorded for the current build. | S2 | Open. First quarterly pass due. |
| EA-030 | Whole product | Evidence | No usability session with pilot members yet. | S2 | Open. Run with the first pilot areas. |
| EA-038 | Bookings (/book/, /bookings/, Admin › Bookings) | Fit | The new bookings styles used raw hex colours for status chips and fallbacks (17 findings). | S3 | Fixed before merge (PR 221, M-133): design tokens only (`--danger-*`, `--warning-*`, `--success-ink`, `--color-*`); `check-experience.mjs` 17 → 0 for bookings.css. |
| EA-039 | Bookings (/book/, /bookings/, Admin › Bookings) | Evidence | Pages are covered by API and web unit tests only; no browser pass at 390/834/1440 px, keyboard or screen-reader check, and no /api read counts on staging yet. | S2 | Open. Do with the first staging booking (simulated payment). |
| EA-040 | Shop (/shop/) | Accessibility | A product card's picture was a second link to the product; with no picture it was a link with no name. | S3 | Fixed 21 Dec: the picture link is skipped by keyboards and screen readers (the title link stays). |
| EA-041 | Feed, Promote, Plans, Studio, Account | Performance | Signed in, the first screen makes more `/api` reads than the M-111 target of about five: feed 8, Promote 9 to 10, Plans 8, Studio 7, Account 7 (staging, 21 Dec, counted with performance entries). | S3 | Fixed 21 Dec. Recounted by start time: two of the reads on every page are the shell's (`/api/install/settings`, once per full load, and `/api/invites`) and one on the feed is the counting beacon. Feed (4 page reads), Studio (5) and Account (4) already ran in one round after `/api/auth/me`. Promote ran a second round (sponsor spots waited for the page, and the receipt name was read twice) and Plans waited for the pilot offer: both now start every read with the page. Recounted on staging 21 Dec 18:3x UTC (c29b544): Promote 9 → 8 reads, 2 → 1 round after sign-in; Plans 8 reads with the pilot in the first round (the quote stays second because it needs the chosen plan). |
| EA-042 | Help, Terms, Privacy | Trust | The owner gave Matlao's address, WhatsApp (messages only), support@ and privacy@ (21 Dec); they replace the Lagos and email placeholders. | S1 | Fixed 21 Dec (part of EA-013). Registered business name (BPA CETECH GLOBAL LTD) and WhatsApp hours (9am to 4pm, Monday to Friday) added 21 Dec. Still open: lawyer review and the other marked legal items. |
| EA-043 | Post actions (Save, Like, Follow) | Journey | Chameleon kit finding M04 / ACT-09 (prototype, 21 Dec): a visitor who taps Save and signs in comes back to the top and nothing is saved. The connected app does the same: the Save link goes to sign-in with a return address but the save is not resumed. | S2 | Fixed 21 Dec (PR 230). Checked on staging 21 Dec 18:2x UTC, signed in: the feed scrolled back to the post and asked "Save this post?" with Save, Not now and Open the post; Not now cleared it. |
| EA-044 | Post photos | States | Chameleon kit finding M05 (prototype): a photo that fails to load leaves the browser's broken-image text over the badges and no way to retry. | S2 | Fixed 21 Dec (PR 230). Checked on staging 21 Dec 18:2x UTC: a feed photo forced to fail showed "This photo didn't load…" with Try again, and Try again loaded it. |
| EA-045 | Data Saver | Performance | Chameleon kit finding M06: Data Saver's savings were measured on file sizes, not real transfer on a Ghana phone. | S3 | Open: measure on a low-cost Android phone, cold and warm cache. |
| EA-046 | Shop pickup | Trust | Chameleon ACT-02 (P0, proposed): pickup must not be promised until a shop event proves the goods are set aside; acknowledgement, payment and preparation need separate wording. | S1 when pickup is switched on | Open: before shop pickup goes live (needs the owner's pickup rules). |
| EA-047 | Whole product | Evidence | Chameleon kit finding M03: the keyboard and layout pass so far is partial. Test Feed, Explore, Domains, Studio, Saved, Activity and Account at 320, 390, 834 and 1440 px, signed in, at 200% text and with a screen reader. | S2 | Open (joins EA-029). |
| EA-048 | Wallet, Promote, Ads | Journey | On staging with Paystack the wallet said "The payment service is not connected yet", so a member could not top up and could not buy Promote or Ads (M-142). | S1 | Fixed 21 Dec on `claude/project-thread-2ivm58` (Paystack top-ups; Promote points to the wallet); waits for the owner's merge, then a Paystack test top-up on staging. |
| EA-049 | Feed | Journey | Following someone or posting a comment from the feed refreshed it and dropped every post opened with "Show more posts": the member lost their place and had to load the pages again (code review, 21 Dec). | S2 | Fixed 21 Dec (branch `fix/web-safety-feed`): a follow or comment refreshes only the first page; loaded posts and their cursor stay, and so do the old first page's posts, so a re-ranked first page never pushes one out of reach; all cleared only for another viewer. Test `feed-page.test.ts`. Not yet tried by hand on staging. Known remainder (S4): a post opened from a later page keeps its old comment count until the feed is opened again; the card's own "Your comment is posted" message shows. |
| EA-050 | Whole web app | States, recovery | No page had an error screen: an error while a page rendered left Next.js's bare default ("Application error") with no way back and no report. | S2 | Fixed 21 Dec (branch `fix/web-safety-feed`): `app/error.tsx` (inside the shell) and `app/global-error.tsx` (own html and body) say "Something went wrong on this page.", offer Try again and Open the feed, and report the error through the browser error reporter (M-126: type, message, stack, page path). Tests in `error-reports.test.ts`. Not yet seen in a browser. |

## Design decisions recorded here

| Date | Decision | Source |
| --- | --- | --- |
| 21 Dec 2026 | The quality standard is permanent and sits above v10 (appearance) and Chameleon (behaviour) as the bar both must meet. | M-136 |
| 21 Dec 2026 | Automated experience checks run as a ratchet: no file may get worse; known findings are paid down. | M-136 |
| 21 Dec 2026 | Member-facing pricing is explained in words and currency, never formulas. | M-136, EA-004 |

## Passes

| Date | Scope | Result |
| --- | --- | --- |
| 21 Dec 2026 | Code-level pass with the experience checks | EA-001 to EA-005 fixed; baseline recorded |
| 21 Dec 2026 | Staging `17103ab` signed out at 375 px with sample data: feed, post, profile | No sideways scroll, unnamed controls or broken images; 4 to 7 `/api` reads per page. Feed date links are 17 px tall (meet WCAG 2.5.8 only through the spacing exception; S4). EA-020 improved, EA-037 fixed. Signed-in pass waits for an owner sign-in on staging. |
| 21 Dec 2026 | Staging signed in (staff admin account, Free plan) in the owner's Edge, 25 pages at 390 and 1440 px in same-origin frames: feed, explore, studio, activity, profile, account, saved, library, promote, bookings, offerings, wallet, insights, plans, shop, community, Contact Matlao, Admin home, Admin › Contact, editorial review, moderation, Admin › Questions, Ads, Bookings, Users. Then Contact Matlao end to end. | No sideways scroll, text under 12px, broken images or missing alt text on any page. Checkboxes are inside labels 32 to 42 px tall (pass). Community cover links are hidden duplicates (pass). Found EA-040 (fixed) and EA-041. Contact Matlao: a member message got reference MT-JP533T, appeared in Admin › Contact, the answer reached Activity › Updates and "Your messages". |
| 21 Dec 2026 | Production (matlao.com) signed out, 1024 and 375 px: feed, explore, rankings, shop, join, plans, help, studio, community, people, 404. Per page: sideways scroll, control names, target sizes, images, headings, text under 12px, placeholders, `/api` reads (3 to 6 per page, one round). | No sideways scroll, unnamed controls, missing alt text or broken images. Found EA-031 to EA-036; EA-019 confirmed fixed, EA-017 and EA-013 confirmed open. Staging signed-in journeys blocked (EA-037). |

## Next action

Signed-in staging pass done 21 Dec (Passes). Next: a seller-account pass (organisation with products and bookings) and a paid-plan pass, which the staff account cannot show; the manual keyboard, screen-reader and 200% zoom pass (EA-029); confirm or close every Re-check entry with a dated screenshot.
