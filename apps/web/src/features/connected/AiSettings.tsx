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

// Switches, prices and a monthly budget for every AI feature that costs money (M-032).
// Admins only. The operator's server keys still decide whether a feature can run at all.
type Feature = "articles" | "rewrites" | "images";
type ImagePrice = { textInputPerMillion: number; imageOutputPerMillion: number };
type Controls = { features: Record<Feature, boolean>; imageModel: string; imagePrices: Record<string, ImagePrice>; monthlyBudgetUsd: number | null; autoUpdatePrices: boolean };
type PriceItem = { key: string; kind: "writer" | "transcription" | "image"; provider: "openai" | "anthropic"; model: string; label: string;
  current: Record<string, number>; published: Record<string, number> | null; changed: boolean };
type View = {
  controls: Controls; version: number; saved: boolean;
  features: { feature: Feature; label: string; on: boolean; spentThisMonthUsd: number }[];
  spend: { monthStart: string; totalUsd: number; budgetUsd: number | null; remainingUsd: number | null; budgetReached: boolean };
  imageModels: string[];
  operator: { autoArticles: boolean; openai: boolean; anthropic: boolean; reportedAt: string } | null;
  priceCheck: { checkedAt: string; sources: { provider: string; url: string; ok: boolean; error?: string }[]; items: PriceItem[]; applied?: string[]; held?: string[]; automatic?: boolean } | null;
  autoApplyFactor: number;
  applied?: string[];
};

/** Unreadable prices of a model that is no longer shown go back to the saved ones, so they can't stop the save. */
const readablePrices = (typed: Controls["imagePrices"], saved: Controls["imagePrices"]) => Object.fromEntries(Object.entries(typed).map(([model, price]) =>
  [model, Object.values(price).every(Number.isFinite) ? price : saved[model] ?? { textInputPerMillion: 0, imageOutputPerMillion: 0 }]));
const money = (value: number) => "$" + (value < 0.01 && value > 0 ? value.toFixed(4) : value.toFixed(2));
const FIELD: Record<string, string> = { inputPerMillion: "input", outputPerMillion: "output", perMinute: "per minute", textInputPerMillion: "text input", imageOutputPerMillion: "image output" };
const prices = (value: Record<string, number> | null) => value ? Object.entries(value).map(([field, amount]) => `${FIELD[field] ?? field} ${money(amount)}`).join(", ") : "not found";

export default function AiSettings({ embedded = false }: { embedded?: boolean } = {}) {
  return <AccountRequired><AiSettingsContent embedded={embedded} /></AccountRequired>;
}

