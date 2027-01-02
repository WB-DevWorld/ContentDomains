"use client";
import Link from "next/link";
import { OrganizationsPanel } from "./Organizations";
import { OrganizationPage } from "./OrganizationPage";
import { BlockedAccounts } from "./SafetyLists";
import { setDataSaver, useDataSaver } from "./data-saver";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { InterestsSetting } from "./Interests";
import { SignInsSetting } from "./SignIns";
import { DeletionCheckSetting } from "./DeletionCheck";
import { api, errorText } from "./api";
import { signOut, type SignOutScope } from "./signout";
import { postPath, profileSignInReturn } from "./mode";
import { GuestActions } from "./guest-prompt";
import { useSession } from "./session";
import { initials, Loading, Problem } from "./Shell";
import { AskSetting, RecommendSetting } from "./AskSetting";
import { WhatsappSetting } from "./WhatsappNumber";
import { useResource } from "./resource";
import type { Page, Post } from "./contracts";
import { WhenShop } from "./WhenShop";
import { LegalLinks } from "./legal-links";
import { InvitePanel } from "./InviteFriends";
import { LocaleSetting } from "./LocaleSetting";
import { sells } from "./sales";

function ProfileWelcome() {
  const search = useSearchParams();
  const returnTo = profileSignInReturn(search.get("next"), search.has("next"));
  return <section className="ct-account-welcome"><span className="ct-eyebrow">Welcome to Matlao</span><h1>A place for your inspiration.</h1><p>Share what you love, keep your ideas together and connect through the details.</p><GuestActions to={returnTo} /><Link className="ct-text-link" href="/">Keep exploring</Link><LegalLinks /></section>;
}

export default function ConnectedAccount() {
  const { session, status, error, refresh } = useSession();
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const posts = useResource<Page<Post>>(session ? "/api/my/posts" : null, session?.account.id ?? "guest");
  async function leave(scope: SignOutScope) {
    if (!session || busy) return;
    setBusy(true); setIssue("");
    try { const problem = await signOut(scope, session.csrfToken); if (problem) { setIssue(problem); refresh(); } }
    catch (error) { setIssue(errorText(error)); setBusy(false); }
  }
  return <div className="ct-page ct-narrow">
    {issue && <Problem message={issue} />}
    {status === "loading" ? <Loading text="Opening your account…" /> : status === "error" ? <Problem message={error} retry={refresh} /> : !session ? <Suspense fallback={<Loading text="Opening your account…" />}><ProfileWelcome /></Suspense> : <section>
      <header className="ct-profile-heading"><span className="ct-avatar ct-avatar-large">{initials(session.account.displayName)}</span><div><span className="ct-eyebrow">Your account</span><h1>{session.account.displayName}</h1><p>{session.account.kind.toLowerCase() === "organization" ? `Organisation account${session.account.organizationType ? " · " + [session.account.organizationType.label, session.account.organizationType.businessCategory].filter(Boolean).join(" · ") + " (self-described)" : ""}` : "Personal account"} · {session.account.plan}</p></div></header>
      <InvitePanel />
      <nav className="ct-account-more" aria-label="Your pages"><Link className="ct-text-link" href="/library/">Media library</Link>{!session.account.managed && <Link className="ct-text-link" href="/listings/">Your products and services</Link>}<Link className="ct-text-link" href="/insights/">Insights</Link><Link className="ct-text-link" href="/people/">People</Link></nav>
      <AccountSettings managed={session.account.managed === true} canChange={session.capabilities.publishing} personal={session.account.kind.toLowerCase() === "personal"} plan={session.account.plan} promoting={sells(session, "promotions")} ownsPage={session.account.role === "owner"} />
      <OrganizationsPanel />
      <OwnPosts posts={posts} />
      <BlockedAccounts />
      {!session.account.managed && session.account.kind.toLowerCase() === "personal" && <YourData />}
      {!session.account.managed && session.account.kind.toLowerCase() === "organization" && <OrganizationPage />}
      {(session.capabilities.editorialReview || session.capabilities.platformSettings || Boolean(session.capabilities.staffDuties?.length) || (session.capabilities.accountManagement && !session.account.managed)) && <p><Link className="ct-text-link" href="/admin/">Admin: settings, review, moderation and curated accounts</Link></p>}
      <div className="ct-sign-out">
        <button type="button" className="ct-text-button" onClick={() => void leave("this_app")} disabled={busy}>{busy ? "Signing out…" : "Sign out of Matlao"}</button>
        <button type="button" className="ct-text-button" onClick={() => void leave("all_connected_apps")} disabled={busy}>Sign out of all apps</button>
        <p className="ct-muted">On a shared computer, sign out of all apps. Either way, Matlao asks you to confirm it’s you the next time you sign in.</p>
      </div>
      <LegalLinks />
    </section>}
  </div>;
}

