# Matlao v10 · Social design and implementation review

9 December 2026 · Private Next.js PWA prototype · Package 0.10.0

## What went wrong in v9

V9 addressed several resemblance concerns. It removed the multicolour rings, changed the desktop navigation and added a better voice player and photo sharing. The combination of a split post, prominent title, prescribed photo angles and a prominent instruction to take an image to a professional still framed each post as an offer. That made the audience seem narrower than the product brief. A better test is whether somebody looking at a friend's photo can enjoy it, listen, talk, save and share without ever having a shopping intention.

The v7 mark and warm neutrals are restored. I compared the source of the visible mark and the bytes of the five icon files against the supplied v7 archive. No new mark or raspberry recolour is needed. The brand colours include warm paper #FBFAF7, secondary surface #F6F4EF, ink #2A2026 and plum #65324F. The mark retains its original #5D2748.

## What to try

| Question | What the prototype does |
| --- | --- |
| Can I enjoy a post with no intent to buy? | The feed begins with people, one continuous column of posts and large media. Play a spoken note, read the transcript, react, reply, share, save or follow. Desktop adds conversations that lead back to posts. |
| What happens if I tap a portrait? | A shortcut opens that account’s collections. A separate People control filters the feed. There are no coloured rings suggesting expiring stories. The filter also appears under Filters on narrow screens. |
| What if I am simply sharing an idea? | The composer asks what stands out to you. It records the posting account separately from optional credit. You can leave credit empty. You still need permission to publish the material, a collection, the required location and qualifying narration. |
| Can a personal account and an organisation both participate? | Both can use the same pattern. People filtering includes eligible device, sample and editorial posts, with one entry per account. Hidden and blocked content is filtered before building that list. |
| Can I send the exact photo I mean? | Select it and open Share. The number and total come from the post. A link to photo 2 uses `?photo=2`. The older `?angle=2` links remain readable. Notes go into the optional shared caption, outside the URL. An image description can still describe what the image shows. |
| Can I still find services and products? | A small link on relevant posts opens services alongside comments. The original poster’s qualifying offer stays prominent there. Other placements retain their location, eligibility and permission checks. The account menu contains Shop in supported markets. An eligible shopping strip can appear after every twelve posts in the unfiltered For you feed. Following, filters and Surprise me omit it. |
| Where are the detailed articles? | Long explanations remain on the post or in the writing flow. The first screen gives space to the person, media and interaction. |

## Why this direction fits the source material

The original recording puts media first, makes a separate spoken explanation important and puts albums on profiles. The later Revise Matlao Blueprint export explicitly allows sharing by people who neither made nor received what is shown. The commercial design v2 and the supplied implementation add plan rules, optional offers and domain expansion. V10 keeps that behavior. The prototype retains the standard 60-second minimum and the existing Ultra exception of 30 seconds. This difference from the first recording should be explicit during acceptance.

V4 and v7 supplied the earlier social reference. V8 supplied the media and responsive work. V9 supplied the independent navigation, share mechanics and voice controls. The Chameleon principle applied here is to organize each surface around the person’s present goal. Mobile keeps five destinations. Desktop uses its extra width for conversation. Low data mode, image alternatives, transcripts and separate playback controls stay available. Hair is the first populated domain. Other domain plans do not establish launch readiness.

The research question here was narrower than the earlier platform survey. [Meta’s Threads observations](https://about.fb.com/news/2024/10/find-your-community-with-new-threads-educational-insights/) suggest that replies can be a substantial discovery path on that service. That is a reason to test a conversation entry point on Matlao. It does not predict Matlao engagement. The [W3C carousel tutorial](https://www.w3.org/WAI/tutorials/carousels/functionality/) and [ARIA carousel pattern](https://www.w3.org/WAI/ARIA/apg/patterns/carousel/) informed the explicit controls and position information. Testing with assistive technology is still necessary.

## What remains before a public launch

1. **Check the product with people.** Show a fresh phone feed without a walkthrough. Ask what the app is for and what they would tap first. Include people who only browse and people who share references, along with people who make or sell things. Test the mark-hidden screen separately. Record whether people assume they need a profession, see an ad first, expect a story from a portrait, or can find an offer when asked. A visual inspection cannot answer those questions.
2. **Test a real posting session.** Use a lower-cost Android phone on a weak connection and a real iPhone. Check microphone denial, return to draft, interrupted media upload, low storage, keyboard focus, text enlargement, captions and data use. Measure completion and second-post rate by account type. Monitor failures around the compulsory narration step without silently changing its rule.
3. **Protect people who appear in posts.** Treat upload permission, consent to show someone, posting identity, public credit, public narration and rights to advertise against a post as separate decisions. A credited link cannot grant rights. Test takedown, block, consent withdrawal and deletion across media, search, cached representations and derivative text. Limit public location precision and keep private notes out of search, analytics and links.
4. **Keep social and commercial decisions separate.** Test relevance, area coverage, original offer prominence, expiry, cap enforcement, paid disclosures, complaints, and what happens when no service is nearby. Avoid implying endorsement of a paid placement. Measure meaningful replies, saves revisited, follows and return visits alongside enquiries. Watch hides, blocks and premature exits near placements.
5. **Connect through existing owners.** Port the presentation into ContentDomains with its session, identifiers, permissions and server data. Preserve AccessLobby identity and local authorization, DonLoft media boundaries, separate narration and enrichment jobs, and server-enforced eligibility. Route real conversations, bookings and orders to the appropriate connected services. Keep the demo account chooser, sample payments and local verification out of connected builds. Do not replace the running application with this static export.
6. **Release checks.** Review live identity switching, moderation, search visibility, canonical links, rights to launch assets, original brand recognition and commercial identity clearance. Test recovery during enrichment failure, retraction and stale links. Keep private prototype material out of indexing.

## Scope of the build

The ZIP contains the Next.js source, lockfile, tests, demo assets and earlier reference documents. Run the commands in README.md from the matlao directory. The responsive viewer embeds the same application. The sample media, voices, activity and accounts are illustrative. New interactions and demo posts use browser-local state. A shared URL for a fixed sample works for viewers with access. A newly composed device-only post is unavailable on a different device. Real multi-user synchronization, production AI and search metrics, bookings, payments, notifications and backend integration remain outside this release. The private preview and the connected production project have separate release histories.
