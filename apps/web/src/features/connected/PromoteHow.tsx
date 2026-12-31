"use client";
import Link from "next/link";
import { NOT_A_PROMISE } from "./promote-plan";
import { BackLink, type Mine } from "./promote-shared";
import { formatMicros } from "./promotion-rules";
import { useResource } from "./resource";
import { useSession } from "./session";
import { viewerScope } from "./social-scope";

// How promoting works and what it costs (M-148): the detail that used to stand in front of the
// first tap. Numbers come from the server; signed-out visitors read the same page without them.
export default function PromoteHow() {
  const { session } = useSession();
  const mine = useResource<Mine>(session ? "/api/promotions/me" : null, viewerScope(session));
  const t = mine.data?.terms;
  const days = t?.deliveryDays;
  const price = (times: number) => t ? formatMicros(t.currency, t.baseImpressionMicros * times) : "";
  return <div className="ct-page prm-page prm-narrow prm-how">
    <BackLink href="/promote/">Promote</BackLink>
    <header className="prm-head"><h1>How promoting works</h1><p>You pay to show a post to more people. It looks like any other post, with a small “Sponsored” label.</p></header>
    <section><h2>What happens</h2><ol className="prm-steps-list">
      <li><strong>You pay once</strong><span>Your budget is the most you can ever spend.</span></li>
      <li><strong>We check it</strong><span>A person at Matlao looks at every promotion. We send a notice when it’s approved.</span></li>
      <li><strong>It runs{days ? ` for ${days} days` : ""}</strong><span>See your views and opens in <Link href="/promote/results/">Your promotions</Link>.</span></li>
    </ol></section>
    {t && <section><h2>What you pay for</h2>
      <dl className="prm-summary">
        <div><dt>Someone sees your post</dt><dd>{price(1)}</dd></div>
        <div><dt>They see it and open it, or the service or product on it</dt><dd>{price(t.clickMultiplier)} in all</dd></div>
        <div><dt>They see it and send an enquiry</dt><dd>{price(t.enquiryMultiplier)} in all</dd></div>
      </dl>
      <p className="prm-fine">Each view is charged once, for the best result it leads to within {t.attributionHours} hours.</p>
    </section>}
    <section><h2>Good to know</h2>
      <details className="prm-details"><summary>How many views will I get?</summary><p>We show the fewest and the most views your budget can buy at our prices. The most is when people only look. The fewest is when everyone also opens your post, or sends an enquiry if you count those. {NOT_A_PROMISE}</p></details>
      <details className="prm-details"><summary>Can I change who sees it later?</summary><p>Yes, while it runs or has budget left. Open <Link href="/promote/results/">Your promotions</Link> and choose “Change who sees it”. You pay nothing more, and the views already counted stay.</p></details>
      <details className="prm-details"><summary>What if some budget is left?</summary><p>It stays on the promotion. You can run the promotion for longer at no extra cost until the budget is used.</p></details>
      <details className="prm-details"><summary>Can I get my money back?</summary><p>If we don’t approve your promotion, the full amount goes to your Matlao wallet, or back to your plan credit if you used that. Payments are not refunded as cash.</p></details>
      <details className="prm-details"><summary>Where does it show?</summary><p>On a phone: in Explore when people search or filter, but not when they filter by price or home visits, and in the Feed after several other posts. On a laptop it can also show beside the Feed. You can add People lists for your own posts. It never takes first place, and it isn’t repeated between the posts of a Feed that already has it. If you choose one area, it shows only in Explore, when people look at posts from there.</p></details>
      <details className="prm-details"><summary>What counts as a view?</summary><p>{t ? `At least ${t.viewabilityPercent}% of your post was on screen for ${t.viewabilityMs / 1000} second${t.viewabilityMs === 1000 ? "" : "s"}, at most once a day for each person.` : "Your post was properly on screen, at most once a day for each person."} Your own views and Matlao staff’s never count.</p></details>
      <details className="prm-details"><summary>Are bookings counted?</summary><p>Yes, when you promote your own post, or count enquiries about your own service, and take bookings on Matlao. We count a booking when a signed-in member saw your promotion, booked one of your services{t ? ` within ${t.attributionHours} hours` : ""} and paid the booking fee. If the fee is refunded, the booking leaves the count. If somebody saw several of your promotions, their booking counts for each. A booking doesn’t use your budget.</p></details>
      <details className="prm-details"><summary>Does paying change Rankings?</summary><p>No. Rankings can’t be bought. <Link href="/help/rankings/">How Rankings work</Link></p></details>
    </section>
    <Link className="ct-button prm-main" href="/promote/">Choose a post</Link>
  </div>;
}
