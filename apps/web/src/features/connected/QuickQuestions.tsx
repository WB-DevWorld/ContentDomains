"use client";
import { useState } from "react";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { useSession } from "./session";
import { viewerScope } from "./social-scope";
import { Loading, Problem } from "./Shell";
import { ResultView, wakeQuickQuestions, restQuickQuestions, type QuickResults } from "./QuickQuestion";

// /questions/ (M-134): what members answered to Matlao's quick questions, and each member's
// own switches. Results show only once enough people answered; nothing names anyone.
type Page = { items: { id: string; prompt: string; active: boolean; results: QuickResults }[]; page: number; more: boolean; floor: number };
type Settings = { on: boolean; sensitive: boolean; until: string | null; answered: number };

export default function QuickQuestions() {
  const { session } = useSession();
  const [page, setPage] = useState(1);
  const list = useResource<Page>(`/api/surveys/results?page=${page}`);
  return <div className="ct-page ct-settings-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Matlao asks</span><h1>Quick questions</h1>
      <p>Now and then Matlao asks one short question, such as what a style cost or what you’d try next. It’s always one tap and always optional, and you see what everyone answered.</p></div></header>
    <section className="ap-section" aria-labelledby="qq-how"><h2 id="qq-how">How answers are used</h2>
      <ul>
        <li>At most one question a week, never in the way of what you’re doing. “Not now” counts as your one for the week.</li>
        <li>Answers are counted only in totals. Nobody, including the people whose posts you see, can tell what you answered.</li>
        <li>Matlao uses the totals to decide what to build and what to charge, and in its research reports on hair and beauty, only for groups of at least 50 people.</li>
        <li>Your answers are in your data download and are deleted with your account. They’re kept at most 5 years and 3 months.</li>
        <li>Questions on personal topics are asked only if you agree to them below.</li>
      </ul>
    </section>
    {session && <MySettings />}
    <section className="ap-section" aria-labelledby="qq-results"><h2 id="qq-results">What members said</h2>
      {list.error ? <Problem message={list.error} retry={list.reload} /> : !list.data ? <Loading text="Adding up answers…" />
        : list.data.items.length === 0 ? <p className="ct-muted">No question has {list.data.floor} answers yet. Results appear here once one does.</p>
        : <ul className="qq-page-list">{list.data.items.map(item => <li key={item.id}><h2>{item.prompt}</h2><ResultView results={item.results} thanks={false} /></li>)}</ul>}
      {list.data && (page > 1 || list.data.more) && <p>
        {page > 1 && <button className="ct-button ct-button-soft" type="button" onClick={() => setPage(p => p - 1)}>Newer</button>}{" "}
        {list.data.more && <button className="ct-button ct-button-soft" type="button" onClick={() => setPage(p => p + 1)}>Older</button>}
      </p>}
    </section>
  </div>;
}

function MySettings() {
  const { session } = useSession();
  const view = useResource<Settings>("/api/surveys/settings", viewerScope(session));
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  async function change(body: Partial<Pick<Settings, "on" | "sensitive">>) {
    if (!session || busy) return;
    setBusy(true); setIssue("");
    try {
      const next = await api<Settings>("/api/surveys/settings", { method: "PUT", csrfToken: session.csrfToken, body });
      if (body.on === true) { wakeQuickQuestions(); restQuickQuestions(next.until); }
      view.reload();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  const data = view.data;
  return <section className="ap-section" aria-labelledby="qq-mine"><h2 id="qq-mine">Your quick questions</h2>
    {view.error ? <Problem message={view.error} retry={view.reload} /> : !data ? <Loading text="Opening your settings…" /> : <>
      <label className="ct-check"><input type="checkbox" checked={data.on} disabled={busy} onChange={e => void change({ on: e.target.checked })} /> Ask me quick questions</label>
      <label className="ct-check"><input type="checkbox" checked={data.sensitive} disabled={busy || !data.on} onChange={e => void change({ sensitive: e.target.checked })} /> Include questions on personal topics, such as spending</label>
      <p className="ct-muted">You’ve answered {data.answered} {data.answered === 1 ? "question" : "questions"}.{data.on && data.until ? ` The next one can come after ${new Date(data.until).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}.` : ""}</p>
      {issue && <p role="alert">{issue}</p>}
    </>}
  </section>;
}