const POSTS_SHOWN = 3;
/** The newest few, with where each one has got to. */
function OwnPosts({ posts }: { posts: ReturnType<typeof useResource<Page<Post>>> }) {
  const [all, setAll] = useState(false);
  const items = posts.data?.items ?? [];
  const shown = all ? items : items.slice(0, POSTS_SHOWN);
  return <section className="ct-own-posts"><div className="ct-section-heading"><h2>Your posts</h2><button type="button" className="ct-text-button" onClick={posts.reload} disabled={posts.loading}>Refresh</button></div>{posts.loading && !posts.data ? <Loading text="Opening your posts…" /> : posts.error ? <Problem message={posts.error} retry={posts.reload} /> : !posts.data?.items.length ? <p className="ct-muted">Your submitted and published posts will appear here.</p> : <div className="ct-profile-links">{shown.map(post => <Link key={post.id} href={postPath(post.id)}><strong>{post.caption || post.collection?.name || "Your post"}</strong><span>{post.place?.name} · {post.status === "published" ? "Published" : post.status === "needs_review" ? "Waiting for review" : post.status === "failed" ? "Needs attention" : post.status === "removed" ? "Removed" : post.status === "hidden" ? "Hidden by Matlao" : post.status === "returned" ? "Back in draft" : "Processing"}</span></Link>)}</div>}
    {items.length > POSTS_SHOWN && <button type="button" className="ct-text-button" aria-expanded={all} onClick={() => setAll(value => !value)}>{all ? "Show fewer posts" : `Show ${items.length - POSTS_SHOWN} more`}</button>}
  </section>;
}

/**
 * One place for the member's settings (v10 /me "settings"): data saver on this device,
 * membership, profile, privacy, reports and blocked accounts. Each row links to the
 * screen that owns the setting, so nothing is duplicated. Four named groups (M-154), so a
 * person looks in one place instead of reading seventeen rows.
 */
