# Document 1 · Matlao v10 prototype audit

12 December 2026 · Africa/Accra (UTC+0) · Reference: `references/prototypes/v10` (package 0.10.0, archive SHA256 `10492fce…c91c5`)

This is the inventory of what the v10 prototype actually does when run, used as the baseline for the [parity report](02-V10-STAGING-PARITY.md). Read it with the [design system](03-DESIGN-SYSTEM.md).

## How the prototype was run

| Item | Value |
| --- | --- |
| Source | An untouched copy of `references/prototypes/v10`, built outside the repository |
| Runtime | Node 24.24.0, pnpm 11.19.0 (prototype lockfile, frozen install) |
| Build | `pnpm build`: Next 16.4.6 static export, 42 pages, TypeScript passed, offline worker generated |
| Served | `out/` on a local static server |
| Browser | Headless Chrome through Playwright 1.63 |
| Viewports | 1440×900 (desktop), 834×1112 (tablet), 390×844 (phone) |
| Accounts | Guest, and the prototype's own preview account "Sena Addo" (Personal · Free), selected by its session key |
| Captured | 26 routes × 3 widths (text, headings, controls, fields, computed styles, console errors, page width) and 26 interaction states |

Evidence: screenshots in [evidence/prototype](evidence/prototype) (`<route>-1440.jpg`, `<route>-390.jpg`, `state-*.jpg`). No route produced a console error except the developer viewer `/views/` (two missing iframe assets). No route scrolled sideways at any width.

