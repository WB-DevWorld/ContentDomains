# Matlao admin doctrine

Decision M-101, 13 December 2026. It applies to every page staff use to run Matlao: `/admin/*`, `/review-queue/`, `/moderation/` and `/curated-accounts/`. Read it before adding or changing an admin page. It sits beside the [design system](03-DESIGN-SYSTEM.md), which still sets tokens, type and components.

## Why we have one

The admin grew one tab per feature. By 13 December it had 21 tabs in a single sideways row, and the Overview listed only 9 of them. Nobody could see the whole tool at once, and nothing showed what needed doing. This doctrine stops that from happening again.

## Mindset

The admin is the back office of a social product for real people in Ghana. A moderator works through reports, an admin sets prices, and the owner checks the money. Each of them is an expert who comes back every day. Respect their time, and respect the members whose posts, money and privacy they are handling.

**What staff do first is decide.** Decisions such as reports, reviews, appeals and payments come first. Settings come second, and reference pages come last.

**Every action has a person behind it, and a person on the receiving end.** Show who changed what, ask for a reason when a member is affected, and keep it in the audit log.

**Calm, dense and exact.** This is a work tool, so we show more per screen than member pages do. Every element still has to earn its place.

## Principles

1. **Start from the job, not from the database.** Pages are named after what staff do, such as "Editorial review", "Plans" or "Limits", not after tables or modules. Group pages by job. (GOV.UK admin principle 2, "start with needs".)
2. **Lead with work.** The Overview opens with what is waiting for a decision, with counts that link straight to each queue. Queue links in the navigation carry the same counts. When nothing is waiting, say "All clear" in plain words.
3. **One list of pages.** Every admin page is declared once in `apps/web/src/features/connected/admin-sections.ts`, with its group, label, one-sentence description and the roles that can see it. The navigation and the Overview both read that list. Never hand-write a second list of links.
4. **Few groups, short labels.** Use no more than seven groups, and a group needs at least two pages to justify itself. Labels are short nouns, at most 26 characters (Shopify and NN/g both advise seven or fewer top-level items and short noun labels). Descriptions are one sentence that ends in a full stop.
5. **Show the whole map on wide screens.** At 1100 px and wider, a sticky sidebar shows every group at once. Narrower screens show where you are, the pages next to it, and an "All admin pages" panel one tap away. Do not go back to one long sideways row.
6. **More than one thing per page, but one purpose per page.** Put related settings, history and actions on one page so staff don't have to hop between pages. Don't mix two jobs on one page. Give a new job its own page in the right group instead of adding another tab.
7. **Consolidate by merging pages, not by hiding them.** Before you add a page, check whether it belongs as a section of an existing one. Merge pages only when they serve the same person doing the same job. Moving content must never break an existing URL: redirect the old one.
8. **Roles decide visibility, and the server decides authority.** A link shows only to roles that can use it. The API checks the role again on every request. Hiding a link is a convenience, never a security measure.
9. **Make risky actions safe.** Anything that affects money, access, members' content or many records at once asks for a recent password where the API requires one, previews what will change, and needs a reason when a member is affected. It says what happened afterwards and is recorded under the staff member's name. Prefer reversible actions such as hide, suspend or set aside over deletion.
10. **Plain words and exact numbers.** Use the same names as the member app. Give amounts with their currency, dates in Accra time (UTC+0) and counts as figures. Never show a member a staff-only number, and never show staff a private narration, transcript or extra context unless the job requires it.
11. **Every state is designed.** Each page has a loading state with a verb ("Opening limits…"), an empty state that says why it is empty and what to do, an error state with Try again and Get help (`Problem`), and a success message that says what changed.
12. **Fast for experts.** Keep pages keyboard reachable with visible focus. Keep URLs stable and linkable. Filters live in the URL where practical. Tables have sticky headers once they scroll and support bulk actions only with a count and confirmation. A "jump to page" search can come later, reading the same list as the navigation.
13. **Same look as Matlao, set denser.** Use v10 tokens and type (`tokens.css`) with the admin density in `admin.css`. Section labels are small uppercase, counts use tabular figures, and the only accent is plum. There are no decorative illustrations on admin pages.
14. **Phones are supported, not an afterthought.** Every page works at 390 px. Wide tables scroll inside their own box, never the page, and touch targets are at least 44 px.

## Groups (13 December 2026)

| Group | Pages | Who |
| --- | --- | --- |
| Review and safety | Editorial review, Moderation, Contact | Moderators and admins; shop staff see Contact with messages about shop orders and bookings only (M-215) |
| People | Users, Insights, Search to visit, Invites, Curated accounts | Admins; account managers see Curated accounts |
| Money | Plans, Shop, Wallet, Promotions, Revenue | Admins; moderators see Promotions |
| Content | Articles, Keywords and rankings, Featured members, Content domains, Places | Moderators and admins |
| App | Install and notifications (tabs: App install, Notifications), Limits | Moderators read, admins change |
| AI and system | AI (tabs: Features and costs, Automatic articles, Keys), Test data | Admins |

Overview sits above the groups. Its counts come from `GET /api/admin/summary`, which is staff only and returns counts, never content. Safety messages stand first there and in Contact, whatever the member's plan (M-215).

## Checklist for a new or changed admin page

- [ ] It is added to `admin-sections.ts` in the right group, with a noun label and a one-sentence description, and the `apps/web/tests/admin-sections.test.ts` path list is updated.
- [ ] Its route is covered by `ADMIN_PATHS`, so the navigation shows.
- [ ] The API checks the role on every endpoint. The link's `show` rule matches the API.
- [ ] A queue adds its count to `/api/admin/summary` and links from the Overview.
- [ ] Risky actions follow principle 9, and changes are audited.
- [ ] Loading, empty, error and success states exist (principle 11).
- [ ] It works at 390, 834 and 1440 px.
- [ ] `IMPLEMENTATION_STATUS.md` is updated. A new rule gets a decision entry.

## Work that goes through steps (M-185)

A queue whose items pass through several steps gets a page for each item. `AdminShopOrder.tsx` is the pattern: the way by name with the current step, one main action with what it does written beside it, a receipt after it, the next item that waits, what happened and who did it, and a way back that keeps the list, its search and the row. Work that is done in another system is named, with a link to it. The server decides which task an item has, once, for the Overview, the menu, the list and the page.

## Combined pages

A combined page (`AdminHub.tsx`) has one title and a tab for each part. Each tab keeps its own URL, so links and bookmarks still work. The part pages render with `embedded`, which replaces their page title with their one-paragraph explanation. To add a tab, add it to `ADMIN_HUBS`, wrap the route in `<AdminHub>`, and list the path under `also` in `admin-sections.ts`.

- **AI** (14 December 2026): Features and costs, Automatic articles and Keys. The automatic-articles switch moved from Keys to Automatic articles (`AutoArticlesSwitch.tsx`), next to the writer it controls.
- **Shop** (26 December 2026, M-185): Orders, What members ask for, Hidden products and, for admins, Settings.
- **Install and notifications** (14 December 2026): App install and Notifications. Both are about how Matlao reaches members' devices.

Next candidate, not done: **Plans + Featured members settings.** Featured is a plan benefit (M-050), so its allowance settings could live with plan allowances. The list of members staff choose to feature would stay in Content. Check with the owners of those pages first.

Sources consulted: GOV.UK "Design principles for admin interfaces" (2015), Nielsen Norman Group's 10 usability heuristics applied to complex applications, Shopify app navigation guidelines (seven or fewer items, noun labels, one purpose per page), and Retool's guidance on admin portals (role-limited access, audit logs, workflow-shaped pages).
