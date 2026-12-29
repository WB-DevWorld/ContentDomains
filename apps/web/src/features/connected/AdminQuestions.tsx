"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { NumberBox } from "./number-box";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { viewerScope } from "./social-scope";
import { Loading, Problem } from "./Shell";
import "./quick-questions.css";

// Admin > Questions (M-134): the quick-question bank. Admins write questions, choose where
// they show and who sees them, and switch them on and off without code. Counts only:
// nothing here names who answered. Members see shares only from the floor up.
type Choice = { key: string; label: string };
type Question = {
  id: string; prompt: string; choices: Choice[]; placements: string[]; audience: string; topic: string;
  sensitive: boolean; showResults: boolean; active: boolean; sort: number; updatedAt: string;
  counts: Record<string, number>; skipped: number; lastWeek: number; members: number; visitors: number; answered: number;
};
type Bank = {
  questions: Question[];
  placements: { key: string; label: string }[];
  audiences: { key: string; label: string }[];
  rules: { weekDays: number; resultsFloor: number; maxChoices: number; retentionMonths: number };
};
type Draft = { prompt: string; choices: Choice[]; placements: string[]; audience: string; topic: string; sensitive: boolean; showResults: boolean; active: boolean; sort: number };
const EMPTY: Draft = { prompt: "", choices: [{ key: "", label: "" }, { key: "", label: "" }], placements: [], audience: "members", topic: "", sensitive: false, showResults: true, active: false, sort: 100 };

export default function AdminQuestions() {
  return <AccountRequired><AdminQuestionsContent /></AccountRequired>;
}

