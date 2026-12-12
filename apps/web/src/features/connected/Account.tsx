"use client";
import Link from "next/link";
import { OrganizationsPanel } from "./Organizations";
import { BlockedAccounts } from "./Safety";
import { setDataSaver, useDataSaver } from "./data-saver";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { errorText } from "./api";
import { signOut, type SignOutScope } from "./signout";
import { postPath, profileSignInReturn, signInPath, signupPath } from "./mode";
import { useSession } from "./session";
import { initials, Loading, Problem } from "./Shell";
import { useResource } from "./resource";
import type { Page, Post } from "./contracts";

function ProfileWelcome() {
  const search = useSearchParams();
  const returnTo = profileSignInReturn(search.get("next"), search.has("next"));
  return <section className="ct-account-welcome"><span className="ct-eyebrow">Welcome to Matlao</span><h1>A place for your inspiration.</h1><p>Share what you love, keep your ideas together and connect through the details.</p><div className="ct-actions"><a className="ct-button" href={signInPath(returnTo)}>Sign in</a><a className="ct-button ct-button-soft" href={signupPath(returnTo)}>Create an account</a></div><Link className="ct-text-link" href="/">Keep exploring</Link></section>;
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
      <div className="ct-profile-links"><Link href="/studio/"><strong>Create a post</strong><span>Share a look and the story behind it.</span></Link><Link href="/library/"><strong>Your media library</strong><span>Photos, clips and narration you can reuse.</span></Link><Link href="/activity/"><strong>Your activity</strong><span>Read and respond to enquiries.</span></Link></div>
      {!session.account.managed && <p><Link className="ct-text-link" href="/offerings/">Your products & services</Link></p>}
      <OrganizationsPanel />
      <section className="ct-own-posts"><div className="ct-section-heading"><h2>Your posts</h2><button className="ct-text-button" onClick={posts.reload} disabled={posts.loading}>Refresh</button></div>{posts.loading && !posts.data ? <Loading text="Opening your posts…" /> : posts.error ? <Problem message={posts.error} retry={posts.reload} /> : !posts.data?.items.length ? <p className="ct-muted">Your submitted and published posts will appear here.</p> : <div className="ct-profile-links">{posts.data.items.map(post => <Link key={post.id} href={postPath(post.id)}><strong>{post.caption || post.collection?.name || "Your post"}</strong><span>{post.place?.name} · {post.status === "published" ? "Published" : post.status === "needs_review" ? "Waiting for review" : post.status === "failed" ? "Needs attention" : post.status === "removed" ? "Removed" : post.status === "hidden" ? "Hidden by Matlao" : post.status === "returned" ? "Back in draft" : "Processing"}</span></Link>)}</div>}</section>
      <AccountSettings managed={session.account.managed === true} plan={session.account.plan} />
      <BlockedAccounts />
      {(session.capabilities.editorialReview || session.capabilities.platformSettings || (session.capabilities.accountManagement && !session.account.managed)) && <p><Link className="ct-text-link" href="/admin/">Admin: settings, review, moderation and curated accounts</Link></p>}
      <div className="ct-sign-out">
        <button className="ct-text-button" onClick={() => void leave("this_app")} disabled={busy}>{busy ? "Signing out…" : "Sign out of Matlao"}</button>
        <button className="ct-text-button" onClick={() => void leave("all_connected_apps")} disabled={busy}>Sign out of all apps</button>
        <p className="ct-muted">On a shared computer, sign out of all apps. Either way, Matlao asks for your password the next time you sign in.</p>
      </div>
    </section>}
  </div>;
}

/**
 * One place for the member's settings (v10 /me "settings"): data saver on this device,
 * membership, profile, privacy, reports and blocked accounts. Each row links to the
 * screen that owns the setting, so nothing is duplicated.
 */
function AccountSettings({ managed, plan }: { managed: boolean; plan: string }) {
  const dataSaver = useDataSaver();
  const links = useResource<{ signInSecurityUrl: string | null }>("/api/account/links");
  const security = links.data?.signInSecurityUrl;
  return <section className="ct-settings" id="settings" aria-labelledby="settings-heading">
    <div className="ct-section-heading"><h2 id="settings-heading">Settings</h2></div>
    <ul className="ct-settings-list">
      <li><div><strong id="setting-data-saver">Data saver</strong><small>{dataSaver ? "On for this device: smaller photos where one is ready, and videos wait until you press play." : "Off for this device. Turn on to load smaller photos and save mobile data."}</small></div><button type="button" role="switch" className="ct-switch" aria-checked={dataSaver} aria-labelledby="setting-data-saver" onClick={() => setDataSaver(!dataSaver)}><span aria-hidden="true" /></button></li>
      {security && <li><div><strong>Sign-in and security</strong><small>Your name, email and password are kept by AccessLobby, which signs you in to Matlao.</small></div><a className="ct-text-link" href={security} target="_blank" rel="noopener noreferrer">Manage<span className="sf-sr"> (opens AccessLobby)</span></a></li>}
      <li><div><strong>Profile</strong><small>Your photo, @handle and About you.</small></div><Link className="ct-text-link" href="/me/">Edit profile</Link></li>
      {!managed && <li><div><strong>Membership</strong><small>You are on {plan}.</small></div><Link className="ct-text-link" href="/plans/">{plan === "Free" ? "See plans" : "Manage membership"}</Link></li>}
      <li><div><strong>Privacy</strong><small>Choose who sees each collection and post. Open a collection or post to change it.</small></div><Link className="ct-text-link" href="/me/">Your collections</Link></li>
      <li><div><strong>Reports</strong><small>Reports you have sent and their review status.</small></div><Link className="ct-text-link" href="/activity/?tab=reports">Your reports</Link></li>
      <li><div><strong>Blocked accounts</strong><small>People you blocked cannot see your posts or contact you.</small></div><a className="ct-text-link" href="#blocked">Manage</a></li>
    </ul>
  </section>;
}