function AiSettingsContent({ embedded }: { embedded: boolean }) {
  const { session } = useSession();
  const allowed = session?.capabilities.platformSettings === true;
  const result = useResource<View>(allowed ? "/api/admin/settings/ai" : null, viewerScope(session));
  const [view, setView] = useState<View | null>(null);
  const [draft, setDraft] = useState<Controls | null>(null);
  const [budgetText, setBudgetText] = useState("");
  const [busy, setBusy] = useState("");
  const [issue, setIssue] = useState("");
  const [receipt, setReceipt] = useState("");
  function show(next: View) { setView(next); setDraft(next.controls); setBudgetText(next.controls.monthlyBudgetUsd === null ? "" : String(next.controls.monthlyBudgetUsd)); }
  useEffect(() => { if (result.data) show(result.data); }, [result.data]);

  if (!session) return <div className="ct-page"><Loading text="Checking your account…" /></div>;
  if (!allowed) return <div className="ct-page"><div className="ct-empty"><h1>This page isn’t available for your account.</h1><Link className="ct-button" href="/">Return to the feed</Link></div></div>;
  if (result.error) return <div className="ct-page"><Problem message={result.error} retry={result.reload} /></div>;
  if (!view || !draft) return <div className="ct-page"><Loading text="Opening AI settings…" /></div>;

  async function run(label: string, work: () => Promise<View>, done: (next: View) => string) {
    if (!session) return;
    setBusy(label); setIssue(""); setReceipt("");
    try { const next = await work(); show(next); setReceipt(done(next)); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(""); }
  }
  const save = () => {
    const budget = budgetText.trim() === "" ? null : Number(budgetText);
    if (budget !== null && (!Number.isFinite(budget) || budget < 0)) { setIssue("Enter the monthly budget in US dollars, or leave it empty for no limit."); return; }
    void run("save", () => api<View>("/api/admin/settings/ai", { method: "PUT", csrfToken: session!.csrfToken, body: { version: view!.version, controls: { ...draft!, monthlyBudgetUsd: budget } } }), () => "Saved. The worker uses these settings for its next job.");
  };
  const check = () => run("check", () => api<View>("/api/admin/settings/ai/prices/check", { method: "POST", csrfToken: session!.csrfToken, body: {} }),
    next => next.priceCheck?.items.some(item => item.changed) ? "Prices checked. Review the changes below." : "Prices checked. Nothing has changed.");
  const apply = (keys?: string[]) => run("apply", () => api<View>("/api/admin/settings/ai/prices/apply", { method: "POST", csrfToken: session!.csrfToken, body: keys ? { keys } : {} }),
    next => `Updated ${next.applied?.length ?? 0} price${next.applied?.length === 1 ? "" : "s"}.`);

  const changed = view.priceCheck?.items.filter(item => item.changed) ?? [];
  const missing = view.priceCheck?.items.filter(item => !item.published) ?? [];
  const price = draft.imagePrices[draft.imageModel] ?? { textInputPerMillion: 0, imageOutputPerMillion: 0 };
  return <div className="ct-page ct-settings-page">
    <AdminHeading embedded={embedded} eyebrow="Admin settings" title="AI features and costs">Turn each AI feature on or off, set a monthly spending limit and keep prices up to date. Costs are estimates from the prices below; your providers’ bills are the real charge.</AdminHeading>

    <section className={"ct-info" + (view.spend.budgetReached ? " is-warning" : "")} role="status">
      <strong>{money(view.spend.totalUsd)} spent this month{view.spend.budgetUsd !== null ? ` of ${money(view.spend.budgetUsd)}` : ""}.</strong>
      {view.spend.budgetReached ? <p>The monthly budget is reached. AI work waits and resumes by itself when you raise the budget or the new month starts. Posts still go live.</p>
        : view.spend.remainingUsd !== null ? <p>{money(view.spend.remainingUsd)} left this month.</p> : <p>No monthly limit is set.</p>}
      {view.operator && <p className="ct-field-note">Keys in use: OpenAI {view.operator.openai ? "set" : "missing"} · Anthropic {view.operator.anthropic ? "set" : "missing"} · automatic articles {view.operator.autoArticles ? "on" : "off"}. Change keys in <Link className="ct-text-link" href="/admin/settings/keys/">Keys</Link> and automatic articles in <Link className="ct-text-link" href="/admin/settings/articles/">Automatic articles</Link>; switches here can only turn features off.</p>}
    </section>

    <form className="ct-form" onSubmit={event => { event.preventDefault(); save(); }}>
      <fieldset className="ct-form-section"><legend><h2>Features</h2></legend>
        {view.features.map(item => <label key={item.feature} className="ct-check"><input type="checkbox" checked={draft.features[item.feature]} onChange={event => setDraft({ ...draft, features: { ...draft.features, [item.feature]: event.target.checked } })} />
          <span><strong>{item.label}</strong><small>{money(item.spentThisMonthUsd)} this month</small></span></label>)}
        <p className="ct-field-note">With automatic articles off, posts still go live and staff can add the article. Work already queued waits while its feature is off and carries on when you turn it back on.</p>
      </fieldset>

      <fieldset className="ct-form-section"><legend><h2>Monthly budget</h2></legend>
        <label>Limit in US dollars, for all AI features together <NumberBox optional decimals={2} placeholder="No limit" value={budgetText} onText={setBudgetText} /></label>
        <p className="ct-field-note">Months start on the 1st (UTC). Leave it empty for no limit.</p>
      </fieldset>

      <fieldset className="ct-form-section"><legend><h2>Photos made with AI</h2></legend>
        <label>Image model <select value={draft.imageModel} onChange={event => setDraft({ ...draft, imageModel: event.target.value, imagePrices: readablePrices(draft.imagePrices, view.controls.imagePrices) })}>{view.imageModels.map(model => <option key={model} value={model}>{model}</option>)}</select></label>
        <div className="ct-inline-fields">
          <label>Text input, per million tokens <NumberBox min={0} decimals={4} value={price.textInputPerMillion} onNumber={value => setDraft({ ...draft, imagePrices: { ...draft.imagePrices, [draft.imageModel]: { ...price, textInputPerMillion: value } } })} /></label>
          <label>Image output, per million tokens <NumberBox min={0} decimals={4} value={price.imageOutputPerMillion} onNumber={value => setDraft({ ...draft, imagePrices: { ...draft.imagePrices, [draft.imageModel]: { ...price, imageOutputPerMillion: value } } })} /></label>
        </div>
        <p className="ct-field-note">Article writer prices are on <Link className="ct-text-link" href="/admin/settings/articles/">Automatic articles</Link>.</p>
      </fieldset>

      <fieldset className="ct-form-section"><legend><h2>Price updates</h2></legend>
        <label className="ct-check"><input type="checkbox" checked={draft.autoUpdatePrices} onChange={event => setDraft({ ...draft, autoUpdatePrices: event.target.checked })} /><span><strong>Check published prices once a day</strong><small> · small changes are applied by themselves; a change of more than {view.autoApplyFactor} times waits for you here</small></span></label>
      </fieldset>

      {issue && <Problem message={issue} />}
      {receipt && <p className="ct-success-text" role="status">{receipt}</p>}
      <div className="ct-actions"><button className="ct-button" type="submit" disabled={!!busy}>{busy === "save" ? "Saving…" : "Save settings"}</button><button className="ct-button ct-button-soft" type="button" disabled={!!busy} onClick={() => show(view)}>Undo changes</button></div>
    </form>

    <section className="ct-form-section"><h2>Published prices</h2>
      <p className="ct-field-note">Reads OpenAI’s and Anthropic’s public pricing pages and compares them with the prices Matlao uses. Nothing changes until you apply it.</p>
      <p><button className="ct-button ct-button-soft" type="button" disabled={!!busy} onClick={() => void check()}>{busy === "check" ? "Checking…" : "Check prices now"}</button></p>
      {view.priceCheck && <>
        <p className="ct-field-note">Last checked {new Date(view.priceCheck.checkedAt).toLocaleString()}{view.priceCheck.automatic ? " (daily check)" : ""}.{view.priceCheck.sources.filter(source => !source.ok).map(source => ` ${source.provider === "openai" ? "OpenAI" : "Anthropic"}’s page could not be read: ${source.error ?? "unknown error"}`).join("")}</p>
        {!!view.priceCheck.held?.length && <p className="ct-error-text">Some prices changed a lot and were not applied automatically. Review them below.</p>}
        {!changed.length ? <p className="ct-muted">All found prices match.</p> : <>
          <div className="ct-table-scroll"><table className="ct-settings-prices"><thead><tr><th scope="col">Model</th><th scope="col">Matlao uses</th><th scope="col">Published</th><th scope="col"></th></tr></thead><tbody>
            {changed.map(item => <tr key={item.key}><th scope="row">{item.label}<small> {item.provider === "openai" ? "OpenAI" : "Anthropic"}</small></th><td>{prices(item.current)}</td><td>{prices(item.published)}</td>
              <td><button className="ct-button ct-button-soft" type="button" disabled={!!busy} onClick={() => void apply([item.key])}>Use this</button></td></tr>)}
          </tbody></table></div>
          <p><button className="ct-button" type="button" disabled={!!busy} onClick={() => void apply(changed.map(item => item.key))}>{busy === "apply" ? "Updating…" : `Use all ${changed.length} published price${changed.length === 1 ? "" : "s"}`}</button></p>
        </>}
        {!!missing.length && <p className="ct-field-note">Not found on the pages, so kept as they are: {missing.map(item => item.label).join(", ")}. You can still edit them by hand.</p>}
      </>}
    </section>
  </div>;
}
