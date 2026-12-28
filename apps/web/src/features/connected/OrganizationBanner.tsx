"use client";
import { useState } from "react";
import { api, errorText } from "./api";
import { useSession } from "./session";

// The two small parts of organisation accounts (M-027, M-028) that show outside the account page.
export type OrganizationType = { type: string | null; label: string | null; businessCategory: string | null; verification: "self_described"; source: string };

/** "Business · Hair salon · Self-described". Never presented as verified. */
export function OrganizationTypeBadge({ type }: { type: OrganizationType }) {
  const parts = [type.label, type.businessCategory].filter(Boolean).join(" · ");
  return <span className="ct-curated-badge" title="Described by the organisation's owner. Not verified.">{parts} · Self-described</span>;
}

/** Shown on every page while the person is acting for an organisation. */
export function OrganizationSessionBanner() {
  const { session } = useSession();
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  if (!session || session.account.kind !== "organization") return null;
  async function back() {
    if (!session || busy) return;
    setBusy(true); setIssue("");
    try { await api("/api/auth/switch-account", { method: "POST", csrfToken: session.csrfToken, body: { accountId: "own" } }); location.replace("/account/"); }
    catch (error) { setIssue(errorText(error)); setBusy(false); }
  }
  return <div className="ct-curated-banner" role="status">
    <span>You are acting for <strong>{session.account.displayName}</strong>{session.account.role ? `, as ${session.account.role === "owner" ? "an owner" : session.account.role === "editor" ? "an administrator" : "a member"}` : ""}.</span>
    <button type="button" className="ct-button ct-button-soft" onClick={() => void back()} disabled={busy}>{busy ? "Switching…" : "Return to my own account"}</button>
    {issue && <small role="alert">{issue}</small>}
  </div>;
}
