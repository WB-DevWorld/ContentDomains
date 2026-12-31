"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { NumberBox } from "./number-box";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { viewerScope } from "./social-scope";
import { Loading, Problem } from "./Shell";
import { AdminHeading } from "./AdminHub";
import { AutoArticlesSwitch } from "./AutoArticlesSwitch";

// Admin settings for automatic articles (M-019). An admin chooses ChatGPT or Claude,
// the model, and confirms the prices used for cost estimates. Keys stay on the server.
type Provider = "openai" | "anthropic";
type Price = { inputPerMillion: number; outputPerMillion: number };
type Settings = { writer: Provider; models: Record<Provider, string>; prices: Record<string, Price>; transcriptionPerMinute: number };
type ModelOption = { model: string; label: string; listPrice: Price; price: Price; estimatePerArticle: number };
type ProviderOption = { provider: Provider; name: string; keyVariable: string; models: ModelOption[] };
type SettingsView = {
  settings: Settings; version: number; saved: boolean; updatedAt: string | null; pricesCheckedOn: string;
  transcription: { provider: string; model: string; label: string; perMinute: number };
  typicalArticle: { audioMinutes: number; inputTokens: number; outputTokens: number };
  options: ProviderOption[];
  worker: { autoArticles: boolean; transcription: boolean; writers: Record<Provider, boolean>; reportedAt: string } | null;
  health?: { jobs: { kind: string; status: string; count: number; oldest: string | null }[]; articlesWriting: number; articlesNeedingStaff: number;
    providerLimit?: { provider: string; reason: "rate_limit" | "credit" | "overloaded"; since: string | null; lastSeen: string | null } | null;
    suggestions?: { level: "action" | "info"; text: string; link?: string }[] };
  lastThirtyDays: { provider: string; model: string; runs: number; published: number; estimatedCostUsd: number; withoutArticleUsd: number }[];
};

const money = (value: number) => "$" + (value < 0.01 ? value.toFixed(4) : value.toFixed(value < 1 ? 3 : 2));

const JOB_LABELS: Record<string, string> = { "publish-post": "Publish a post", "write-article": "Write an article", "regenerate-article": "Rewrite an article" };

export default function ArticleSettings({ embedded = false }: { embedded?: boolean } = {}) {
  return <AccountRequired><ArticleSettingsContent embedded={embedded} /></AccountRequired>;
}

