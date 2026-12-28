"use client";
import { useEffect, useRef, useState } from "react";
import { api, errorText } from "./api";
import { NumberBox } from "./number-box";
import { useResource } from "./resource";
import type { Session } from "./contracts";
import { dayWords, requestLine, type ShopRequest } from "./shop-requests";
import { ANSWER_EFFECT, numberDoubt, requestWork, type Answer, type Topic as RequestTopic } from "./shop-work";
import { useAdminSummary } from "./AdminNav";
import { viewerScope } from "./social-scope";

// M-182: what members ask the shop for, added up, with one answer to everybody who waits.
type Topic = RequestTopic & { key: string; title: string; people: number; businessQuantity: number; neededBy: string | null;
  /** M-184: where it stands with purchasing in ERPNext; null until it was sent. */
  purchasing?: RequestTopic["purchasing"];
  requests: (ShopRequest & { accountId: string; displayName: string })[] };
const people = (n: number) => n === 1 ? "1 person" : n + " people";

const PURCHASING: Record<string, string> = { new: "Being sent to purchasing", waiting: "With purchasing", on_order: "Being bought", in_stock: "Purchasing has it in stock", arrived: "Arrived at the shop", told: "Finished by purchasing", closed: "Closed by purchasing without goods", unknown: "Purchasing no longer has it" };
const purchasingWords = ({ status, expectedBy, refused, unsure, missing }: NonNullable<Topic["purchasing"]>) => unsure ? "Ordered, number not certain" : refused && !missing ? "Purchasing did not take it; Matlao tries again" : (PURCHASING[status] ?? "With purchasing") + (status === "on_order" && expectedBy ? ", asked for by " + dayWords(expectedBy) : "");

