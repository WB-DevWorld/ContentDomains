"use client";
import { useState } from "react";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { useSession } from "./session";
import { PlanHint } from "./plan-hint";

// Staff make realistic photos with AI for a curated account (M-030). Each photo goes
// into that account's library once ready; switch in to post it. The prompt is staff-only.
type Generated = { id: string; status: string; prompt: string; model: string | null; options: { size?: string; quality?: string } | null; estimatedCostUsd: number | null; createdAt: string };
const SIZES = [{ value: "1024x1536", label: "Portrait" }, { value: "1024x1024", label: "Square" }, { value: "1536x1024", label: "Landscape" }];
const QUALITIES = [{ value: "high", label: "High" }, { value: "medium", label: "Medium (cheaper)" }, { value: "xhigh", label: "Very high (slower)" }];
const STATUS: Record<string, string> = { pending: "Being made", uploaded: "Preparing", processing: "Preparing", ready: "In the library", failed: "Failed" };

export function AiPhotos({ accountId }: { accountId: string }) {
  const { session } = useSession();
  const [open, setOpen] = useState(false);
  const list = useResource<{ items: Generated[] }>(open ? `/api/admin/managed-accounts/${encodeURIComponent(accountId)}/media/generated` : null, accountId);
  const [prompt, setPrompt] = useState("");
  const [size, setSize] = useState("1024x1536");
  const [quality, setQuality] = useState("high");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  if (!open) return <button className="ct-text-button" type="button" onClick={() => setOpen(true)}>Make photos with AI</button>;
  async function make() {
    if (!session || busy) return;
    setBusy(true); setIssue("");
    try {
      await api(`/api/admin/managed-accounts/${encodeURIComponent(accountId)}/media/generate`, { method: "POST", csrfToken: session.csrfToken, body: { prompt: prompt.trim(), size, quality } });
      setPrompt(""); list.reload();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <section className="ct-ai-photos">
    <label className="ct-field">Describe the photo in detail: the person, hairstyle, setting, light and mood. Do not name real people.
      <textarea rows={4} value={prompt} maxLength={4000} onChange={event => setPrompt(event.target.value)} /></label>
    <p className="ct-article-bulk">
      <label className="ct-field-note">Shape <select value={size} onChange={event => setSize(event.target.value)}>{SIZES.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
      <label className="ct-field-note">Quality <select value={quality} onChange={event => setQuality(event.target.value)}>{QUALITIES.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
      <button className="ct-button" type="button" disabled={busy || prompt.trim().length < 20} onClick={() => void make()}>{busy ? "Sending…" : "Make photo"}</button>
      <button className="ct-text-button" type="button" onClick={list.reload}>Refresh</button>
    </p>
    {issue && <p className="ct-error-text" role="alert">{issue}<PlanHint message={issue} /></p>}
    {!!list.data?.items.length && <ul className="ct-health-suggestions">{list.data.items.map(item => <li key={item.id}>
      <strong>{STATUS[item.status] ?? item.status}</strong> · {new Date(item.createdAt).toLocaleString()}{item.estimatedCostUsd !== null ? ` · about $${item.estimatedCostUsd.toFixed(2)}` : ""}
      <br /><small>{item.prompt.length > 160 ? item.prompt.slice(0, 160) + "…" : item.prompt}</small>
    </li>)}</ul>}
    <p className="ct-field-note">Ready photos appear in the account’s media library. Switch in to post them.</p>
  </section>;
}