function AdminQuestionsContent() {
  const { session } = useSession();
  const allowed = session?.capabilities.platformSettings === true;
  const result = useResource<Bank>(allowed ? "/api/admin/surveys" : null, viewerScope(session));
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState("");
  const [issue, setIssue] = useState("");
  if (!session) return <div className="ct-page"><Loading text="Checking your account…" /></div>;
  if (!allowed) return <div className="ct-page"><div className="ct-empty"><h1>This page isn’t available for your account.</h1><Link className="ct-button" href="/">Return to the feed</Link></div></div>;
  const bank = result.data;
  const place = (key: string) => bank?.placements.find(p => p.key === key)?.label ?? key;
  async function toggle(q: Question) {
    if (!session || busy) return;
    setBusy(q.id); setIssue("");
    try { await api(`/api/admin/surveys/${q.id}`, { method: "PUT", csrfToken: session.csrfToken, body: { active: !q.active } }); result.reload(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(""); }
  }
  return <div className="ct-page ct-settings-page ap-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Admin</span><h1>Questions</h1>
      <p>Short tap-answer questions around Matlao. Each person gets at most one a week and can always skip. Members see the shares once {bank?.rules.resultsFloor ?? 20} people answered; <Link href="/questions/">the results page</Link> lists them.</p></div>
      <div className="ap-save"><button className="ct-button ct-button-soft" type="button" onClick={result.reload} disabled={result.loading}>Refresh</button></div></header>
    {result.error ? <Problem message={result.error} retry={result.reload} /> : !bank ? <Loading text="Opening the question bank…" /> : <>
      {issue && <p role="alert">{issue}</p>}
      <section className="ap-section" aria-labelledby="qa-new"><h2 id="qa-new">New question</h2>
        {editing === "new" ? <QuestionForm bank={bank} initial={EMPTY} onDone={() => { setEditing(null); result.reload(); }} onCancel={() => setEditing(null)} />
          : <button className="ct-button" type="button" onClick={() => setEditing("new")}>Write a question</button>}
      </section>
      <section className="ap-section" aria-labelledby="qa-bank"><h2 id="qa-bank">The bank</h2>
        {bank.questions.map(q => <article key={q.id} className="qq-admin-q">
          <header><div>
            <h3>{q.prompt}</h3>
            <p className="ct-admin-meta">{q.active ? "On" : "Off"} · {q.placements.map(place).join(", ")} · {bank.audiences.find(a => a.key === q.audience)?.label ?? q.audience}{q.sensitive ? " · sensitive (opt-in only)" : ""}{q.showResults ? "" : " · results hidden from members"} · topic {q.topic}</p>
          </div>
            <label className="ct-check"><input type="checkbox" checked={q.active} disabled={busy === q.id} onChange={() => void toggle(q)} aria-label={`${q.active ? "Switch off" : "Switch on"}: ${q.prompt}`} /> On</label>
          </header>
          <ul className="qq-bars">{q.choices.map(c => {
            const n = q.counts[c.key] ?? 0;
            const percent = q.answered ? Math.round((n / q.answered) * 100) : 0;
            return <li key={c.key}><span className="qq-bar-label"><span>{c.label}</span><strong>{n} · {percent}%</strong></span><span className="qq-bar" aria-hidden="true"><span style={{ width: `${percent}%` }} /></span></li>;
          })}</ul>
          <p className="ct-admin-meta">{q.answered} answered ({q.members} members, {q.visitors} visitors) · {q.lastWeek} in the last 7 days · {q.skipped} said “Not now”</p>
          {editing === q.id ? <QuestionForm bank={bank} id={q.id} locked={q.answered + q.skipped > 0} initial={{ prompt: q.prompt, choices: q.choices, placements: q.placements, audience: q.audience, topic: q.topic, sensitive: q.sensitive, showResults: q.showResults, active: q.active, sort: q.sort }}
            onDone={() => { setEditing(null); result.reload(); }} onCancel={() => setEditing(null)} />
            : <button className="ct-button ct-button-soft" type="button" onClick={() => setEditing(q.id)}>Edit</button>}
        </article>)}
      </section>
      <section className="ap-section"><h2>How this works</h2><ul>
        <li>One question at a time, at most one per person every {bank.rules.weekDays} days, never twice in one visit. “Not now” counts for the week.</li>
        <li>A question shows only where it is placed and only to its audience. Questions placed on pages that aren’t built yet (Data &amp; Intelligence, bookings) wait until those pages exist.</li>
        <li>Members see the shares once {bank.rules.resultsFloor} people answered. Use groups of at least 50 in reports.</li>
        <li>Once anyone has answered, a question’s answers can be reworded but not added or removed, so counts stay true. Write a new question instead.</li>
        <li>Answers are kept {bank.rules.retentionMonths} months, like analytics events, and are deleted with the member’s account.</li>
      </ul></section>
    </>}
  </div>;
}

function QuestionForm({ bank, id, initial, locked = false, onDone, onCancel }: { bank: Bank; id?: string; initial: Draft; locked?: boolean; onDone: () => void; onCancel: () => void }) {
  const { session } = useSession();
  const [draft, setDraft] = useState<Draft>(initial);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft(d => ({ ...d, [key]: value }));
  const setChoice = (index: number, label: string) => set("choices", draft.choices.map((c, i) => i === index ? { ...c, label } : c));
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!session || busy) return;
    setBusy(true); setIssue("");
    const body = { ...draft, choices: draft.choices.filter(c => c.label.trim()).map(c => c.key ? c : { label: c.label }) };
    try {
      await api(id ? `/api/admin/surveys/${id}` : "/api/admin/surveys", { method: id ? "PUT" : "POST", csrfToken: session.csrfToken, body });
      onDone();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <form className="qq-admin-form" onSubmit={save}>
    <label>Question<input value={draft.prompt} maxLength={140} onChange={e => set("prompt", e.target.value)} placeholder="For example, what did your last braids cost?" /></label>
    <fieldset><legend>Answers{locked ? " (people have answered: reword only)" : ` (2 to ${bank.rules.maxChoices})`}</legend>
      {draft.choices.map((c, i) => <div className="qq-choice-row" key={i}>
        <input aria-label={`Answer ${i + 1}`} value={c.label} maxLength={60} onChange={e => setChoice(i, e.target.value)} />
        {!locked && draft.choices.length > 2 && <button className="ct-button ct-button-soft" type="button" onClick={() => set("choices", draft.choices.filter((_, j) => j !== i))}>Remove</button>}
      </div>)}
      {!locked && draft.choices.length < bank.rules.maxChoices && <button className="ct-button ct-button-soft" type="button" onClick={() => set("choices", [...draft.choices, { key: "", label: "" }])}>Add an answer</button>}
    </fieldset>
    <fieldset><legend>Where it shows</legend><div className="qq-checks">
      {bank.placements.map(p => <label key={p.key}><input type="checkbox" checked={draft.placements.includes(p.key)}
        onChange={e => set("placements", e.target.checked ? [...draft.placements, p.key] : draft.placements.filter(x => x !== p.key))} /> {p.label}</label>)}
    </div></fieldset>
    <label>Who sees it<select value={draft.audience} onChange={e => set("audience", e.target.value)}>{bank.audiences.map(a => <option key={a.key} value={a.key}>{a.label}</option>)}</select></label>
    <label>Topic, for reports<input value={draft.topic} maxLength={60} placeholder="for example style_cost" onChange={e => set("topic", e.target.value)} /></label>
    <label>Order (lower shows first)<NumberBox min={0} max={1000} value={draft.sort} onNumber={value => set("sort", value)} /></label>
    <div className="qq-checks">
      <label><input type="checkbox" checked={draft.showResults} onChange={e => set("showResults", e.target.checked)} /> Show the results to members</label>
      <label><input type="checkbox" checked={draft.sensitive} onChange={e => set("sensitive", e.target.checked)} /> Sensitive: only members who agreed</label>
      <label><input type="checkbox" checked={draft.active} onChange={e => set("active", e.target.checked)} /> On</label>
    </div>
    <p>
      <button className="ct-button" type="submit" disabled={busy}>{busy ? "Saving…" : id ? "Save changes" : "Add question"}</button>{" "}
      <button className="ct-button ct-button-soft" type="button" onClick={onCancel}>Cancel</button>
    </p>
    {issue && <p role="alert">{issue}</p>}
  </form>;
}
