"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import Icon from "@/components/Icon";
import { api, errorText } from "./api";
import { GuestActions } from "./guest-prompt";
import PromoteFlow from "./PromoteFlow";
import { isLive, isUnpaid, promoteHref, shortMoney } from "./promote-plan";
import { PayingNotice, PostPicture, creditEnds, usePostPictures, type Mine, type PostOptions, type WalletBrief } from "./promote-shared";
import { formatMinor } from "./promotion-rules";
import { useResource } from "./resource";
import { sells } from "./sales";
import { AccountRequired, useSession } from "./session";
import { Loading, Problem } from "./Shell";
import { viewerScope } from "./social-scope";

// Promote (M-058), one thing at a time (M-148). This page only asks "which post?". Tapping one
// opens three short steps: who sees it, how much, check and pay. Buying for several posts,
// sponsoring a page, results and prices each have their own page.
const FIRST_POSTS = 8;

export default function Promote() {
  const { status } = useSession();
  const post = useSearchParams().get("post") ?? "";
  const router = useRouter();
  // Links from before M-148 pointed at parts of one long page.
  useEffect(() => {
    if (location.hash === "#several") router.replace("/promote/several/");
    if (location.hash === "#sponsor") router.replace("/promote/sponsor/");
  }, [router]);
  if (status === "guest") return <PromoteIntro />;
  return <AccountRequired><PromoteContent postId={/^[0-9a-f-]{36}$/i.test(post) ? post : ""} /></AccountRequired>;
}

/** What a visitor sees before signing in: what it is, in three lines. */
function PromoteIntro() {
  const [here, setHere] = useState("/promote/");
  useEffect(() => { setHere(location.pathname + location.search); }, []);
  return <div className="ct-page prm-page prm-intro">
    <h1>Get your post seen by more people</h1>
    <ol className="prm-steps-list">
      <li><strong>Pick a post</strong><span>Any public post you have shared on Matlao.</span></li>
      <li><strong>Choose who sees it</strong><span>Everyone in the country, or people looking at one area.</span></li>
      <li><strong>Set a budget</strong><span>You pay once, and never more than you choose.</span></li>
    </ol>
    <GuestActions to={here} signInLabel="Sign in to start" />
    <p><Link className="ct-text-link" href="/promote/how-it-works/">How it works</Link></p>
  </div>;
}

function PromoteContent({ postId }: { postId: string }) {
  const { session } = useSession();
  const scope = viewerScope(session);
  const mine = useResource<Mine>(session ? "/api/promotions/me" : null, scope);
  const pictures = usePostPictures(Boolean(session), scope);
  // A link straight to a post reads what its steps need in the same round (M-111).
  const options = useResource<PostOptions>(session && postId ? `/api/promotions/posts/${encodeURIComponent(postId)}` : null, scope);
  const wallet = useResource<WalletBrief>(session && postId ? "/api/wallet" : null, scope);
  if (mine.error) return <div className="ct-page"><Problem message={mine.error} retry={mine.reload} /></div>;
  if (!mine.data || !session) return <div className="ct-page"><Loading text="Opening Promote…" /></div>;
  if (postId && mine.data.canBuy && mine.data.checkout.soldHere !== false) return <PromoteFlow key={postId} postId={postId} mine={mine.data} reloadMine={mine.reload} options={options} wallet={wallet} picture={pictures[postId] ?? null} />;
  return <ChoosePost mine={mine.data} pictures={pictures} reload={mine.reload} csrfToken={session.csrfToken} />;
}

