"use client";
import { useState, type FormEvent } from "react";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { useSession } from "./session";
import { viewerScope } from "./social-scope";
import { Loading, Problem } from "./Shell";

// Country, currency and time zone (M-129). Read only when the member opens it, so the
// account page keeps its first-screen reads (M-111).
type Locale = { country: string | null; countryName: string | null; countrySource: string | null; currency: string | null; shownCurrency: string; timeZone: string | null; currencies: string[] };
type Countries = { countries: { code: string; name: string }[]; currencies: string[] };

const zones = (): string[] => {
  try { return (Intl as unknown as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf?.("timeZone") ?? []; } catch { return []; }
};
const browserZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch { return ""; } };

export function LocaleSetting() {
  const [open, setOpen] = useState(false);
  return <li className="ct-settings-locale">
    <div><strong>Country and currency</strong><small>Where you live sets the currency you see prices in and the time zone for dates. Matlao suggests it from your connection; you can change it.</small></div>
    {open ? <LocaleForm close={() => setOpen(false)} /> : <button className="ct-text-button" type="button" onClick={() => setOpen(true)}>Change</button>}
  </li>;
}

function LocaleForm({ close }: { close: () => void }) {
  const { session, refresh } = useSession();
  const mine = useResource<Locale>("/api/account/locale", viewerScope(session));
  const list = useResource<Countries>("/api/countries");
  // What the member changed here; anything else shows as it is saved.
  const [edited, setEdited] = useState<{ country?: string; currency?: string; timeZone?: string }>({});
  const country = edited.country ?? mine.data?.country ?? "";
  const currency = edited.currency ?? mine.data?.currency ?? "";
  const timeZone = edited.timeZone ?? mine.data?.timeZone ?? browserZone();
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [done, setDone] = useState("");
  if (mine.error || list.error) return <Problem message={mine.error || list.error} retry={() => { mine.reload(); list.reload(); }} />;
  if (!mine.data || !list.data) return <Loading text="Opening your country…" />;
  const allZones = zones();
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!session || busy) return;
    setBusy(true); setIssue(""); setDone("");
    try {
      const saved = await api<Locale>("/api/account/locale", { method: "PUT", csrfToken: session.csrfToken, body: { country: country || null, currency: currency || null, timeZone: timeZone || null } });
      setDone(`Saved. Plan prices show in ${saved.shownCurrency}.${currency && currency !== saved.shownCurrency ? ` Matlao has no ${currency} prices yet; you’ll see them once it does.` : ""}`); mine.reload();
      // The session names the country, and phone fields and Studio open on it.
      refresh();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <form className="ct-confirm" onSubmit={event => void save(event)}>
    <label className="ct-field">Country<select value={country} onChange={event => setEdited(now => ({ ...now, country: event.target.value }))}><option value="">Not set</option>{list.data.countries.map(c => <option key={c.code} value={c.code}>{c.name}</option>)}</select></label>
    <label className="ct-field">Currency<select value={currency} onChange={event => setEdited(now => ({ ...now, currency: event.target.value }))}><option value="">Follow my country</option>{mine.data.currencies.map(c => <option key={c} value={c}>{c}</option>)}</select></label>
    <label className="ct-field">Time zone{allZones.length
      ? <select value={timeZone} onChange={event => setEdited(now => ({ ...now, timeZone: event.target.value }))}><option value="">Not set</option>{allZones.map(z => <option key={z} value={z}>{z.replaceAll("_", " ")}</option>)}</select>
      : <input value={timeZone} onChange={event => setEdited(now => ({ ...now, timeZone: event.target.value }))} placeholder="Africa/Accra" />}</label>
    <div className="ct-actions"><button className="ct-button" type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</button><button className="ct-text-button" type="button" onClick={close}>Close</button></div>
    {issue && <p role="alert" className="ct-error-text">{issue}</p>}
    {done && <p role="status" className="ct-success-text">{done}</p>}
  </form>;
}
