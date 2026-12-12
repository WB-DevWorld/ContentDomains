"use client";
import { useState } from "react";
import { api, errorText } from "./api";
import { useSession } from "./session";

/** The visible label on every curated account, its posts and its profile (M-020). */
export function CuratedBadge() {
  return <span className="ct-curated-badge" title="A Matlao-curated account, managed by Matlao staff">Curated by Matlao</span>;
}

/** Shown on every page while a staff member is switched into a curated account. */
export function CuratedSessionBanner() {
  const { session } = useSession();
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  if (!session?.account.managed) return null;
  async function back() {
    if (!session || busy) return;
    setBusy(true); setIssue("");
    try { await api("/api/auth/switch-account", { method: "POST", csrfToken: session.csrfToken, body: { accountId: "own" } }); location.replace("/curated-accounts/"); }
    catch (error) { setIssue(errorText(error)); setBusy(false); }
  }
  return <div className="ct-curated-banner" role="status">
    <span>You are working as <strong>{session.account.displayName}</strong>, a curated account. Everything you do here is logged under your own name.</span>
    <button type="button" className="ct-button ct-button-soft" onClick={() => void back()} disabled={busy}>{busy ? "Switching…" : "Return to my account"}</button>
    {issue && <small role="alert">{issue}</small>}
  </div>;
}
