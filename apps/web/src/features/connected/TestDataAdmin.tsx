"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { Loading, Problem } from "./Shell";

// Admin > Test data (M-082): loads sample accounts, posts and activity for every feature
// on staging, and removes all of it again. The server refuses both on matlao.com.
type Status = {
  allowed: boolean; loaded: boolean; running: boolean;
  progress: { phase: string; filesDone: number; filesTotal: number; problems: string[]; startedAt: string | null; finishedAt: string | null };
  accounts: { total: number; byPlan: { kind: string; plan: string; count: number }[] };
  posts: { total: number; byStatus: Record<string, number> };
  media: { total: number; byStatus: Record<string, number> };
};

const PHASES: Record<string, string> = {
  idle: "Not running", uploading: "Copying photos, videos and recordings from Wikimedia Commons",
  publishing: "Waiting for posts to go live", finishing: "Applying moderation examples", done: "Finished", failed: "Finished with problems",
};

export default function TestDataAdmin() {
  return <AccountRequired><TestData /></AccountRequired>;
}

function TestData() {
  const { session } = useSession();
  const allowed = session?.capabilities.platformSettings === true;
  const page = useResource<Status>(allowed ? "/api/admin/test-data" : null, session?.user.id ?? "public");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [confirming, setConfirming] = useState(false);
  const running = page.data?.running === true;
  const { reload } = page;
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(reload, 5000);
    return () => clearInterval(timer);
  }, [running, reload]);
  if (!allowed) return <div className="ct-page"><div className="ct-empty"><h1>This page isn’t available for your account.</h1><Link className="ct-button" href="/">Return to the feed</Link></div></div>;

  async function act(method: "POST" | "DELETE") {
    if (!session || busy) return;
    setBusy(true); setIssue(""); setConfirming(false);
    try { await api("/api/admin/test-data", { method, csrfToken: session.csrfToken }); reload(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }

  const data = page.data;
  return <div className="ct-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Admin</span><h1>Test data</h1>
      <p>Sample accounts, posts and activity that show every Matlao feature working, for testing on staging. All photos, videos and recordings are real, freely licensed files from Wikimedia Commons, credited on each item. Nothing is made with AI. This never runs on matlao.com.</p></div></header>
    {page.loading && !data ? <Loading text="Checking test data…" /> : page.error ? <Problem message={page.error} retry={reload} /> : data && <>
      {!data.allowed && <p className="ct-notice" role="status">Test data can only be loaded on staging or a local copy. This server is not one, so both buttons are off.</p>}
      <div className="ct-admin-table-wrap"><table className="ct-admin-table"><tbody>
        <tr><th scope="row">Status</th><td>{data.running ? PHASES[data.progress.phase] ?? data.progress.phase : data.loaded ? (data.progress.phase === "idle" ? "Loaded" : PHASES[data.progress.phase]) : "Not loaded"}</td></tr>
        {data.progress.filesTotal > 0 && <tr><th scope="row">Files copied</th><td>{data.progress.filesDone} of {data.progress.filesTotal}</td></tr>}
        <tr><th scope="row">Accounts</th><td>{data.accounts.total}{data.accounts.byPlan.length > 0 && <> ({data.accounts.byPlan.map(row => `${row.count} ${row.kind === "organization" ? "organisation" : "personal"} ${row.plan}`).join(", ")})</>}</td></tr>
        <tr><th scope="row">Posts</th><td>{data.posts.total}{Object.keys(data.posts.byStatus).length > 0 && <> ({Object.entries(data.posts.byStatus).map(([status, count]) => `${count} ${status}`).join(", ")})</>}</td></tr>
        <tr><th scope="row">Media</th><td>{data.media.total}{Object.keys(data.media.byStatus).length > 0 && <> ({Object.entries(data.media.byStatus).map(([status, count]) => `${count} ${status}`).join(", ")})</>}</td></tr>
      </tbody></table></div>
      {data.progress.problems.length > 0 && <div className="ct-notice" role="alert"><strong>Problems</strong><ul>{data.progress.problems.slice(0, 20).map((problem, index) => <li key={index}>{problem}</li>)}</ul></div>}
      {issue && <p className="ct-error-text" role="alert">{issue}</p>}
      <div style={{ display: "flex", gap: ".5rem", flexWrap: "wrap", marginTop: "1rem" }}>
        <button className="ct-button" type="button" disabled={!data.allowed || busy || running} onClick={() => void act("POST")}>
          {data.loaded ? "Finish loading" : "Load test data"}</button>
        {!confirming
          ? <button className="ct-button ct-button-soft" type="button" disabled={!data.allowed || busy || running || !data.loaded} onClick={() => setConfirming(true)}>Remove all test data</button>
          : <><button className="ct-button" type="button" disabled={busy} onClick={() => void act("DELETE")}>Yes, remove it all</button>
            <button className="ct-button ct-button-soft" type="button" onClick={() => setConfirming(false)}>Keep it</button></>}
      </div>
      <p style={{ marginTop: "1rem" }}>The test accounts are Matlao-managed, so an account manager can switch into any of them from Curated accounts to see its Activity, Library, Saved, drafts, enquiries and notifications. They cannot be signed in to. Your own account also gets a few test followers, shares and notifications, and these go when you remove the test data. The source list is in docs/testing/STAGING-TEST-DATA.md.</p>
    </>}
  </div>;
}
