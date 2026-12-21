"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { useSession } from "./session";
import { viewerScope } from "./social-scope";
import "./quick-questions.css";

// Quick questions (M-134): one short tap-answer question, placed after a page's own content.
// The rules (owner, 21 December 2026): always skippable, never blocking, at most one a week
// and never twice in one visit, results shown back, answers used only in totals.
// - The browser remembers the week (localStorage) and the visit (sessionStorage), so a page
//   asks the API only when a question could show, and only once the page itself is idle.
// - Members' weeks are kept by the server too; it answers `until` so the browser stops asking.

export type QuickPlacement = "plans" | "promote" | "business" | "data" | "after_post" | "after_save" | "after_booking" | "after_delivery" | "rankings";
type Choice = { key: string; label: string };
type Next = { question: { id: string; prompt: string; choices: Choice[]; placement: QuickPlacement } | null; until?: string; off?: boolean };
export type QuickResults = { total: number; enough: boolean; floor: number; shares: { key: string; label: string; percent: number }[] };
type Answered = { recorded: boolean; until: string | null; results: QuickResults | null };

const UNTIL = "matlao.quickq.until";
const VISIT = "matlao.quickq.visit";
const WEEK_MS = 7 * 86400000;
const read = (store: () => Storage, key: string) => { try { return store().getItem(key); } catch { return null; } };
const write = (store: () => Storage, key: string, value: string | null) => { try { if (value === null) store().removeItem(key); else store().setItem(key, value); } catch { /* private mode */ } };

/** True when the browser already knows no question may show now. */
export function quickQuestionsResting(now = Date.now()): boolean {
  if (typeof window === "undefined") return true;
  if (read(() => sessionStorage, VISIT)) return true;
  const until = Date.parse(read(() => localStorage, UNTIL) ?? "");
  return Number.isFinite(until) && until > now;
}
/** Remember that no question may show before `until`. */
export function restQuickQuestions(until: string | null | undefined) {
  if (until) write(() => localStorage, UNTIL, until);
}
/** Forget the browser's rest, after a member turns quick questions back on. */
export function wakeQuickQuestions() { write(() => localStorage, UNTIL, null); write(() => sessionStorage, VISIT, null); }

/** Waits until the page is idle (or 2 seconds), so the question never competes with the page's own reads (M-111). */
function useIdle(enabled: boolean) {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    const w = window as Window & { requestIdleCallback?: (fn: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    if (w.requestIdleCallback) { const id = w.requestIdleCallback(() => setIdle(true), { timeout: 2000 }); return () => w.cancelIdleCallback?.(id); }
    const id = window.setTimeout(() => setIdle(true), 1500);
    return () => window.clearTimeout(id);
  }, [enabled]);
  return idle;
}