function AccountSettings({ managed, canChange, personal, plan, promoting, ownsPage }: { /** An owner acting for their organisation. */ ownsPage: boolean; managed: boolean; /** An owner or editor, not someone who may only look. */ canChange: boolean; personal: boolean; plan: string; promoting: boolean }) {
  const dataSaver = useDataSaver();
  const links = useResource<{ signInSecurityUrl: string | null }>("/api/account/links");
  const security = links.data?.signInSecurityUrl;
  return <section className="ct-settings" id="settings" aria-labelledby="settings-heading">
    <div className="ct-section-heading"><h2 id="settings-heading">Settings</h2></div>
    <div className="ct-settings-group"><h3 id="settings-profile">Profile and feed</h3><ul className="ct-settings-list" aria-labelledby="settings-profile">
      <li><div><strong>Profile</strong><small>Your Matlao name, @handle, photo and About you are set in Edit profile.</small></div><Link className="ct-text-link" href="/me/">Edit profile</Link></li>
      <li><div><strong>Privacy</strong><small>Choose who sees each collection and post. Open a collection or post to change it.</small></div><Link className="ct-text-link" href="/me/">Your collections</Link></li>
      <InterestsSetting />
      {!managed && canChange && <><AskSetting /><RecommendSetting /><WhatsappSetting /></>}
      <li><div><strong>Notifications</strong><small>Choose what reaches you. Safety, moderation and billing notices always do.</small></div><Link className="ct-text-link" href="/activity/#notification-settings">Choose</Link></li>
    </ul></div>
    <div className="ct-settings-group"><h3 id="settings-sign-in">Security, sign-in and this device</h3><ul className="ct-settings-list" aria-labelledby="settings-sign-in">
      {security && <li><div><strong>Sign-in and security</strong><small>Change your email or password at AccessLobby, which signs you in to Matlao. Matlao keeps using your old email until you confirm the new one and sign in again.</small></div><a className="ct-text-link" href={security} target="_blank" rel="noopener noreferrer">Manage<span className="sf-sr"> (opens AccessLobby)</span></a></li>}
      <SignInsSetting securityUrl={security ?? null} />
      {!managed && <DeletionCheckSetting />}
      <li><div><strong id="setting-data-saver">Data saver</strong><small>{dataSaver ? "On for this device: smaller photos where one is ready, and videos wait until you press play." : "Off for this device. Turn on to load smaller photos and save mobile data."}</small></div><button type="button" role="switch" className="ct-switch" aria-checked={dataSaver} aria-labelledby="setting-data-saver" onClick={() => setDataSaver(!dataSaver)}><span aria-hidden="true" /></button></li>
      {!managed && <LocaleSetting />}
    </ul></div>
    <div className="ct-settings-group"><h3 id="settings-plan">Plan and money</h3><ul className="ct-settings-list" aria-labelledby="settings-plan">
      {!managed && <li><div><strong>Membership</strong><small>You are on {plan}.</small></div><Link className="ct-text-link" href="/plans/">{plan === "Free" ? "See plans" : "Manage membership"}</Link></li>}
      <li><div><strong>Wallet</strong><small>Credit for plans and promotions. It can’t be withdrawn or refunded.</small></div><Link className="ct-text-link" href="/wallet/">Open wallet</Link></li>
      <li><div><strong>Promotions</strong><small>{promoting ? "Pay to show a public post to more people. Others can promote your public posts too, unless you turn that off there." : "Others can pay to show your public posts to more people, unless you turn that off there."}</small></div><Link className="ct-text-link" href="/promote/">{promoting ? "Promote a post" : "Open promotions"}</Link></li>
      <li><div><strong>Bookings</strong><small>Book services with a prepaid booking fee, and take bookings for your own services.</small></div><Link className="ct-text-link" href="/bookings/">Open bookings</Link></li>
    </ul></div>
    <div className="ct-settings-group"><h3 id="settings-safety">Safety, data and help</h3><ul className="ct-settings-list" aria-labelledby="settings-safety">
      <li><div><strong>Blocked accounts</strong><small>People you blocked cannot see your posts or contact you.</small></div><a className="ct-text-link" href="#blocked">Manage</a></li>
      <li><div><strong>Reports</strong><small>Reports you have sent and their review status.</small></div><Link className="ct-text-link" href="/activity/?tab=reports">Your reports</Link></li>
      {!managed && personal && <li><div><strong>Your data</strong><small>Download a copy of everything you added, or delete your account.</small></div><a className="ct-text-link" href="#your-data">Open</a></li>}
      {!managed && ownsPage && <li><div><strong>This page</strong><small>Hide your organisation’s page, close it, or download its data.</small></div><a className="ct-text-link" href="#your-data">Open</a></li>}
      <li><div><strong>Help and policies</strong><small>Get help, report a problem, appeal a decision, and read the community rules, terms and privacy notice.</small></div><Link className="ct-text-link" href="/help/">Get help</Link></li>
    </ul></div>
  </section>;
}

type Deletion = { requestedAt: string; dueAt: string; givesUpCredit?: boolean } | null;
const longDate = (value: string) => new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

/**
 * Download my data and delete my account (M-063, owner decision 12 December 2026).
 * Deleting gives 30 days to change your mind; until then everything stays as it is.
 */
