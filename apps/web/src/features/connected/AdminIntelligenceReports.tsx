"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { useSession } from "./session";
import { viewerScope } from "./social-scope";
import { Problem } from "./Shell";
import type { ReportFigure, ReportFinding, ReportHead } from "./IntelligenceReport";

// Admin › Data & Intelligence › Reports (M-156). The server counts Matlao's figures; staff leave
// lines out, write the summary and add research with its source, then publish.
type Report = ReportHead & { status: "draft" | "published"; announced: boolean; version: number; countedAt: string; figures: ReportFigure[]; leftOut: string[]; findings: ReportFinding[] };
type View = { staging: boolean; minimumGroup: number; reports: Report[] };
const NEW_FINDING: ReportFinding = { heading: "", text: "", source: "", url: "", date: "" };

export function AdminIntelligenceReports() {
  const { session } = useSession();
  const view = useResource<View>("/api/admin/intelligence/reports", viewerScope(session));
  const [kind, setKind] = useState<"month" | "quarter">("month");
  const [start, setStart] = useState("");
  const [openId, setOpenId] = useState("");
  const [unsaved, setUnsaved] = useState(false);
  const [leavingFor, setLeavingFor] = useState<string | null>(null);
  useEffect(() => { if (!unsaved) setLeavingFor(null); }, [unsaved]);
  const show = (id: string) => { if (unsaved) { setLeavingFor(id); return; } setLeavingFor(null); setUnsaved(false); setOpenId(id); };
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [note, setNote] = useState("");
  const noteRef = useRef<HTMLParagraphElement>(null);
  async function begin(event: FormEvent) {
    event.preventDefault();
    if (!session || busy) return;
    setBusy(true); setIssue(""); setNote("");
    try { const made = await api<Report>("/api/admin/intelligence/reports", { method: "POST", csrfToken: session.csrfToken, body: { kind, start } }); setOpenId(made.id); view.reload(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <section className="ap-section" aria-labelledby="ai-report-list"><h2 id="ai-report-list">Reports</h2>
    <p>Start a report for a month or quarter that is over. Matlao counts its own figures: only groups of {view.data?.minimumGroup ?? 50} people or more, and nobody can type one in.</p>
    {view.data?.staging && <p className="mb-test" role="note">This is the test server: its figures come from testing, and its reports say so.</p>}
    <form className="ap-rules" onSubmit={event => void begin(event)}>
      <label className="ct-field">Period<select value={kind} onChange={event => setKind(event.target.value as "month" | "quarter")}><option value="month">One month</option><option value="quarter">Three months</option></select></label>
      <label className="ct-field">First month<input type="month" value={start} placeholder="2026-12" onChange={event => setStart(event.target.value)} required /></label>
      <div className="ap-save"><button className="ct-button" type="submit" disabled={busy || !start || unsaved}>{busy ? "Counting…" : "Count and start a draft"}</button></div>
    </form>
    {issue && <p className="ct-error-text" role="alert">{issue}</p>}
    {note && <p ref={noteRef} tabIndex={-1} role="status">{note}</p>}
    {view.error ? <Problem message={view.error} retry={view.reload} /> : !view.data ? <p className="ct-muted">Opening the reports…</p> : view.data.reports.length === 0 ? <p className="ct-muted">No report yet.</p>
      : <ul className="ct-settings-list">{view.data.reports.map(report => <li key={report.id}>
        <div><strong>{report.title}</strong><small>{report.period} · {report.status === "draft" ? "Draft" : "Published"}</small></div>
        <button type="button" className="ct-text-button" aria-expanded={openId === report.id} onClick={() => show(openId === report.id ? "" : report.id)}>{openId === report.id ? "Close" : "Open"}<span className="sf-sr"> {report.title}</span></button>
      </li>)}</ul>}
    {leavingFor !== null && unsaved && <p role="alert">Your changes aren’t saved. <button type="button" className="ct-text-button" onClick={() => { setLeavingFor(null); setUnsaved(false); setOpenId(leavingFor); }}>Close without saving</button> <button type="button" className="ct-text-button" onClick={() => setLeavingFor(null)}>Keep editing</button></p>}
    {view.data?.reports.filter(report => report.id === openId).map(report => <Editor key={report.id} report={report} minimumGroup={view.data!.minimumGroup} reload={view.reload} onUnsaved={setUnsaved} onDeleted={() => { setOpenId(""); setNote("Draft deleted."); requestAnimationFrame(() => noteRef.current?.focus()); }} />)}
  </section>;
}

function Editor({ report: given, minimumGroup, reload, onUnsaved, onDeleted }: { report: Report; minimumGroup: number; reload: () => void; onUnsaved: (unsaved: boolean) => void; onDeleted: () => void }) {
  const { session } = useSession();
  // The server's answer to a save is the report as it is now, so nothing waits for the list behind it.
  const [report, setReport] = useState(given);
  const [title, setTitle] = useState(report.title);
  const [summary, setSummary] = useState(report.summary);
  const [leftOut, setLeftOut] = useState(report.leftOut);
  const [findings, setFindings] = useState(report.findings);
  const [busy, setBusy] = useState("");
  const [issue, setIssue] = useState("");
  const [removing, setRemoving] = useState(false);
  const [done, setDone] = useState("");
  const result = useRef<HTMLParagraphElement>(null);
  const add = useRef<HTMLButtonElement>(null);
  const draft = report.status === "draft";
  const dirty = JSON.stringify([title, summary, leftOut, findings]) !== JSON.stringify([report.title, report.summary, report.leftOut, report.findings]);
  useEffect(() => { onUnsaved(draft && dirty); return () => onUnsaved(false); }, [draft, dirty, onUnsaved]);
  const adopt = (now: Report) => { setReport(now); setTitle(now.title); setSummary(now.summary); setLeftOut(now.leftOut); setFindings(now.findings); };
  const path = `/api/admin/intelligence/reports/${encodeURIComponent(report.id)}`;
  async function send(name: string, to: string, method: "POST" | "PUT" | "DELETE", message: string, body?: unknown) {
    if (!session || busy) return;
    setBusy(name); setIssue(""); setDone("");
    try { const now = await api<Report>(to, { method, csrfToken: session.csrfToken, ...(body === undefined ? {} : { body }) }); reload(); if (name === "delete") return onDeleted(); adopt(now); setDone(message); requestAnimationFrame(() => result.current?.focus()); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(""); }
  }
  const save = (recount = false) => send(recount ? "count" : "save", path, "PUT", recount ? "Saved and counted again." : "Saved.", { version: report.version, title, summary, leftOut, findings, recount });
  const setFinding = (index: number, part: Partial<ReportFinding>) => setFindings(findings.map((item, at) => at === index ? { ...item, ...part } : item));
  const outcome = done && <p ref={result} tabIndex={-1} role="status">{done}</p>;
  if (!draft) return <div className="di-report-editor">
    {outcome}
    <p>Published{report.publishedAt ? ` ${new Date(report.publishedAt).toLocaleDateString()}` : ""}. <Link className="ct-text-link" href={`/intelligence/report/?id=${encodeURIComponent(report.id)}`}>Read it as a buyer does</Link></p>
    <button type="button" className="ct-button ct-button-soft" disabled={busy !== ""} onClick={() => void send("withdraw", `${path}/withdraw`, "POST", "Taken back to draft. Buyers can’t read it now.")}>{busy ? "Working…" : "Take back to draft"}</button>
    <p className="ap-hint">Buyers can’t read it while it is a draft.</p>
    {issue && <p className="ct-error-text" role="alert">{issue}</p>}
  </div>;
  return <div className="di-report-editor">
    {outcome}
    {/* Nothing can be typed while a save runs: its answer replaces what is here. */}
    <fieldset className="di-report-fields" disabled={busy !== ""}>
    <label className="ct-field">Title<input value={title} maxLength={140} onChange={event => setTitle(event.target.value)} /></label>
    <label className="ct-field">Summary, shown to everyone<textarea rows={4} maxLength={2000} value={summary} onChange={event => setSummary(event.target.value)} /></label>
    <h3>Matlao’s figures</h3>
    <p className="ap-hint">Counted {new Date(report.countedAt).toLocaleString()}. Untick a line to leave it out, for example a person’s name typed as a search.</p>
    <p className="ap-hint">Before the first report with these figures goes out, the privacy notice must say that Matlao sells grouped counts.</p>
    {report.figures.map(figure => <fieldset key={figure.key} className="di-report-lines"><legend>{figure.title}</legend>
      {figure.note ? <p className="ct-muted">{figure.note}</p> : figure.rows.length === 0 ? <p className="ct-muted">Fewer than {minimumGroup} people{figure.tooSmall > 0 ? ` in each of ${figure.tooSmall} lines` : ""}. Buyers see that there is no figure.</p>
        : figure.rows.map(row => { const key = `${figure.key}:${row.id ?? row.name}`; return <label key={key} className="ap-switch"><input type="checkbox" checked={!leftOut.includes(key)} onChange={event => setLeftOut(event.target.checked ? leftOut.filter(item => item !== key) : [...leftOut, key])} /> {row.name}: {row.people} or more{figure.currency ? `, ${figure.currency} ${row.low} to ${row.high}` : ""}</label>; })}
    </fieldset>)}
    <h3>Research</h3>
    <p className="ap-hint">Each note needs its source, web address and date. Check the number at the source before you add it.</p>
    {findings.map((finding, index) => <fieldset key={index} className="di-report-lines"><legend>Research note {index + 1}</legend>
      <label className="ct-field">Heading<input value={finding.heading} maxLength={120} onChange={event => setFinding(index, { heading: event.target.value })} /></label>
      <label className="ct-field">What it says<textarea rows={3} maxLength={1500} value={finding.text} onChange={event => setFinding(index, { text: event.target.value })} /></label>
      <div className="ap-rules">
        <label className="ct-field">Source<input value={finding.source} maxLength={200} onChange={event => setFinding(index, { source: event.target.value })} /></label>
        <label className="ct-field">Web address<input type="url" value={finding.url} maxLength={500} placeholder="https://" onChange={event => setFinding(index, { url: event.target.value })} /></label>
        <label className="ct-field">Date of the source<input type="date" value={finding.date} onChange={event => setFinding(index, { date: event.target.value })} /></label>
      </div>
      <button type="button" className="ct-text-button" onClick={() => { setFindings(findings.filter((_, at) => at !== index)); requestAnimationFrame(() => add.current?.focus()); }}>Remove this note</button>
    </fieldset>)}
    <p><button ref={add} type="button" className="ct-button ct-button-soft" disabled={findings.length >= 30} onClick={() => setFindings([...findings, NEW_FINDING])}>Add research</button></p>
    </fieldset>
    <div className="ap-save">
      <button type="button" className="ct-button ct-button-soft" disabled={busy !== "" || !dirty} onClick={() => void save()}>{busy === "save" ? "Saving…" : "Save draft"}</button>
      <button type="button" className="ct-button" disabled={busy !== "" || dirty} onClick={() => void send("publish", `${path}/publish`, "POST", "Published. Everyone with a plan has been told.", { version: report.version })}>{busy === "publish" ? "Publishing…" : "Publish"}</button>
      <button type="button" className="ct-text-button" disabled={busy !== ""} onClick={() => void save(true)}>{busy === "count" ? "Counting…" : "Save and count again"}</button>
    </div>
    <p className="ap-hint">{dirty ? "Save before you publish." : "Publishing asks you to confirm it’s you if you haven’t done so recently, and tells everyone with a plan."} <Link className="ct-text-link" href={`/intelligence/report/?id=${encodeURIComponent(report.id)}`}>See the saved draft</Link></p>
    {issue && <p className="ct-error-text" role="alert">{issue}</p>}
    {report.announced ? <p className="ap-hint">Plan holders were told about this report, so it can be corrected but not deleted.</p> : removing ? <p>Delete this draft for good? <button type="button" className="ct-text-button" disabled={busy !== ""} onClick={() => void send("delete", path, "DELETE", "")}>Delete it</button> <button type="button" className="ct-text-button" onClick={() => setRemoving(false)}>Keep it</button></p>
      : <p><button type="button" className="ct-text-button" disabled={busy !== ""} onClick={() => setRemoving(true)}>Delete draft</button></p>}
  </div>;
}