function ArticleSettingsContent({ embedded }: { embedded: boolean }) {
  const { session } = useSession();
  const allowed = session?.capabilities.platformSettings === true;
  const result = useResource<SettingsView>(allowed ? "/api/admin/settings/articles" : null, viewerScope(session));
  const [view, setView] = useState<SettingsView | null>(null);
  const [draft, setDraft] = useState<Settings | null>(null);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [receipt, setReceipt] = useState("");
  useEffect(() => { if (result.data) { setView(result.data); setDraft(result.data.settings); } }, [result.data]);

  if (!session) return <div className="ct-page"><Loading text="Checking your account…" /></div>;
  if (!allowed) return <div className="ct-page"><div className="ct-empty"><h1>This page isn’t available for your account.</h1><Link className="ct-button" href="/">Return to the feed</Link></div></div>;
  if (result.error) return <div className="ct-page"><Problem message={result.error} retry={result.reload} /></div>;
  if (!view || !draft) return <div className="ct-page"><Loading text="Opening article settings…" /></div>;

  function setPrice(model: string, field: keyof Price, value: number) {
    setDraft(current => current && { ...current, prices: { ...current.prices, [model]: { ...current.prices[model], [field]: value } } });
  }
  async function save() {
    if (!session || !draft || !view) return;
    setBusy(true); setIssue(""); setReceipt("");
    try {
      const next = await api<SettingsView>("/api/admin/settings/articles", { method: "PUT", csrfToken: session.csrfToken, body: { version: view.version, settings: draft } });
      setView(next); setDraft(next.settings); setReceipt("Saved. New posts use these settings.");
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }

  const typical = view.typicalArticle;
  const worker = view.worker;
  const totalSpend = view.lastThirtyDays.reduce((sum, row) => sum + row.estimatedCostUsd, 0);
  const unwritten = view.lastThirtyDays.reduce((sum, row) => sum + row.runs - row.published, 0);
  const unwrittenSpend = view.lastThirtyDays.reduce((sum, row) => sum + row.withoutArticleUsd, 0);
  const totalRuns = view.lastThirtyDays.reduce((sum, row) => sum + row.runs, 0);
  return <div className="ct-page ct-settings-page">
    <AdminHeading embedded={embedded} eyebrow="Admin settings" title="Automatic articles">Choose who writes the article for each post, and see what it costs. Narrations are always transcribed by {view.transcription.label} from OpenAI, because Claude does not accept audio.</AdminHeading>

    <section className="ct-info" role="status">
      {!worker ? <p>The worker has not reported yet. Automatic articles stay off until it does.</p> : <>
        <strong>{worker.autoArticles ? "Automatic articles are on." : "Automatic articles are off. Posts still go live; Matlao staff write their articles."}</strong>
        <p>Server keys: OpenAI {worker.writers.openai ? "set" : "missing"} · Anthropic {worker.writers.anthropic ? "set" : "missing"}. Reported {new Date(worker.reportedAt).toLocaleString()}.</p>
        {Date.now() - new Date(worker.reportedAt).getTime() > 5 * 60_000 && <p className="ct-error-text">The worker has not checked in for over five minutes. Posts may not be processed until the operator restarts it.</p>}
        <p className="ct-field-note">Turn it on or off below. Add the providers’ keys in <Link className="ct-text-link" href="/admin/settings/keys/">Keys</Link>.</p>
      </>}
    </section>

    <AutoArticlesSwitch />

    {view.health && <section className="ct-form-section"><h2>Health</h2>
      {!!view.health.suggestions?.length && <><h3>What to do</h3><ul className="ct-health-suggestions">{view.health.suggestions.map(item => <li key={item.text} className={item.level === "action" ? "is-action" : undefined}>{item.text}{item.link && <> <Link className="ct-text-link" href={item.link}>Open</Link></>}</li>)}</ul></>}
      {view.health.providerLimit && <p className="ct-field-note">Paused since {view.health.providerLimit.since ? new Date(view.health.providerLimit.since).toLocaleString() : "recently"}; last limit seen {view.health.providerLimit.lastSeen ? new Date(view.health.providerLimit.lastSeen).toLocaleString() : "recently"}. Articles resume by themselves.</p>}
      <p>{view.health.articlesWriting} article{view.health.articlesWriting === 1 ? "" : "s"} being written · <Link className="ct-text-link" href="/admin/articles/">{view.health.articlesNeedingStaff} live post{view.health.articlesNeedingStaff === 1 ? "" : "s"} with no article yet</Link></p>
      {!view.health.jobs.length ? <p className="ct-field-note">No article jobs in the last 24 hours.</p> : <div className="ct-admin-table-wrap"><table className="ct-admin-table"><thead><tr><th scope="col">Job</th><th scope="col">Status</th><th scope="col">Count</th><th scope="col">Oldest</th></tr></thead><tbody>{view.health.jobs.map(row => <tr key={row.kind + row.status}><td>{JOB_LABELS[row.kind] ?? row.kind}</td><td>{row.status}</td><td>{row.count}</td><td>{row.oldest ? new Date(row.oldest).toLocaleString() : ""}</td></tr>)}</tbody></table></div>}
      <p className="ct-field-note">Counts cover waiting, running and blocked jobs, and anything that changed in the last 24 hours. Blocked jobs usually mean a missing server key.</p>
    </section>}

    <form className="ct-form" onSubmit={event => { event.preventDefault(); void save(); }}>
      <fieldset className="ct-form-section"><legend><h2>Article writer</h2></legend>
        {view.options.map(option => {
          const chosen = draft.writer === option.provider;
          const keyMissing = worker !== null && !worker.writers[option.provider];
          return <div key={option.provider} className={"ct-settings-provider" + (chosen ? " selected" : "")}>
            <label className="ct-check"><input type="radio" name="writer" value={option.provider} checked={chosen} onChange={() => setDraft({ ...draft, writer: option.provider })} /><span><strong>{option.name}</strong>{keyMissing && <em> · needs {option.keyVariable} on the server</em>}</span></label>
            <label>Model <select value={draft.models[option.provider]} onChange={event => setDraft({ ...draft, models: { ...draft.models, [option.provider]: event.target.value } })}>
              {option.models.map(model => <option key={model.model} value={model.model}>{model.label} · about {money(model.estimatePerArticle)} per article</option>)}
            </select></label>
          </div>;
        })}
      </fieldset>

      <fieldset className="ct-form-section"><legend><h2>Prices</h2></legend>
        <p className="ct-field-note">US dollars per million tokens. List prices were checked on {view.pricesCheckedOn}; providers change them, so correct any figure here. Estimates assume a {typical.audioMinutes}-minute narration, {typical.inputTokens.toLocaleString()} input tokens and {typical.outputTokens.toLocaleString()} output tokens (output includes the model’s reasoning). Your provider’s bill is the real charge.</p>
        <label>Transcription, per minute of narration <NumberBox min={0} decimals={4} value={draft.transcriptionPerMinute} onNumber={value => setDraft({ ...draft, transcriptionPerMinute: value })} /></label>
        <div className="ct-table-scroll"><table className="ct-settings-prices"><thead><tr><th scope="col">Model</th><th scope="col">Input</th><th scope="col">Output</th><th scope="col">Per article</th></tr></thead><tbody>
          {view.options.flatMap(option => option.models.map(model => {
            const price = draft.prices[model.model] ?? model.listPrice;
            const estimate = typical.audioMinutes * draft.transcriptionPerMinute + typical.inputTokens / 1e6 * price.inputPerMillion + typical.outputTokens / 1e6 * price.outputPerMillion;
            return <tr key={model.model} className={draft.models[option.provider] === model.model && draft.writer === option.provider ? "selected" : ""}>
              <th scope="row">{model.label}<small> {option.name}</small></th>
              <td><NumberBox aria-label={model.label + " input price"} min={0} decimals={4} value={price.inputPerMillion} onNumber={value => setPrice(model.model, "inputPerMillion", value)} /></td>
              <td><NumberBox aria-label={model.label + " output price"} min={0} decimals={4} value={price.outputPerMillion} onNumber={value => setPrice(model.model, "outputPerMillion", value)} /></td>
              <td>{money(estimate)}<small> · {money(estimate * 1000)} per 1,000</small></td>
            </tr>;
          }))}
        </tbody></table></div>
      </fieldset>

      {issue && <Problem message={issue} />}
      {receipt && <p className="ct-success-text" role="status">{receipt}</p>}
      <div className="ct-actions"><button className="ct-button" type="submit" disabled={busy}>{busy ? "Saving…" : "Save settings"}</button><button className="ct-button ct-button-soft" type="button" disabled={busy} onClick={() => { setDraft(view.settings); setIssue(""); setReceipt(""); }}>Undo changes</button></div>
      {view.updatedAt && <p className="ct-field-note">Last saved {new Date(view.updatedAt).toLocaleString()}.</p>}
    </form>

    <section className="ct-form-section"><h2>Spending, last 30 days</h2>
      {!totalRuns ? <p className="ct-muted">No automatic articles yet.</p> : <>
        <p><strong>{money(totalSpend)}</strong> estimated across {totalRuns} {totalRuns === 1 ? "attempt" : "attempts"}.{unwritten > 0 && ` ${unwritten} of them gave no article and cost about ${money(unwrittenSpend)}. A post’s own staff panel lists each attempt; after three without an article the writer stops there.`}</p>
        <div className="ct-table-scroll"><table className="ct-settings-prices"><thead><tr><th scope="col">Writer</th><th scope="col">Attempts</th><th scope="col">Articles</th><th scope="col">No article</th><th scope="col">Estimated cost</th></tr></thead><tbody>
          {view.lastThirtyDays.map(row => <tr key={row.provider + row.model}><th scope="row">{row.model}</th><td>{row.runs}</td><td>{row.published}</td><td>{row.runs - row.published}</td><td>{money(row.estimatedCostUsd)}</td></tr>)}
        </tbody></table></div>
      </>}
    </section>
  </div>;
}