function YourData() {
  const { session } = useSession();
  const status = useResource<{ deletion: Deletion; deactivatedAt?: string | null; deactivatedBy?: string | null; deactivationReason?: string | null; wallet?: { balanceMinor: number; currency: string } | null; canGiveUpCredit?: boolean }>(session ? "/api/me/deletion" : null, session?.account.id ?? "guest");
  const [busy, setBusy] = useState<"" | "export" | "delete" | "cancel" | "deactivate">("");
  const [issue, setIssue] = useState("");
  const [note, setNote] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState("");
  const [givingUp, setGivingUp] = useState(false);
  if (!session) return null;
  const deletion = status.data?.deletion ?? null;
  // M-100: an account holding wallet money can't be deleted; it can be deactivated.
  // M-177: where Matlao allows it, the member may give the money up instead.
  const deactivatedAt = status.data?.deactivatedAt ?? null;
  const byStaff = status.data?.deactivatedBy === "moderation";
  const held = status.data?.wallet && status.data.wallet.balanceMinor > 0 ? status.data.wallet : null;
  const amount = held ? `${held.currency} ${(held.balanceMinor / 100).toFixed(2)}` : "";
  const mayGiveUp = held !== null && status.data?.canGiveUpCredit === true;
  async function toggleActive(on: boolean) {
    if (!session || busy) return;
    setBusy("deactivate"); setIssue(""); setNote("");
    try { await api("/api/me/deactivation", { method: on ? "POST" : "DELETE", csrfToken: session.csrfToken }); setNote(on ? "Your account is deactivated and hidden from everyone." : "Your account is active again. Posts you had made public are public again."); status.reload(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(""); }
  }
  async function download() {
    if (!session || busy) return;
    setBusy("export"); setIssue(""); setNote("");
    try {
      const data = await api<unknown>("/api/me/export");
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url; link.download = "matlao-data-" + new Date().toISOString().slice(0, 10) + ".json";
      document.body.appendChild(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      setNote("Your data was downloaded as a JSON file.");
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(""); }
  }
  async function remove() {
    if (!session || busy || typed !== "DELETE" || (held && !givingUp)) return;
    setBusy("delete"); setIssue(""); setNote("");
    try { await api("/api/me/deletion", { method: "POST", csrfToken: session.csrfToken, body: { confirm: "DELETE", ...(held ? { giveUpCredit: true } : {}) } }); setConfirming(false); setTyped(""); setGivingUp(false); status.reload(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(""); }
  }
  async function cancel() {
    if (!session || busy) return;
    setBusy("cancel"); setIssue(""); setNote("");
    try { await api("/api/me/deletion", { method: "DELETE", csrfToken: session.csrfToken }); setNote("Deletion cancelled. Your account stays."); status.reload(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(""); }
  }
  return <section className="ct-your-data" id="your-data" aria-labelledby="your-data-heading">
    <div className="ct-section-heading"><h2 id="your-data-heading">Your data</h2></div>
    <div className="ct-data-row"><div><strong>Download my data</strong><small>A copy of everything you added, as one JSON file.</small><details className="ct-more-detail"><summary>What’s in it</summary><small>Your profile, the styles you like, collections, posts with their private notes, comments, reviews, likes, saves, follows, blocks, products and services, enquiry messages, reports, notifications, <WhenShop>shop orders, </WhenShop>the Promote campaigns you paid for, how you joined, how many people joined from your invites and your recent sign-ins. Photos, videos and recordings are listed; open them in your library to save copies.</small></details></div><button className="ct-button ct-button-soft" type="button" disabled={Boolean(busy)} onClick={() => void download()}>{busy === "export" ? "Preparing…" : "Download"}</button></div>
    {status.loading && !status.data ? <Loading text="Checking your account…" /> : status.error ? <Problem message={status.error} retry={status.reload} /> : deletion
      ? <div className="ct-deletion-pending" role="status"><strong>Your account will be deleted on {longDate(deletion.dueAt)}.</strong><p>Until then everything stays as it is and you can change your mind. After that, your posts, photos, videos, recordings, comments, reviews, collections, follows and profile are removed, and your name shows as “Deleted account” on enquiries you took part in.{deletion.givesUpCredit && " You also give up what is left in your Matlao wallet. Until then you can still spend it."}{held && !deletion.givesUpCredit && ` Your wallet now holds ${amount}. If it still holds money on that day, the account is deactivated instead of deleted.${mayGiveUp ? " Spend it first, or press Keep my account and then give it up." : " Spend it first."}`} Your Matlao sessions end. Your AccessLobby account and other apps are not affected, and signing in again starts a new Matlao profile.</p><button className="ct-button" type="button" disabled={Boolean(busy)} onClick={() => void cancel()}>{busy === "cancel" ? "Cancelling…" : "Keep my account"}</button></div>
      : held ? <div className="ct-data-row ct-data-danger"><div><strong>Delete my account</strong><small>Your wallet holds {amount}, so this account can’t be deleted yet. Wallet money can’t be withdrawn or refunded, so deleting would lose it.</small>
        {!sells(session, "plans") && !sells(session, "promotions") ? <small><strong>Nothing is sold where you are yet, so you can’t spend it there.</strong> To delete your account, <Link href="/help/contact/">write to us</Link> and staff will help.</small>
          : <small><strong>To delete, spend the balance to {held.currency} 0.00:</strong> <Link href="/plans/">pay for a plan</Link>, or <Link href="/promote/several/">promote several posts at once</Link>, your own or other members’ public posts, in several places. Then come back here.</small>}
        <small>Or deactivate the account below: it is hidden from everyone, and you can still sign in, contact support and spend the balance.</small>
        {mayGiveUp && !confirming && <small>Don’t want the money? <button className="ct-text-button" type="button" onClick={() => setConfirming(true)}>Give up {amount} and delete</button></small>}</div><Link className="ct-text-link" href="/wallet/">Open wallet</Link></div>
      : <div className="ct-data-row ct-data-danger"><div><strong>Delete my account</strong><small>You get 30 days to change your mind. Then your Matlao posts, media and profile are removed and cannot be restored. Your AccessLobby account and other apps are not affected.</small></div>{!confirming && <button className="ct-button ct-button-soft" type="button" onClick={() => setConfirming(true)}>Delete account</button>}</div>}
    {!deletion && byStaff && <div className="ct-data-row ct-data-danger"><div><strong>Matlao deactivated your account</strong><small>{`For breaking the community rules${status.data?.deactivationReason ? `: ${status.data.deactivationReason}` : ""}. Your profile and posts are hidden from everyone. You can still sign in, use your wallet and contact support to ask for a review.`}</small></div><Link className="ct-button ct-button-soft" href="/help/contact/">Contact support</Link></div>}
    {!deletion && !byStaff && <div className="ct-data-row"><div><strong>{deactivatedAt ? "Your account is deactivated" : "Deactivate my account"}</strong><small>{deactivatedAt
        ? `Since ${longDate(deactivatedAt)} your profile is hidden and your public posts are private. You can still sign in, contact support and use your wallet to promote other members’ posts.`
        : "Hide your profile and make your public posts private, without deleting anything. You can still sign in, contact support and use your wallet. Undo it here at any time."}</small></div>
      <button className="ct-button ct-button-soft" type="button" disabled={Boolean(busy)} onClick={() => void toggleActive(!deactivatedAt)}>{busy === "deactivate" ? "Working…" : deactivatedAt ? "Reactivate" : "Deactivate"}</button></div>}
    {confirming && !deletion && (!held || mayGiveUp) && <form className="ct-confirm" onSubmit={event => { event.preventDefault(); void remove(); }}>
      <p>Your Matlao posts and media will be removed. Your AccessLobby account and other apps are not affected. Signing in again starts a new Matlao profile.</p><p>This happens in 30 days; until then you can cancel here. After that it cannot be undone, so download your data first if you want a copy. To remove Matlao from your AccessLobby account too, disconnect it in AccessLobby’s connected apps.</p>
      {held && <label className="ct-check"><input type="checkbox" checked={givingUp} onChange={event => setGivingUp(event.target.checked)} disabled={Boolean(busy)} /> I give up the {amount} in my Matlao wallet. It is not paid out, and it is gone when the account is deleted.</label>}
      <label className="ct-field">Type DELETE to confirm<input value={typed} onChange={event => setTyped(event.target.value)} autoComplete="off" spellCheck={false} disabled={Boolean(busy)} /></label>
      <p className="ct-field-note">Matlao asks you to confirm it’s you first.</p>
      <div className="ct-actions"><button className="ct-button ct-button-danger" type="submit" disabled={Boolean(busy) || typed !== "DELETE" || (held !== null && !givingUp)}>{busy === "delete" ? "Scheduling…" : "Delete my account in 30 days"}</button><button className="ct-button ct-button-soft" type="button" disabled={Boolean(busy)} onClick={() => { setConfirming(false); setTyped(""); setGivingUp(false); }}>Cancel</button></div>
    </form>}
    {issue && <Problem message={issue} />}
    {note && <p className="ct-success-text" role="status">{note}</p>}
  </section>;
}
