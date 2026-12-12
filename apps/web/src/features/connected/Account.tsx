"use client";
import Link from "next/link";
import { OrganizationsPanel } from "./Organizations";
import { BlockedAccounts } from "./Safety";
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
