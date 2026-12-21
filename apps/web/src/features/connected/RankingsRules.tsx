import Link from "next/link";
import { LegalLinks } from "./legal-links";

// "How Matlao Rankings work" (M-132). The owner asked on 21 December 2026 that the Rankings
// integrity rules be visible to everyone who reads Rankings, not only to sponsors. Change
// the date below whenever a rule changes.
export const RANKINGS_RULES_CHANGED = "21 December 2026";

export default function RankingsRules() {
  return <article className="ct-page ct-narrow ct-legal">
    <header className="ct-legal-heading">
      <span className="ct-eyebrow">Help</span>
      <h1>How Matlao Rankings work</h1>
      <p>Last changed {RANKINGS_RULES_CHANGED}.</p>
    </header>
    <div className="ct-legal-body">
      <h2 id="cant-be-bought">Rankings can’t be bought</h2>
      <p>No payment, plan or ad spend changes a ranking: not a position, not a score, and not whether something is included. A sponsor’s own style, product or brand can appear in a ranking only on its own evidence, like everything else.</p>

      <h2 id="where-they-come-from">Where rankings come from</h2>
      <p>Each list shows how it was made. Lists marked “Search trends, surveys and similar sources” come from named outside sources, which are listed under the ranking with the date they were read. Lists made from Matlao activity count what people do on Matlao. Pictures are borrowed from public Matlao posts that name the style; they illustrate it and are not part of the evidence.</p>

      <h2 id="sponsors">Sponsors sit beside lists, never in them</h2>
      <p>A page can carry a “Presented by” band, or one labelled card above or below a list. A sponsor never appears inside a ranked list and is never given a place in it. Tap any “Sponsored” label to see who paid and these rules.</p>

      <h2 id="search">Paid results in search</h2>
      <p>Promoted posts in Explore, the Feed and people lists look like the posts around them and always carry a “Sponsored” label. Paid results never take first place, and a paid post is never repeated among the ordinary results on the same page.</p>

      <h2 id="firewall">Who can change a ranking</h2>
      <p>Sponsorships are booked and paid in a separate system that has no way to reach a ranking. Every change to a ranking is recorded with who made it and when.</p>

      <h2 id="report">If something looks wrong</h2>
      <p>If you think a ranking has been influenced by payment, or a paid item is not labelled, tell us from <Link href="/help/">Help and contact</Link>. We look into every report.</p>
    </div>
    <LegalLinks />
  </article>;
}
