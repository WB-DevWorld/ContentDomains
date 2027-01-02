"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { AdminSales, type SalesView } from "./AdminSales";
import { NumberBox } from "./number-box";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { viewerScope } from "./social-scope";
import { Loading, Problem } from "./Shell";

// Admin › Countries (M-129): who can create a profile from each country, what is sold
// there (M-235), and the currency members there see. Countries with no rule follow the Invites page's sign-up switch.
type Access = "default" | "open" | "invite" | "closed";
type Rule = { access: Access; currency: string | null };
type Settings = {
  currencies: string[]; defaultCurrency: string; unknownAccess: Access; rules: Record<string, Rule>; rates: Record<string, number>;
  rateSetAt: Record<string, string>; rateUpdates: "manual" | "daily"; rateMarginPercent: number; rateHoldPercent: number; rateMaxAgeDays: number;
};
type RateCheck = { checkedAt: string; sourceUpdatedAt: string | null; proposed: Record<string, number>; applied: string[]; held: { code: string; from: number; to: number }[]; automatic: boolean; error?: string };
type View = {
  settings: Settings;
  globalInviteOnly: boolean;
  countries: { code: string; name: string; signup: "open" | "invite" | "closed"; currency: string }[];
  members: { code: string; name: string; members: number }[];
  membersWithoutCountry: number;
  updatedAt: string | null;
  staleRates: string[];
  rateCheck: RateCheck | null;
  rateSource: string;
  sales: SalesView;
  seenIn: { code: string; name: string } | null;
};
const ACCESS: { value: Access; label: string }[] = [
  { value: "default", label: "Same as Invites page" },
  { value: "open", label: "Open to everyone" },
  { value: "invite", label: "By invitation" },
  { value: "closed", label: "Not open yet" },
];
const days = (iso: string) => Math.floor((Date.now() - Date.parse(iso)) / 86_400_000);
const age = (iso: string) => { const d = days(iso); return d <= 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`; };
const SIGNUP: Record<string, string> = { open: "Open", invite: "By invitation", closed: "Not open yet" };

export default function AdminCountries() {
  return <AccountRequired><AdminCountriesContent /></AccountRequired>;
}

function AdminCountriesContent() {
  const { session } = useSession();
  const allowed = session?.capabilities.platformSettings === true;
  const result = useResource<View>(allowed ? "/api/admin/countries" : null, viewerScope(session));
  const [draft, setDraft] = useState<Settings | null>(null);
  const [currencies, setCurrencies] = useState("");
  const [adding, setAdding] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [done, setDone] = useState("");
  const [checking, setChecking] = useState(false);
  const [checkIssue, setCheckIssue] = useState("");
  const [renew, setRenew] = useState<string[]>([]);
  const data = result.data;
  // A reload (after reading today's rates) keeps edits not yet saved.
  const shown = useRef<Settings | null>(null);
  useEffect(() => {
    if (!data) return;
    const before = shown.current;
    const untouched = !draft || (JSON.stringify(draft) === JSON.stringify(before) && currencies === before?.currencies.join(", "));
    shown.current = data.settings;
    if (untouched) { setDraft(data.settings); setCurrencies(data.settings.currencies.join(", ")); setRenew([]); return; }
    // Edits are kept, but a rate staff did not touch takes the server's newer value and date, so
    // saving never puts back the older rate (M-214 review).
    const rates = { ...draft.rates };
    for (const code of new Set([...Object.keys(before?.rates ?? {}), ...Object.keys(data.settings.rates)])) {
      if (draft.rates?.[code] !== before?.rates[code]) continue;
      if (data.settings.rates[code]) rates[code] = data.settings.rates[code]; else delete rates[code];
    }
    setDraft({ ...draft, rates, rateSetAt: data.settings.rateSetAt });
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!session) return <div className="ct-page"><Loading text="Checking your account…" /></div>;
  if (!allowed) return <div className="ct-page"><div className="ct-empty"><h1>This page isn’t available for your account.</h1><Link className="ct-button" href="/">Return to the feed</Link></div></div>;
  if (result.error) return <div className="ct-page"><Problem message={result.error} retry={result.reload} /></div>;
  if (!data || !draft) return <div className="ct-page"><Loading text="Opening countries…" /></div>;
  const names = new Map(data.countries.map(c => [c.code, c.name]));
  const listed = currencies.split(/[\s,]+/).map(c => c.trim().toUpperCase()).filter(Boolean);
  const currenciesValid = listed.length > 0 && listed.length <= 12 && listed.every(c => /^[A-Z]{3}$/.test(c)) && listed.includes("GHS");
  const rates = Object.fromEntries(Object.entries(draft.rates ?? {}).filter(([code, rate]) => listed.includes(code) && code !== "GHS" && rate > 0));
  const next: Settings = { ...draft, currencies: [...new Set(listed)], rates };
  const dirty = renew.length > 0 || JSON.stringify(next) !== JSON.stringify(data.settings);
  const ruleCodes = Object.keys(draft.rules).sort((a, b) => (names.get(a) ?? a).localeCompare(names.get(b) ?? b));
  const setRule = (code: string, change: Partial<Rule>) => setDraft({ ...draft, rules: { ...draft.rules, [code]: { ...draft.rules[code]!, ...change } } });
  const removeRule = (code: string) => { const rules = { ...draft.rules }; delete rules[code]; setDraft({ ...draft, rules }); };
  async function checkRates() {
    if (!session || checking) return;
    setChecking(true); setCheckIssue("");
    try { await api("/api/admin/countries/rates/check", { method: "POST", csrfToken: session.csrfToken }); result.reload(); }
    catch (error) { setCheckIssue(errorText(error)); }
    finally { setChecking(false); }
  }
  const check = data.rateCheck;
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!session || busy || !dirty || !currenciesValid) return;
    setBusy(true); setIssue(""); setDone("");
    try { await api("/api/admin/countries", { method: "PUT", csrfToken: session.csrfToken, body: { ...next, loadedRates: shown.current?.rates ?? {}, renewRates: renew } }); setDone("Saved. New sign-ups follow these rules now."); setRenew([]); shown.current = draft; result.reload(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <div className="ct-page ct-settings-page ap-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Admin</span><h1>Countries</h1>
      <p>Who can create a profile from each country, what they can buy, and the currency they see. A country with no rule here follows the sign-up switch on the <Link className="ct-text-link" href="/admin/invites/">Invites</Link> page, which is now {data.globalInviteOnly ? "by invitation" : "open to everyone"}.</p></div></header>
    <AdminSales sales={data.sales} countries={data.countries} ruled={Object.keys(data.settings.rules)} members={data.members} seenIn={data.seenIn} csrfToken={session.csrfToken} reload={result.reload} />
    <form onSubmit={event => void save(event)}>
      <section className="ap-section" aria-labelledby="co-money"><h2 id="co-money">Currencies</h2>
        <div className="ap-rules">
          <label className="ct-field">Currencies Matlao prices in<input value={currencies} onChange={event => setCurrencies(event.target.value)} aria-invalid={!currenciesValid} placeholder="GHS, USD" /></label>
          <label className="ct-field">Currency for other countries<select value={draft.defaultCurrency} onChange={event => setDraft({ ...draft, defaultCurrency: event.target.value })}>{next.currencies.filter(c => /^[A-Z]{3}$/.test(c)).map(c => <option key={c} value={c}>{c}</option>)}</select></label>
          <label className="ct-field">When the country is unknown<select value={draft.unknownAccess} onChange={event => setDraft({ ...draft, unknownAccess: event.target.value as Access })}>{ACCESS.map(a => <option key={a.value} value={a.value}>{a.label}</option>)}</select></label>
        </div>
        {next.currencies.filter(c => c !== "GHS" && /^[A-Z]{3}$/.test(c)).length > 0 && <div className="ap-rules">{next.currencies.filter(c => c !== "GHS" && /^[A-Z]{3}$/.test(c)).map(c => {
          const setAt = data.settings.rates[c] === draft.rates?.[c] ? data.settings.rateSetAt[c] : undefined;
          const stale = data.staleRates.includes(c) && data.settings.rates[c] === draft.rates?.[c];
          const proposed = check?.proposed[c];
          return <div key={c}>
            <label className="ct-field">Cedis for {c} 1<NumberBox min={0} decimals={6} value={draft.rates?.[c] ?? ""} placeholder="Not set" aria-invalid={stale} onLimit={value => setDraft({ ...draft, rates: { ...draft.rates, [c]: value ?? NaN } })} /></label>
            <small className={stale ? "ct-error-text" : "ct-field-note"}>{setAt ? `Set ${age(setAt)}.` : draft.rates?.[c] ? "Dated when you save." : "Members see cedi prices."}{stale ? ` Older than ${data.settings.rateMaxAgeDays} days, so members see cedi prices until it is set again.` : ""}</small>
            {stale && !renew.includes(c) && <button className="ct-text-button" type="button" onClick={() => setRenew([...renew, c])}>It is still right: use it again</button>}
            {renew.includes(c) && <small className="ct-field-note">Dated today when you save.</small>}
            {proposed && proposed !== draft.rates?.[c] && <button className="ct-text-button" type="button" onClick={() => setDraft({ ...draft, rates: { ...draft.rates, [c]: proposed } })}>Use today’s {proposed.toLocaleString(undefined, { maximumFractionDigits: 4 })}</button>}
          </div>; })}</div>}
        <div className="ap-rules">
          <label className="ct-field">Rate updates<select value={draft.rateUpdates} onChange={event => setDraft({ ...draft, rateUpdates: event.target.value as Settings["rateUpdates"] })}><option value="manual">Only when staff set them</option><option value="daily">Every day, automatically</option></select></label>
          <label className="ct-field">Margin on daily rates (%)<NumberBox min={0} max={20} decimals={2} value={draft.rateMarginPercent} onNumber={value => setDraft({ ...draft, rateMarginPercent: value })} /></label>
          <label className="ct-field">A daily move above this waits for you (%)<NumberBox min={1} max={50} decimals={2} value={draft.rateHoldPercent} onNumber={value => setDraft({ ...draft, rateHoldPercent: value })} /></label>
          <label className="ct-field">A rate is used for (days)<NumberBox min={1} max={90} value={draft.rateMaxAgeDays} onNumber={value => setDraft({ ...draft, rateMaxAgeDays: value })} /></label>
        </div>
        <div className="ap-save"><button className="ct-button ct-button-soft" type="button" disabled={checking} onClick={() => void checkRates()}>{checking ? "Reading today’s rates…" : "Read today’s rates"}</button></div>
        {check && <p className="ct-admin-meta" role="status">{check.error ? `The last read, ${age(check.checkedAt)}, failed: ${check.error}.` : `Last read ${age(check.checkedAt)}${check.sourceUpdatedAt ? ` (rates of ${new Date(check.sourceUpdatedAt).toLocaleDateString()})` : ""}. ${check.applied.length ? `Applied: ${check.applied.join(", ")}.` : check.automatic ? "Nothing changed." : "Shown only: rate updates are set to staff."}`}{check.held.filter(h => draft.rates?.[h.code] === h.from).map(h => ` ${h.code} moved from ${h.from} to ${h.to}, more than ${data.settings.rateHoldPercent}%: check it and use it above if it is right.`).join("")} <a className="ct-text-link" href="https://www.exchangerate-api.com" target="_blank" rel="noreferrer">{data.rateSource}</a></p>}
        {checkIssue && <Problem message={checkIssue} />}
        <small className="ct-field-note">Payments are always taken in cedis. A currency with a rate shows members its own prices from the Plans page, and they are charged the cedi equivalent at this rate. Daily updates read the day’s rate once a day, add the margin (for the card fee and the day’s movement) and apply it; a bigger move than your limit waits here, and Alerts tells you. A rate older than its days is not used: members then see and pay cedi prices, so a forgotten rate never undercharges. Without a rate, members see and pay cedi prices. Three-letter codes, GHS always included. Prices in each currency are set on the Plans and Promotions pages as they gain them. The country comes from the visitor’s network, and members can change theirs in their settings.</small>
      </section>
      <section className="ap-section" aria-labelledby="co-rules"><h2 id="co-rules">Country rules</h2>
        {ruleCodes.length === 0 ? <p className="ct-muted">No country has its own rule. Everyone follows the Invites page.</p> : <div className="ct-admin-table-wrap"><table className="ct-admin-table">
          <thead><tr><th scope="col">Country</th><th scope="col">Sign-up</th><th scope="col">Currency</th><th scope="col"><span className="ct-invite-sr">Remove</span></th></tr></thead>
          <tbody>{ruleCodes.map(code => { const rule = draft.rules[code]!; return <tr key={code}>
            <th scope="row">{names.get(code) ?? code} <small className="ct-muted">{code}</small></th>
            <td><select aria-label={`Sign-up from ${names.get(code) ?? code}`} value={rule.access} onChange={event => setRule(code, { access: event.target.value as Access })}>{ACCESS.map(a => <option key={a.value} value={a.value}>{a.label}</option>)}</select></td>
            <td><select aria-label={`Currency in ${names.get(code) ?? code}`} value={rule.currency ?? ""} onChange={event => setRule(code, { currency: event.target.value || null })}><option value="">{draft.defaultCurrency} (other countries)</option>{next.currencies.filter(c => /^[A-Z]{3}$/.test(c)).map(c => <option key={c} value={c}>{c}</option>)}</select></td>
            <td><button className="ct-text-button" type="button" onClick={() => removeRule(code)}>Remove</button></td>
          </tr>; })}</tbody>
        </table></div>}
        <div className="ap-rules">
          <label className="ct-field">Add a country<select value={adding} onChange={event => setAdding(event.target.value)}><option value="">Choose a country</option>{data.countries.filter(c => !draft.rules[c.code]).map(c => <option key={c.code} value={c.code}>{c.name}</option>)}</select></label>
          <div className="ap-save"><button className="ct-button ct-button-soft" type="button" disabled={!adding} onClick={() => { setDraft({ ...draft, rules: { ...draft.rules, [adding]: { access: "open", currency: null } } }); setAdding(""); }}>Add rule</button></div>
        </div>
      </section>
      <div className="ap-save"><button className="ct-button" type="submit" disabled={busy || !dirty || !currenciesValid}>{busy ? "Saving…" : "Save"}</button></div>
      <p className="ct-admin-meta">Members who already have an account are never affected by a sign-up rule. Saving asks you to confirm it’s you if you haven’t done so recently, and is recorded under your name.{data.updatedAt ? ` Last changed ${new Date(data.updatedAt).toLocaleString()}.` : " Until you save here, Ghana uses cedis and other countries US dollars."}</p>
      {issue && <Problem message={issue} />}
      {done && <p className="ct-success-text" role="status">{done}</p>}
    </form>
    <section className="ap-section" aria-labelledby="co-members"><h2 id="co-members">Members by country</h2>
      {data.members.length === 0 ? <p className="ct-muted">No member has a country yet.</p> : <div className="ct-admin-table-wrap"><table className="ct-admin-table">
        <thead><tr><th scope="col">Country</th><th scope="col">Members</th><th scope="col">Sign-up now</th></tr></thead>
        <tbody>{data.members.map(m => <tr key={m.code}><th scope="row">{m.name}</th><td>{m.members.toLocaleString()}</td><td>{SIGNUP[data.countries.find(c => c.code === m.code)?.signup ?? ""] ?? "—"}</td></tr>)}</tbody>
      </table></div>}
      <small className="ap-hint">{data.membersWithoutCountry.toLocaleString()} personal accounts have no country yet. They get one the next time they sign in through Matlao’s network edge, or when they choose one.</small>
    </section>
  </div>;
}