export function QuickQuestion({ placement, subject, className }: { placement: QuickPlacement; subject?: string; className?: string }) {
  const { session, status } = useSession();
  // Decided once on mount: a question that shows stays until answered, even as the visit is marked.
  const [resting] = useState(() => quickQuestionsResting());
  const idle = useIdle(!resting && status !== "loading");
  const next = useResource<Next>(idle && !resting ? `/api/surveys/next?placement=${placement}` : null, viewerScope(session));
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<null | { skipped: boolean; results: QuickResults | null }>(null);
  const [issue, setIssue] = useState("");
  const question = next.data?.question ?? null;

  useEffect(() => {
    if (!next.data) return;
    if (next.data.question) write(() => sessionStorage, VISIT, "1");
    else if (next.data.until) restQuickQuestions(next.data.until);
    else if (next.data.off) restQuickQuestions(new Date(Date.now() + WEEK_MS).toISOString());
  }, [next.data]);

  if (resting || !question) return null;

  async function send(choice: string | null) {
    if (busy || !question) return;
    setBusy(true); setIssue("");
    const body = { question: question.id, placement, ...(choice ? { choice } : { skip: true }), ...(subject ? { subject } : {}) };
    try {
      let answer: Answered;
      if (session) answer = await api<Answered>("/api/surveys/answers", { method: "POST", csrfToken: session.csrfToken, body });
      else {
        const response = await fetch("/api/surveys/answers", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) });
        if (!response.ok) throw new Error("Your answer could not be saved. Please try again later.");
        answer = await response.json() as Answered;
      }
      restQuickQuestions(answer.until ?? new Date(Date.now() + WEEK_MS).toISOString());
      setDone({ skipped: !choice, results: answer.results });
    } catch (error) {
      // A question must never get in the way: on a skip, just let it go.
      if (!choice) { restQuickQuestions(new Date(Date.now() + WEEK_MS).toISOString()); setDone({ skipped: true, results: null }); }
      else setIssue(errorText(error));
    } finally { setBusy(false); }
  }

  if (done?.skipped) return null;
  return <section className={"qq-card" + (className ? " " + className : "")} aria-labelledby={`qq-${question.id}`} aria-live="polite">
    <header className="qq-head">
      <span className="qq-eyebrow">Quick question</span>
      {!done && <button type="button" className="qq-skip" onClick={() => void send(null)} disabled={busy}>Not now</button>}
    </header>
    <h2 id={`qq-${question.id}`}>{question.prompt}</h2>
    {!done ? <>
      <div className="qq-choices" role="group" aria-label="Answers">
        {question.choices.map(c => <button key={c.key} type="button" className="qq-choice" disabled={busy} onClick={() => void send(c.key)}>{c.label}</button>)}
      </div>
      {issue && <p className="qq-issue" role="alert">{issue}</p>}
      <p className="qq-note">One tap, optional. Answers count only in totals, never with your name. <Link href="/questions/">About quick questions</Link></p>
    </> : <ResultView results={done.results} />}
  </section>;
}

export function ResultView({ results, thanks = true }: { results: QuickResults | null; thanks?: boolean }) {
  return <div className="qq-results">
    {thanks && <p className="qq-thanks">Thanks. We won’t ask again for a week.</p>}
    {results?.enough ? <>
      <ul className="qq-bars">{results.shares.map(s => <li key={s.key}>
        <span className="qq-bar-label"><span>{s.label}</span><strong>{s.percent}%</strong></span>
        <span className="qq-bar" aria-hidden="true"><span style={{ width: `${s.percent}%` }} /></span>
      </li>)}</ul>
      <p className="qq-note">{results.total.toLocaleString("en-GB")} people answered. <Link href="/questions/">More results</Link></p>
    </> : results ? <p className="qq-note">Results show once {results.floor} people have answered. <Link href="/questions/">See other results</Link></p> : null}
  </div>;
}

const AFTER_POST = "matlao.quickq.after_post";
/** Studio calls this just before opening a new post, so its page can ask one question about it. */
export function markJustPostedForQuestion(postId: string) { write(() => sessionStorage, AFTER_POST, postId); }

/** A post page's question: after its owner publishes it, or after someone else saves it. */
export function PostQuickQuestion({ postId, owner }: { postId: string; owner: boolean }) {
  const [placement, setPlacement] = useState<QuickPlacement | null>(null);
  useEffect(() => {
    if (owner && read(() => sessionStorage, AFTER_POST) === postId) { write(() => sessionStorage, AFTER_POST, null); setPlacement("after_post"); return; }
    if (owner) return;
    const onSave = (event: Event) => {
      const detail = (event as CustomEvent<{ postId?: string; saved?: boolean }>).detail;
      if (detail?.postId === postId && detail.saved === true) setPlacement(p => p ?? "after_save");
    };
    window.addEventListener("matlao:save", onSave);
    return () => window.removeEventListener("matlao:save", onSave);
  }, [postId, owner]);
  return placement ? <QuickQuestion key={placement} placement={placement} subject={postId} /> : null;
}
