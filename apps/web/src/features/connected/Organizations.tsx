"use client";
import { useState } from "react";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { useSession } from "./session";

// Organisation accounts (M-027). Organisations and roles come from AccessLobby and are
// rechecked live. The owner states the organisation's type in Matlao; Matlao shows it
// as stated, not verified.
export type OrganizationType = { type: string; label: string; selfDescribed: true };
type Listed = { id: string; name: string; role: "owner" | "administrator" | "member"; accountId: string | null; type: OrganizationType | null; canOpen: boolean };
const ROLE: Record<Listed["role"], string> = { owner: "Owner", administrator: "Administrator", member: "Member" };
export const ORGANIZATION_TYPES: { value: string; label: string }[] = [
  { value: "business", label: "Company or business" }, { value: "supplier", label: "Supplier" }, { value: "farm", label: "Farm" },
  { value: "school", label: "School" }, { value: "agency", label: "Agency" }, { value: "manufacturer", label: "Manufacturer" },
  { value: "retailer", label: "Retailer" }, { value: "logistics", label: "Logistics company" }, { value: "nonprofit", label: "Nonprofit" },
  { value: "professional", label: "Professional organisation" }, { value: "other", label: "Other (describe it)" },
];

/** "Farm · as stated by the organisation". Never presented as verified. */
export function OrganizationTypeBadge({ type }: { type: OrganizationType }) {
  return <span className="ct-curated-badge" title="Chosen by the organisation's owner. Matlao has not verified it.">{type.label} · as stated</span>;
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

/** On the account page: open an AccessLobby organisation, or set its type as its owner. */
export function OrganizationsPanel() {
  const { session } = useSession();
  const enabled = session?.capabilities.organizations === true;
  const inside = session?.account.kind === "organization";
  const list = useResource<{ enabled: boolean; organizations: Listed[] }>(enabled && !inside ? "/api/auth/organizations" : null, session?.user.id ?? "public");
  const [busy, setBusy] = useState("");
  const [issue, setIssue] = useState("");
  if (!session || !enabled) return null;
  if (inside) return session.capabilities.organizationManagement ? <OrganizationTypeForm /> : null;
  async function open(id: string) {
    if (!session || busy) return;
    setBusy(id); setIssue("");
    try { await api("/api/auth/organizations/open", { method: "POST", csrfToken: session.csrfToken, body: { organizationId: id } }); location.replace("/account/"); }
    catch (error) { setIssue(errorText(error)); setBusy(""); }
  }
  const items = list.data?.organizations ?? [];
  return <section className="ct-form-section"><h2>Your organisations</h2>
    <p className="ct-field-note">Organisations you belong to in AccessLobby. Open one to post and act for it in Matlao. Your role comes from AccessLobby.</p>
    {list.loading && !list.data ? <p className="ct-muted">Checking AccessLobby…</p> : list.error ? <p className="ct-error-text" role="alert">{list.error}</p> : !items.length ? <p className="ct-muted">You are not a member of any organisation in AccessLobby.</p> :
      <ul className="ct-moderation-list">{items.map(item => <li key={item.id}>
        <strong>{item.name}</strong>{item.type && <> <OrganizationTypeBadge type={item.type} /></>}
        <p className="ct-field-note">{ROLE[item.role]}{!item.accountId ? " · not on Matlao yet" : ""}</p>
        {item.canOpen ? <button className="ct-button ct-button-soft" type="button" disabled={Boolean(busy)} onClick={() => void open(item.id)}>{busy === item.id ? "Opening…" : item.accountId ? "Act for this organisation" : "Bring this organisation to Matlao"}</button>
          : <small className="ct-field-note">An owner or administrator must bring it to Matlao first.</small>}
      </li>)}</ul>}
    {issue && <p className="ct-error-text" role="alert">{issue}</p>}
  </section>;
}

function OrganizationTypeForm() {
  const { session, refresh } = useSession();
  const current = session?.account.organizationType ?? null;
  const [type, setType] = useState(current?.type ?? "");
  const [label, setLabel] = useState(current?.type === "other" ? current.label : "");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [receipt, setReceipt] = useState("");
  async function save() {
    if (!session || busy || !type) return;
    setBusy(true); setIssue(""); setReceipt("");
    try {
      await api("/api/auth/organization-type", { method: "PUT", csrfToken: session.csrfToken, body: type === "other" ? { type, label } : { type } });
      setReceipt("Saved. Your profile shows this type as stated by your organisation.");
      refresh();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <section className="ct-form-section"><h2>Organisation type</h2>
    <p className="ct-field-note">Choose what kind of organisation this is. It shows on your profile as stated by you; Matlao does not verify it.</p>
    <label>Type <select value={type} onChange={event => setType(event.target.value)}><option value="">Choose a type</option>{ORGANIZATION_TYPES.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
    {type === "other" && <label>Describe it <input value={label} maxLength={40} onChange={event => setLabel(event.target.value)} /></label>}
    <p><button className="ct-button" type="button" disabled={busy || !type || (type === "other" && label.trim().length < 2)} onClick={() => void save()}>{busy ? "Saving…" : "Save type"}</button></p>
    {receipt && <p className="ct-field-note" role="status">{receipt}</p>}
    {issue && <p className="ct-error-text" role="alert">{issue}</p>}
  </section>;
}
