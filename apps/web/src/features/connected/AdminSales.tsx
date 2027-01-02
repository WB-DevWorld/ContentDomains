"use client";
import { useEffect, useState } from "react";
import { api, errorText } from "./api";
import { SALES, SALE_LABEL, UNKNOWN, salesChanges, salesRows, soldAt, withSale, type SalesCountries } from "./sales";
import { SavedNote } from "./saved-note";
import "./shop-availability.css";
import "./admin-sales.css";

// Admin › Countries › What is sold (M-235): plans, promotions and sponsored pages each have a switch for
// every country, beside who may join from there. Apart from the Shop's own switches, and saved on its own.
export type SalesView = { settings: SalesCountries; updatedAt: string | null };
type Country = { code: string; name: string; signup: "open" | "invite" | "closed" };
const SIGNUP = { open: "Anyone can join", invite: "Join by invitation", closed: "Nobody can join yet" };

export function AdminSales({ sales, countries, ruled, members, seenIn, csrfToken, reload }: { sales: SalesView; countries: Country[]; ruled: string[]; members: { code: string; members: number }[]; seenIn: { name: string } | null; csrfToken: string; reload: () => void }) {
  const [draft, setDraft] = useState(sales.settings);
  const [added, setAdded] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [receipt, setReceipt] = useState("");
  // Only a newer save replaces what is being changed here; saving the sign-up rules below does not.
  useEffect(() => { setDraft(sales.settings); }, [sales.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const byCode = new Map(countries.map(country => [country.code, country]));
  const name = (code: string) => byCode.get(code)?.name ?? code;
  const rows = salesRows([sales.settings, draft], [...ruled, ...added], name);
  const changes = salesChanges(sales.settings, draft, rows, name);
  const closes = changes.some(change => change.endsWith(" off"));

  async function save() {
    if (busy || !changes.length) return;
    setBusy(true); setIssue(""); setReceipt("");
    try {
      await api("/api/admin/countries/sales", { method: "PUT", csrfToken, body: { ...draft, updatedAt: sales.updatedAt } });
      setReceipt("Saved. It counts from the next payment on."); reload();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  const row = (code: string) => {
    const id = "sc-" + (code || "unknown");
    const country = byCode.get(code);
    const here = members.find(item => item.code === code)?.members ?? 0;
    return <li className="sc-row" key={id}>
      <div><strong id={id}>{code === UNKNOWN ? "Country not known" : name(code)}</strong>
        <small>{code === UNKNOWN ? "No country from the network or the account" : `${country ? SIGNUP[country.signup] : ""}${here ? ` · ${here.toLocaleString("en-GH")} ${here === 1 ? "member" : "members"}` : ""}`}</small></div>
      <div className="sc-switches">{SALES.map(sale => <div key={sale}><span id={`${id}-${sale}`}>{SALE_LABEL[sale]}</span>
        <button type="button" role="switch" className="ct-switch" aria-checked={soldAt(draft, sale, code)} aria-labelledby={`${id} ${id}-${sale}`} disabled={busy}
          onClick={() => { setReceipt(""); setIssue(""); setDraft(withSale(draft, sale, code, !soldAt(draft, sale, code))); }}><span aria-hidden="true" /></button></div>)}</div>
    </li>;
  };
  return <section className="ap-section" aria-labelledby="sc-title"><h2 id="sc-title">What is sold where</h2>
    <SavedNote issue={issue} receipt={receipt} />
    <p className="ap-hint">Matlao stays free to use everywhere. These switches say where people can pay, and the server refuses a payment where a switch is off. They don’t touch the Shop, or the countries a promotion can be shown in.</p>
    <p className="ap-hint">A person’s country is where they connect from and the one on their account. If either is off, they can’t buy. {seenIn ? `You are seen in ${seenIn.name}.` : "Where people connect from can’t be told right now, so only the country on the account counts."}</p>
    <ul className="av-list">{rows.map(row)}{row(UNKNOWN)}</ul>
    <label className="ct-field">Add a country<select value="" disabled={busy} onChange={event => { if (event.target.value) setAdded([...added, event.target.value]); }}><option value="">Choose a country</option>{countries.filter(country => !rows.includes(country.code)).map(country => <option key={country.code} value={country.code}>{country.name}</option>)}</select></label>
    <p className="ap-hint">Plans include extra team seats and Data &amp; Intelligence. Where nothing is on, people can’t add money to their wallet either.</p>
    {changes.length > 0 && <div className="av-save" role="region" aria-label="Changes not saved"><div><strong>After saving: {changes.slice(0, 4).join(", ")}{changes.length > 4 ? ` and ${changes.length - 4} more` : ""}</strong>
      {closes && <small>What people have already paid for keeps running. They can’t buy more or renew while it is off.</small>}</div>
      <div className="ct-actions"><button type="button" className="ct-button" disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save what is sold"}</button>
        <button type="button" className="ct-button ct-button-soft" disabled={busy} onClick={() => { setDraft(sales.settings); setIssue(""); }}>Undo</button></div></div>}
  </section>;
}