function ChoosePost({ mine, pictures, reload, csrfToken }: { mine: Mine; pictures: Record<string, string>; reload: () => void; csrfToken: string }) {
  const [all, setAll] = useState(false);
  const { session } = useSession();
  const { terms, posts, campaigns, planCredit: credit } = mine;
  // M-235: nothing to choose where promotions are not sold; earlier ones and the permission below stay.
  const sold = mine.checkout.soldHere !== false;
  const unpaid = campaigns.filter(c => isUnpaid(c.status)).length;
  const live = campaigns.filter(c => isLive(c.status)).length;
  const shown = all ? posts : posts.slice(0, FIRST_POSTS);
  return <div className="ct-page prm-page">
    <header className="prm-head">
      <h1>Promote a post</h1>
      {sold && <p>Show it to more people, from {shortMoney(terms.currency, terms.minimumBudgetMinor)} for {terms.deliveryDays} days.</p>}
    </header>
    <PayingNotice mine={mine} />
    {campaigns.length > 0 && <Link className="prm-row prm-results-link" href="/promote/results/"><Icon name="rankings" size={22} />
      <span><strong>Your promotions</strong><small>{[live ? `${live} in progress` : "", unpaid ? `${unpaid} waiting for payment` : ""].filter(Boolean).join(" · ") || "See how they did"}</small></span><Icon name="next" size={18} /></Link>}
    {!sold ? null : !mine.canBuy ? <p className="ct-muted">{mine.buyReason}</p> : posts.length ? <section aria-labelledby="prm-pick">
      <h2 id="prm-pick">Which post?</h2>
      {credit && credit.availableMinor > 0 && <p className="prm-fine">Your {credit.plan} plan has {formatMinor(credit.currency, credit.availableMinor)} of Promote credit to use by {creditEnds(credit)}.</p>}
      <ul className="prm-posts">{shown.map(post => <li key={post.id}><Link href={promoteHref(post.id)}><PostPicture url={pictures[post.id]} /><strong>{post.title}</strong></Link></li>)}</ul>
      {posts.length > shown.length && <button type="button" className="ct-button ct-button-soft" onClick={() => setAll(true)}>Show all {posts.length} posts</button>}
    </section> : <div className="prm-empty">
      <h2>Share a post first</h2>
      <p>You can promote any public post. Once yours is live, it shows up here.</p>
      <Link className="ct-button" href="/studio/">Create a post</Link>
    </div>}
    <section aria-labelledby="prm-more" className="prm-more">
      <h2 id="prm-more">More</h2>
      <Link className="prm-row" href="/promote/how-it-works/"><Icon name="info" size={22} /><span><strong>How it works</strong><small>What you pay for and what happens next</small></span><Icon name="next" size={18} /></Link>
      {mine.canBuy && sold && <Link className="prm-row" href="/promote/several/"><Icon name="grid" size={22} /><span><strong>Promote several posts</strong><small>Many posts or places, one payment</small></span><Icon name="next" size={18} /></Link>}
      {mine.canBuy && sells(session, "ads") && <Link className="prm-row" href="/promote/sponsor/"><Icon name="user" size={22} /><span><strong>Sponsor a page</strong><small>Put your name on a page, for businesses</small></span><Icon name="next" size={18} /></Link>}
      <OthersPermission allowed={mine.allowOthers} disabled={!mine.canBuy} csrfToken={csrfToken} saved={reload} />
    </section>
  </div>;
}

/** M-091: whether other members may pay to promote this member's posts. On until they turn it off (22 December 2026). */
function OthersPermission({ allowed, disabled, csrfToken, saved }: { allowed: boolean; disabled: boolean; csrfToken: string; saved: () => void }) {
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  async function change() {
    setBusy(true); setIssue("");
    try { await api("/api/promotions/permission", { method: "PUT", csrfToken, body: { allowOthers: !allowed } }); saved(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <div className="prm-row prm-permission">
    <Icon name="makers" size={22} />
    <span><strong id="prm-others">Let others promote my posts</strong><small id="prm-others-note">Other members can pay to show your public posts. You are always credited. Turning it off stops theirs.</small>{issue && <small className="ct-error-text" role="alert">{issue}</small>}</span>
    <button type="button" role="switch" className="ct-switch" aria-checked={allowed} aria-labelledby="prm-others" aria-describedby="prm-others-note" disabled={busy || disabled} onClick={() => void change()}><span aria-hidden="true" /></button>
  </div>;
}
