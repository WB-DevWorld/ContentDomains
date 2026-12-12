"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { viewerScope } from "./social-scope";
import { Loading, Problem } from "./Shell";

// AI provider keys and the automatic-articles switch, set by admins in Matlao (M-046).
// Keys are write-only: the page only ever receives their last four characters.
type Source = "matlao" | "server" | "none";
type Key = { provider: "openai" | "anthropic"; label: string; usedFor: string;
  saved: { last4: string; updatedAt: string; updatedBy: string | null } | null;
  serverHasKey: boolean | null; inEffect: Source | null; unreadable: boolean };
type View = {
  storageReady: boolean; workerCanRead: boolean | null; workerReportedAt: string | null; keys: Key[];
  autoArticles: { saved: { enabled: boolean; updatedAt: string; updatedBy: string | null } | null; server: boolean | null; inEffect: boolean | null; source: "matlao" | "server" | null };
};

const when = (value: string) => new Date(value).toLocaleString();
const inEffectText = (key: Key) => key.inEffect === "matlao" ? `In use: the key saved in Matlao, ending …${key.saved?.last4 ?? ""}.`
  : key.inEffect === "server" ? "In use: the key on the server." : key.inEffect === "none" ? "No key is in use. Features that need it wait." : "Not known yet: the worker has not reported.";

export default function AiKeys() {
  return <AccountRequired><AiKeysContent /></AccountRequired>;
}