**Limits.** The prototype stores everything in the browser (sample accounts, posts, follows, saves). Its behaviour proves intent, not server behaviour. Two scripted states did not open (`2 Narration` is disabled until media is chosen; the post page's `Services` tab needs a click target the script did not find), so those states were read from source instead and are marked *source* below.

## Product summary

V10 is a social-first, image-led feed with spoken narration. A post is a person, one or more photos or a video, a voice note with a transcript, a short caption, a collection, a place and hashtags. Discussion, saving, sharing, following and reporting are the primary actions. Services and products are secondary: a small "N services" link on a post, Shop in the account menu, and a shopping rail after twelve posts in the unfiltered feed. Hair is the only open field; nineteen other "fields of inspiration" are shown as proposals.

## Information architecture

```
Masthead: Matlao mark · Feed · Explore · Saved · Community · Search (/) · Activity bell · Create · Account menu
Account menu: identity, Switch account, Profile, Media library, Shop, Community, Fields of inspiration, Data saver
Phone bottom bar: Feed · Explore · Create · Activity · Profile
```

| Area | Routes | Purpose |
| --- | --- | --- |
| Discover | `/`, `/explore/`, `/domains/`, `/collections/`, `/collection/<slug>/`, `/community/`, `/discover-people/`, `/makers/` | Feed, visual grid, fields, collections, people |
| Content | `/look/<slug>/`, `/post/?id=` | Post detail (catalogue and device posts) |
| People | `/maker/<slug>/`, `/me/` | Portfolio profile, own profile |
| Create | `/studio/`, `/library/`, `/listings/` | Stepped composer, media library, offerings |
| Personal | `/saved/`, `/activity/`, `/account/` | Saves, notifications/enquiries/reports, account chooser |
| Commerce (preview) | `/shop/`, `/plans/`, `/promote/` | Shop shelf and bag, plan comparison, paid promotion |
| Staff (preview) | `/admin/`, `/community/editorial/` | Campaign review demo, editorial seed preview |
| Tooling | `/views/` | Responsive viewer for the prototype itself |

## Page and component catalogue

Status of each element against staging is in the [parity report](02-V10-STAGING-PARITY.md).

### Global shell (every page)

| Component | Anatomy and behaviour observed |
| --- | --- |
| Masthead | 74px desktop (66px ≤1140, 58px phone). Mark + "Matlao" wordmark; four text+icon destinations with a 2px plum underline on the current one; pill search with `/` shortcut hint; bell; plum "Create" pill; account chip with portrait, name and chevron. |
| Search | `/` focuses search from anywhere except fields and open dialogs. On phones a search icon expands the field over the masthead with a dismiss button; Escape closes and returns focus. |
| Account menu | `<details>` panel: name and kind · plan, Switch account, Profile, Media library, Shop, Community, Fields of inspiration, Data saver switch, a "Private preview" note. Closes on outside pointer, focus leaving, Escape (focus returns to the summary). |
| Phone bottom bar | Five destinations, Create as a filled plum circle, active item plum with filled home glyph. |
| Skip link | "Skip to content", visible on focus, targets `<main id="content">`. |
| Focus | 3px `#9b617c` outline, 3px offset, on buttons, links and fields. |
| Data saver | Account-menu switch and feed filter; serves `-sm.webp` renditions. |

### Feed `/`

- Tabs: For you · Following · Surprise me; Filters button (dialog: Domain, Person or account, style chips, hashtag chips, Data saver note, Style, Post location, Hashtag, Reset, Show feed).
- People row: Post (plum tile), five portraits (open that person's collections), People (opens a person filter dialog with handles and Profile links, "Browse community").
- Post card: avatar, name, place · date, Follow pill; media with "AI concept" badge, `1 / 3` counter, previous/next, full-photo viewer; voice-note pill over the image (play, label, duration, real waveform bars, Transcript); action row (like with count, comments with count, share, save, ••• report or block); `@handle` caption; collection link, hashtag, "N services" link; latest comment preview with "Reply…".
- Desktop aside: Conversations (three recent comments linking to posts), More to explore (2×2 grid), "Private preview" note.
- After twelve posts in unfiltered For you: "From the Matlao shop" rail.
- States captured: like (count +1, "25 likes including sample reactions"), follow ("Following"), share dialog (photo n of N, numbered photo picker, optional note into caption only, Copy link, Copy with caption), comments/reply dialog (Comments and Services tabs, reply target), transcript (expands, "Hide text"), full-photo viewer (name · title · n/N, previous/next), report menu.

### Post detail `/look/<slug>/`

Two columns on desktop: media column (Posted by, place, AI concept, Follow, carousel, narration, provenance line "Editorial example · AI-generated imagery and synthetic narration", actions) and a side panel with **Comments | Services (n)** tabs, threaded replies with Reply and Report, comment box. Below: **More from this creator**, **More like this**, **Explore something different** rails. One column on phones.

### Explore `/explore/`

Display heading "Explore", text links (People, Collections, Community, Fields of inspiration), search ("Style, @name or place"), Filters dialog (Content domain, Post location, Apply), style chips (All looks, Braids, Natural, Cuts, Locs, Silk press, Twists, Waves), masonry-like grid of tiles with save button, narration duration chip, title, creator and place, "AI concept".

### Saved `/saved/`

"Saved looks", private note ("Private to Sena Addo on this device"), count, saved tile grid; empty state "No saved posts yet".

### Community `/community/`

"Curated accounts" with search (name, style or area), Style select, account cards with Follow, "Show more accounts". `/discover-people/` adds interest chips and a follow list; `/makers/` lists creators.

### Collections `/collections/`, `/collection/<slug>/`

Album covers with counts; a collection page shows its posts as a grid with save buttons.

### Profile `/maker/<slug>/` and `/me/`

Portrait, name, handle, place, follower/following counts, posts and collections counts, bio (plan-gated: "Profile bios are available with Plus and above"), Follow or owner tools ("Add a bio", "Add post"), collections grid.

### Studio `/studio/`

Stepped composer: **1 Media → 2 Narration → 3 Details → 4 Review**, step buttons disabled until earlier steps are done. Media step: "What caught your eye?", Take a photo, Record a video, Choose from library, Continue. Narration: record or choose, minimum length by plan. Details: caption, optional public credit (No credit / This account / Someone else), collection (new collections default to "Inspiration"), place, hashtags. Review: summary and publish. *(Steps 2–4 read from source.)*

### Library `/library/`

"Your library", upload, search (name, folder or tag), Media type (All, Photos, Videos, Narration), Show (Active, Used in posts, Archived), Uploaded since; folders and tags; archive and restore.

### Activity `/activity/`

Tabs **Updates · Enquiries · Reports**; "Latest updates" list.

### Listings `/listings/`, Shop `/shop/`, Plans `/plans/`, Promote `/promote/`

Offerings with "Add offering"; shelf with categories, country selector, bag and orders; plan comparison with term and add-ons; promotion budget and audience. All simulated in the browser.

### Domains `/domains/`

Hero ("What would you like to create?") with Open Hair and Browse the possibilities, explainer card, "Fields of inspiration" with search, family filters, 20 field cards with "Save to shortlist", device-only shortlist.

### Staff preview `/admin/`, `/community/editorial/`

Operator chooser, campaign review queue, decision history; editorial seed preview with planning template download.

## Interaction and behaviour rules found in the prototype

1. One primary action per surface, in plum; secondary actions are soft plum pills or text links.
2. Media leads. Text sits beside or under it; long articles stay on the post.
3. Voice is first-class: user-started playback, seekable, transcript always one tap away.
4. Neutral photo numbering (`?photo=2`), never angle labels.
5. Every icon-only button has a full accessible name naming its post ("Save Soft knotless braids").
6. Dialogs are native `<dialog>` with a title, close button and Escape.
7. Counts are honest about samples ("including sample reactions").
8. Disabled steps stay visible so people see the path ahead.
9. Reduced motion is honoured in every animated stylesheet.

## Strengths and weaknesses of v10 as a design

Strong: a distinctive, warm identity (plum mark, Cormorant display with DM Sans), media-first cards, voice as a native element, accessible names throughout, careful phone layout, honest provenance labels.

Weak: no token system (8 custom properties against 288 distinct hex values), two neutral families (warm `#2a2026/#685e65` and cool `#202322/#686b70`), 96 distinct `font-size` values, 62 distinct `border-radius` values, 34 distinct media queries and 20 distinct shadows across its stylesheets, and commerce surfaces that simulate checkout and pricing the owner has not approved. These are addressed in the [design system](03-DESIGN-SYSTEM.md).