export function AdminShopRequests({ session }: { session: Session }) {
  const result = useResource<{ topics: Topic[] }>("/api/admin/shop/requests", viewerScope(session));
  const { reload: recount } = useAdminSummary();
  const [open, setOpen] = useState<string | null>(null);
  const [status, setStatus] = useState<Answer>("sourcing");
  const [answer, setAnswer] = useState("");
  const [counting, setCounting] = useState<string | null>(null);
  const [repeating, setRepeating] = useState<string | null>(null);
  const [number, setNumber] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [receipt, setReceipt] = useState("");
  const [doubt, setDoubt] = useState("");
  const page = useRef<HTMLDivElement>(null);
  // Where the keyboard goes once the part it was in is gone: the open form, the button that opened it, or the result.
  const [focus, setFocus] = useState<{ at: "field" | "result" } | { at: "answer" | "count" | "again"; key: string } | null>(null);
  useEffect(() => {
    if (!focus) return;
    const places = [...page.current?.querySelectorAll<HTMLElement>("[data-focus]") ?? []];
    places.find(place => place.dataset.focus === focus.at && (!("key" in focus) || place.dataset.topic === focus.key))?.focus();
  }, [focus]);

  async function send(topic: Topic) {
    setBusy(true); setIssue(""); setReceipt("");
    try {
      const { told } = await api<{ told: number }>("/api/admin/shop/requests", { method: "POST", csrfToken: session.csrfToken, body: { key: topic.key, status, answer } });
      setReceipt(`${topic.title}: ${people(told)} told.`); setOpen(null); setAnswer(""); setFocus({ at: "result" }); result.reload(); recount();
    } catch (error) { setIssue(errorText(error)); setFocus({ at: "field" }); }
    finally { setBusy(false); }
  }

  async function again(topic: Topic) {
    setBusy(true); setIssue(""); setReceipt("");
    try {
      const { quantity } = await api<{ quantity: number }>("/api/admin/shop/requests/again", { method: "POST", csrfToken: session.csrfToken, body: { key: topic.key, quantity: topic.purchasing?.stuck } });
      setReceipt(`${topic.title}: Matlao asks purchasing for ${quantity.toLocaleString("en-GB")} again within a few minutes.`); setRepeating(null); setFocus({ at: "result" }); result.reload(); recount();
    } catch (error) { setIssue(errorText(error)); setFocus({ at: "field" }); result.reload(); }
    finally { setBusy(false); }
  }

  async function count(topic: Topic) {
    const question = numberDoubt(Number(number), topic.quantity);
    if (question && question !== doubt) { setDoubt(question); return; }
    setBusy(true); setIssue(""); setReceipt("");
    try {
      const { quantity } = await api<{ quantity: number }>("/api/admin/shop/requests/ordered", { method: "POST", csrfToken: session.csrfToken, body: { key: topic.key, reference: topic.purchasing?.reference, quantity: Number(number) } });
      setReceipt(`${topic.title}: ${quantity.toLocaleString("en-GB")} ordered. Matlao asks for the rest by itself.`); setCounting(null); setNumber(""); setFocus({ at: "result" }); result.reload(); recount();
    } catch (error) { setIssue(errorText(error)); setDoubt(""); setFocus({ at: "field" }); }
    finally { setBusy(false); }
  }

  // What needs an answer comes first; the rest keeps its order.
  const topics = [...result.data?.topics ?? []].sort((a, b) => Number(b.needsAnswer) - Number(a.needsAnswer));
  return <div className="ap-hides" ref={page}>
    {receipt && <p className="mb-notice" role="status" data-focus="result" tabIndex={-1}>{receipt}</p>}
    {result.error ? <p className="ct-error-text" role="alert">{result.error} <button className="ct-button ct-button-soft" type="button" onClick={result.reload}>Try again</button></p>
      : !result.data ? <p className="ct-muted">Opening requests…</p>
      : !topics.length ? <p className="ct-muted">Nobody is waiting for anything.</p>
      : <div className="ct-admin-table-wrap as-asked"><table className="ct-admin-table">
        <thead><tr><th scope="col">Asked for</th><th scope="col">Wanted</th><th scope="col">Needed by</th><th scope="col">What to do</th></tr></thead>
        <tbody>{topics.map(topic => <tr key={topic.key}>
          <td><strong>{topic.title}</strong>{topic.status === "sourcing" && <span className="ct-admin-badge">Looking for it</span>}{topic.purchasing && <small>{purchasingWords(topic.purchasing)}</small>}
            <details><summary>{people(topic.people)}</summary><ul>{topic.requests.map(request => <li key={request.id}>{request.displayName}: {requestLine(request)}{request.details && <small>{request.details}</small>}</li>)}</ul></details></td>
          <td data-label="Wanted">{topic.quantity.toLocaleString("en-GB")}{topic.businessPeople > 0 && <small>{topic.businessQuantity.toLocaleString("en-GB")} for {topic.businessPeople === 1 ? "a business" : topic.businessPeople + " businesses"}</small>}</td>
          <td data-label="Needed by">{topic.neededBy ? dayWords(topic.neededBy) : "–"}</td>
          <td>{counting === topic.key
            ? <form className="ct-admin-plan-form" onKeyDown={event => { if (event.repeat && event.key === "Enter") event.preventDefault(); /* a held Enter must not answer the question it raised */ }} onSubmit={event => { event.preventDefault(); void count(topic); }}>
              <small className="as-effect">In ERPNext, open the customer request with the number {topic.purchasing?.reference} and read how many it asks for.</small>
              <NumberBox aria-label={"How many of " + topic.title + " are ordered in ERPNext"} placeholder="How many" data-focus="field" min={1} max={100000} required value={number} onText={value => { setNumber(value); setDoubt(""); }} />
              {doubt && <p className="as-effect" role="alert">{doubt}</p>}
              {issue && <p className="ct-error-text" role="alert">{issue}</p>}
              <button className="ct-button" type="submit" disabled={busy}>{busy ? "Saving…" : doubt ? "Yes, save " + Number(number).toLocaleString("en-GB") : "Save number"}</button>
              <button className="ct-button ct-button-soft" type="button" onClick={() => { setCounting(null); setFocus({ at: "count", key: topic.key }); }}>Cancel</button></form>
            : repeating === topic.key
            ? <div className="ct-admin-plan-form">
              <p className="as-effect" data-focus="field" tabIndex={-1}>Purchasing is asked for {(topic.purchasing?.stuck ?? 0).toLocaleString("en-GB")} more. If the first ones are still here, they are bought twice.</p>
              {issue && <p className="ct-error-text" role="alert">{issue}</p>}
              <button className="ct-button" type="button" disabled={busy} onClick={() => void again(topic)}>{busy ? "Asking…" : "They were sold, ask again"}</button>
              <button className="ct-button ct-button-soft" type="button" onClick={() => { setRepeating(null); setIssue(""); setFocus({ at: "again", key: topic.key }); }}>Cancel</button></div>
            : open === topic.key
            ? <form className="ct-admin-plan-form" onSubmit={event => { event.preventDefault(); void send(topic); }}>
              <select data-focus="field" aria-label={"Answer about " + topic.title} value={status} onChange={event => setStatus(event.target.value as Answer)}>
                <option value="sourcing">We’re looking for it</option><option value="available">It can be bought now</option><option value="declined">We can’t get it</option>
              </select>
              <input aria-label={status === "declined" ? "Why the shop can’t get it" : "A word to them (optional)"} placeholder={status === "declined" ? "Why" : "A word to them (optional)"} required={status === "declined"} maxLength={500} value={answer} onChange={event => setAnswer(event.target.value)} />
              <small className="as-effect">{ANSWER_EFFECT[status]}</small>
              {issue && <p className="ct-error-text" role="alert">{issue}</p>}
              <button className="ct-button" type="submit" disabled={busy}>{busy ? "Sending…" : "Tell " + people(topic.people)}</button>
              <button className="ct-button ct-button-soft" type="button" onClick={() => { setOpen(null); setFocus({ at: "answer", key: topic.key }); }}>Cancel</button></form>
            : <><small className="as-effect">{requestWork(topic).now}</small>
              {topic.purchasing?.unsure && <button className="ct-button" type="button" data-focus="count" data-topic={topic.key} aria-label={"Say how many of " + topic.title + " are ordered"} onClick={() => { setCounting(topic.key); setNumber(""); setDoubt(""); setIssue(""); setOpen(null); setRepeating(null); setFocus({ at: "field" }); }}>Type the number…</button>}
              {!topic.purchasing?.unsure && Boolean(topic.purchasing?.stuck) && <button className="ct-button ct-button-soft" type="button" data-focus="again" data-topic={topic.key} aria-label={"Ask again for " + topic.title} onClick={() => { setRepeating(topic.key); setCounting(null); setOpen(null); setIssue(""); setFocus({ at: "field" }); }}>Ask again…</button>}
              <button className={"ct-button" + (topic.needsAnswer && !topic.purchasing?.unsure ? "" : " ct-button-soft")} type="button" data-focus="answer" data-topic={topic.key} aria-label={"Answer about " + topic.title} onClick={() => { setOpen(topic.key); setCounting(null); setRepeating(null); setStatus(requestWork(topic).answer); setAnswer(""); setIssue(""); setFocus({ at: "field" }); }}>Answer…</button></>}</td>
        </tr>)}</tbody>
      </table></div>}
  </div>;
}