function AiKeysContent() {
  const { session } = useSession();
  const allowed = session?.capabilities.platformSettings === true;
  const result = useResource<View>(allowed ? "/api/admin/settings/keys" : null, viewerScope(session));
  const [view, setView] = useState<View | null>(null);
  const [entry, setEntry] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [issue, setIssue] = useState("");
  const [receipt, setReceipt] = useState("");
  const [confirming, setConfirming] = useState("");
  useEffect(() => { if (result.data) setView(result.data); }, [result.data]);

  if (!session) return <div className="ct-page"><Loading text="Checking your account…" /></div>;
  if (!allowed) return <div className="ct-page"><div className="ct-empty"><h1>This page isn’t available for your account.</h1><Link className="ct-button" href="/">Return to the feed</Link></div></div>;
  if (result.error) return <div className="ct-page"><Problem message={result.error} retry={result.reload} /></div>;
  if (!view) return <div className="ct-page"><Loading text="Opening keys and automatic articles…" /></div>;

  async function run(label: string, path: string, method: "PUT" | "DELETE", body: unknown, done: string) {
    if (!session) return;
    setBusy(label); setIssue(""); setReceipt("");
    try {
      const next = await api<View>(path, { method, csrfToken: session.csrfToken, body });
      setView(next); setReceipt(done);
      if (label.startsWith("save-")) setEntry(current => ({ ...current, [label.slice(5)]: "" }));
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(""); }
  }
  const auto = view.autoArticles;
  const autoChoice = auto.saved ? (auto.saved.enabled ? "on" : "off") : "server";

  return <div className="ct-page ct-settings-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Admin settings</span><h1>Keys and automatic articles</h1>
      <p>Add the AI providers’ keys and choose whether the AI writer adds articles to new posts. A value saved here is used instead of the server’s. Every change asks for your password and is recorded in the audit log.</p></div></header>

    {!view.storageReady && <section className="ct-info is-warning" role="status"><strong>Saving keys here is not set up on this server yet.</strong><p>The operator adds MATLAO_SETTINGS_ENCRYPTION_KEY to the API and worker once. Until then, keys can only be set on the server.</p></section>}
    {view.storageReady && view.workerCanRead === false && <section className="ct-info is-warning" role="status"><strong>The worker cannot read keys saved here.</strong><p>It needs the same MATLAO_SETTINGS_ENCRYPTION_KEY as the API. Ask the operator to add it and restart the worker.</p></section>}
    {view.workerReportedAt && <p className="ct-field-note">Worker last reported {when(view.workerReportedAt)}. Changes take effect at its next job, and this page shows them within a minute.</p>}

    {view.keys.map(key => <section key={key.provider} className="ct-form-section" aria-labelledby={"key-" + key.provider}>
      <h2 id={"key-" + key.provider}>{key.label} key</h2>
      <p className="ct-field-note">Used for: {key.usedFor}.</p>
      <p><strong>{inEffectText(key)}</strong></p>
      {key.unreadable && <p className="ct-error-text">The saved key could not be read by the worker, so it is not in use. Save it again, or ask the operator to check MATLAO_SETTINGS_ENCRYPTION_KEY.</p>}
      <p className="ct-field-note">
        {key.saved ? `Saved in Matlao: ending …${key.saved.last4}, by ${key.saved.updatedBy ?? "an admin"} on ${when(key.saved.updatedAt)}.` : "No key saved in Matlao."}
        {key.serverHasKey === null ? "" : key.serverHasKey ? " The server also has a key, used if you remove this one." : " The server has no key."}
      </p>
      <form className="ct-form" onSubmit={event => { event.preventDefault(); void run("save-" + key.provider, "/api/admin/settings/keys/" + key.provider, "PUT", { key: entry[key.provider] ?? "" }, `${key.label} key saved. Only its last four characters are shown from now on.`); }}>
        <label>{key.saved ? "Replace with a new key" : "Paste the key"} <input type="password" autoComplete="off" spellCheck={false} value={entry[key.provider] ?? ""} onChange={event => setEntry({ ...entry, [key.provider]: event.target.value })} disabled={!view.storageReady} /></label>
        <div className="ct-actions">
          <button className="ct-button" type="submit" disabled={!!busy || !view.storageReady || !(entry[key.provider] ?? "").trim()}>{busy === "save-" + key.provider ? "Saving…" : key.saved ? "Replace key" : "Save key"}</button>
          {key.saved && confirming !== key.provider && <button className="ct-button ct-button-soft" type="button" disabled={!!busy} onClick={() => setConfirming(key.provider)}>Remove key</button>}
        </div>
        {key.saved && confirming === key.provider && <div className="ct-password-check" role="alert">
          <p><strong>Remove the {key.label} key ending …{key.saved.last4} from Matlao?</strong> {key.serverHasKey ? "The server’s key will be used instead." : "Features that need it will wait until a key is added."} You can save it again later.</p>
          <div className="ct-actions">
            <button className="ct-button" type="button" disabled={!!busy} onClick={() => { setConfirming(""); void run("remove-" + key.provider, "/api/admin/settings/keys/" + key.provider, "DELETE", undefined, `${key.label} key removed from Matlao.`); }}>{busy === "remove-" + key.provider ? "Removing…" : "Remove key"}</button>
            <button className="ct-button ct-button-soft" type="button" onClick={() => setConfirming("")}>Keep it</button>
          </div>
        </div>}
      </form>
    </section>)}

    <section className="ct-form-section" aria-labelledby="auto-articles">
      <h2 id="auto-articles">Automatic articles</h2>
      <p><strong>{auto.inEffect === null ? "Not known yet: the worker has not reported." : auto.inEffect ? "On: the AI writer adds an article to each new post." : "Off: posts go live and staff add the articles."}</strong></p>
      <p className="ct-field-note">{auto.saved ? `Set ${auto.saved.enabled ? "on" : "off"} in Matlao by ${auto.saved.updatedBy ?? "an admin"} on ${when(auto.saved.updatedAt)}.` : "Following the server’s setting."}
        {auto.server === null ? "" : ` The server’s setting is ${auto.server ? "on" : "off"}.`} Turning it on uses paid AI services; the switches and monthly budget on <Link className="ct-text-link" href="/admin/settings/ai/">AI and costs</Link> still apply.</p>
      <fieldset className="ct-choice-row"><legend>Choose</legend>
        {(["on", "off", "server"] as const).map(choice => <label key={choice} className="ct-check"><input type="radio" name="auto-articles" checked={autoChoice === choice} disabled={!!busy}
          onChange={() => void run("auto", "/api/admin/settings/keys/auto-articles", "PUT", { enabled: choice === "server" ? null : choice === "on" },
            choice === "server" ? "Automatic articles now follow the server’s setting." : `Automatic articles turned ${choice}.`)} />
          <span>{choice === "on" ? "On" : choice === "off" ? "Off" : "Use the server’s setting"}</span></label>)}
      </fieldset>
    </section>

    {issue && <Problem message={issue} />}
    {receipt && <p className="ct-success-text" role="status">{receipt}</p>}
  </div>;
}
