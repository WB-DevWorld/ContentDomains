"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { useSession } from "./session";
import { viewerScope } from "./social-scope";
import { Problem } from "./Shell";

// The automatic-articles switch (M-046), moved from Keys to Automatic articles by M-101
// so the switch sits with the writer it controls. Same endpoints as before.
type Auto = { saved: { enabled: boolean; updatedAt: string; updatedBy: string | null } | null; server: boolean | null; inEffect: boolean | null; source: "matlao" | "server" | null };
type View = { autoArticles: Auto };
const when = (value: string) => new Date(value).toLocaleString();

export function AutoArticlesSwitch() {
  const { session } = useSession();
  const result = useResource<View>(session?.capabilities.platformSettings ? "/api/admin/settings/keys" : null, viewerScope(session));
  const [auto, setAuto] = useState<Auto | null>(null);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [receipt, setReceipt] = useState("");
  useEffect(() => { if (result.data) setAuto(result.data.autoArticles); }, [result.data]);
  if (!auto) return result.error ? <Problem message={result.error} retry={result.reload} /> : null;
  const choice = auto.saved ? (auto.saved.enabled ? "on" : "off") : "server";
  async function choose(next: "on" | "off" | "server") {
    if (!session) return;
    setBusy(true); setIssue(""); setReceipt("");
    try {
      const view = await api<View>("/api/admin/settings/keys/auto-articles", { method: "PUT", csrfToken: session.csrfToken, body: { enabled: next === "server" ? null : next === "on" } });
      setAuto(view.autoArticles);
      setReceipt(next === "server" ? "Automatic articles now follow the server’s setting." : `Automatic articles turned ${next}.`);
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <section className="ct-form-section" aria-labelledby="auto-articles">
    <h2 id="auto-articles">Automatic articles</h2>
    <p><strong>{auto.inEffect === null ? "Not known yet: the worker has not reported." : auto.inEffect ? "On: the AI writer adds an article to each new post." : "Off: posts go live and staff add the articles."}</strong></p>
    <p className="ct-field-note">{auto.saved ? `Set ${auto.saved.enabled ? "on" : "off"} in Matlao by ${auto.saved.updatedBy ?? "an admin"} on ${when(auto.saved.updatedAt)}.` : "Following the server’s setting."}
      {auto.server === null ? "" : ` The server’s setting is ${auto.server ? "on" : "off"}.`} Turning it on uses paid AI services; the switches and monthly budget in <Link className="ct-text-link" href="/admin/settings/ai/">Features and costs</Link> still apply, and the writers need a key in <Link className="ct-text-link" href="/admin/settings/keys/">Keys</Link>.</p>
    <fieldset className="ct-choice-row"><legend>Choose</legend>
      {(["on", "off", "server"] as const).map(option => <label key={option} className="ct-check"><input type="radio" name="auto-articles" checked={choice === option} disabled={busy}
        onChange={() => void choose(option)} />
        <span>{option === "on" ? "On" : option === "off" ? "Off" : "Use the server’s setting"}</span></label>)}
    </fieldset>
    {issue && <Problem message={issue} />}
    {receipt && <p className="ct-success-text" role="status">{receipt}</p>}
  </section>;
}
