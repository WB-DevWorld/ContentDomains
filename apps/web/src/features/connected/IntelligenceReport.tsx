"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AccountRequired, useSession } from "./session";
import { useResource } from "./resource";
import { viewerScope } from "./social-scope";
import { Loading, Problem } from "./Shell";
import { intelDate } from "./Intelligence";
import "./intelligence.css";

// Data & Intelligence reports (M-156). Matlao's figures are counted by the server, for groups of
// 50 people or more only; research carries its source. Reading one needs a paid plan.
export type ReportHead = { id: string; kind: "month" | "quarter"; period: string; title: string; summary: string; publishedAt: string | null };
export type ReportFigure = { key: string; title: string; about: string; note?: string; currency?: string; rows: { id?: string; name: string; people: number; low?: number; high?: number }[]; tooSmall: number };
export type ReportFinding = { heading: string; text: string; source: string; url: string; date: string };
type Report = ReportHead & { staging: boolean; draft: boolean; countedAt: string; minimumGroup: number; figures: ReportFigure[]; findings: ReportFinding[] };

/** The reports that are out, on the Data & Intelligence page. */
export function ReportShelf({ canRead }: { canRead: boolean }) {
  const list = useResource<{ staging: boolean; reports: ReportHead[] }>("/api/intelligence/reports", "public");
  return <section className="mb-card di-reports" aria-labelledby="di-report-shelf">
    <h2 id="di-report-shelf">Reports</h2>
    {list.error ? <Problem message={list.error} retry={list.reload} /> : !list.data ? <p className="ct-muted">Opening the reports…</p>
      : list.data.reports.length === 0 ? <p>No report is out yet. We publish one only when there is enough real activity or sourced research to report on.</p>
      : <>
        {!canRead && <p>Reading a report needs a Data & Intelligence plan.</p>}
        <ul className="di-report-list">{list.data.reports.map(report => <li key={report.id}>
          <h3>{canRead ? <Link className="ct-text-link" href={`/intelligence/report/?id=${encodeURIComponent(report.id)}`}>{report.title}</Link> : report.title}</h3>
          <p>{report.summary}</p>
          <small className="ct-muted">{report.period}{report.publishedAt ? ` · published ${intelDate(report.publishedAt)}` : ""}</small>
        </li>)}</ul>
      </>}
  </section>;
}

function ReportFigures({ figures }: { figures: ReportFigure[] }) {
  return <>{figures.map(figure => <section key={figure.key} className="di-figure" aria-labelledby={`di-f-${figure.key}`}>
    <h3 id={`di-f-${figure.key}`}>{figure.title}</h3>
    <p className="ct-muted">{figure.about}</p>
    <div className="ct-admin-table-wrap"><table className="ct-admin-table">
      <thead><tr><th scope="col">{figure.key === "places" || figure.currency ? "Place" : figure.key === "searches" ? "Words" : "Style"}</th>{figure.currency && <th scope="col">Price from</th>}<th scope="col">{figure.currency ? "Sellers" : "People"}</th></tr></thead>
      <tbody>{figure.rows.map(row => <tr key={row.id ?? row.name}><th scope="row">{row.name}</th>{figure.currency && <td>{figure.currency} {row.low?.toLocaleString("en-GB")} to {row.high?.toLocaleString("en-GB")}</td>}<td>{row.people.toLocaleString("en-GB")} or more</td></tr>)}</tbody>
    </table></div>
  </section>)}</>;
}

export default function IntelligenceReport() {
  return <AccountRequired><Content /></AccountRequired>;
}

function Content() {
  const { session } = useSession();
  const [id, setId] = useState<string | null>(null);
  useEffect(() => { setId(new URLSearchParams(window.location.search).get("id") ?? ""); }, []);
  const view = useResource<Report>(session && id ? `/api/intelligence/reports/${encodeURIComponent(id)}` : null, viewerScope(session));
  const back = <p><Link className="ct-text-link" href="/intelligence/">Back to Data & Intelligence</Link></p>;
  if (id === "") return <div className="ct-page"><Problem message="No report was named." />{back}</div>;
  if (view.error) return <div className="ct-page"><Problem message={view.error} retry={view.reload} />{back}</div>;
  if (!view.data) return <div className="ct-page"><Loading text="Opening the report…" /></div>;
  const report = view.data;
  const shown = report.figures.filter(figure => figure.rows.length > 0);
  const missing = report.figures.filter(figure => figure.rows.length === 0);
  return <div className="ct-page di-invoice-page">
    <nav className="di-invoice-tools" aria-label="Report">
      <Link className="ct-text-link" href="/intelligence/">Back to Data & Intelligence</Link>
      <button type="button" className="ct-button ct-button-soft" onClick={() => window.print()}>Print or save as PDF</button>
    </nav>
    <article className="di-invoice di-report">
      {/* Inside the report, so a printed copy says it too. */}
      {report.draft && <p className="mb-test" role="note">Draft. Only admins can see this.</p>}
      {report.staging && <p className="mb-test" role="note">Test server. These figures come from testing, not from the public.</p>}
      <span className="ct-eyebrow">{report.period}</span>
      <h1>{report.title}</h1>
      <p className="di-report-summary">{report.summary}</p>
      <section aria-labelledby="di-matlao"><h2 id="di-matlao">From Matlao’s own data</h2>
        <p className="ct-muted">Counted on {intelDate(report.countedAt)}. Every number is different people, rounded down to ten. Nothing covers fewer than {report.minimumGroup} people. Signed-out visitors, staff, curated and sample accounts are not counted. Each list shows at most its 20 biggest lines, and we may leave a line out, for example a person’s name.</p>
        <ReportFigures figures={shown} />
        {missing.length > 0 && <><h3>Nothing to show for</h3><ul>{missing.map(figure => <li key={figure.key}>{figure.title}{figure.note ? `. ${figure.note}` : ""}</li>)}</ul></>}
      </section>
      {report.findings.length > 0 && <section aria-labelledby="di-research"><h2 id="di-research">From research</h2>
        {report.findings.map((finding, index) => <section key={index} className="di-figure"><h3>{finding.heading}</h3>
          <p className="di-report-text">{finding.text}</p>
          <p className="ct-muted">Source: <a className="ct-text-link" href={finding.url} target="_blank" rel="noopener noreferrer nofollow">{finding.source}<span className="sf-sr"> (opens in a new tab)</span></a>, {intelDate(finding.date)}</p>
        </section>)}
      </section>}
    </article>
  </div>;
}
