"use client";
import { useState } from "react";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import type { Session } from "./contracts";
import { dayWords, requestLine, type ShopRequest } from "./shop-requests";
import { ANSWER_EFFECT, requestWork, type Answer, type Topic as RequestTopic } from "./shop-work";
import { useAdminSummary } from "./AdminNav";
import { viewerScope } from "./social-scope";

// M-182: what members ask the shop for, added up, with one answer to everybody who waits.
type Topic = RequestTopic & { key: string; title: string; people: number; quantity: number; businessQuantity: number; neededBy: string | null;
  /** M-184: where it stands with purchasing in ERPNext; null until it was sent. */
  purchasing?: RequestTopic["purchasing"];
  requests: (ShopRequest & { accountId: string; displayName: string })[] };
const people = (n: number) => n === 1 ? "1 person" : n + " people";

const PURCHASING: Record<string, string> = { new: "Being sent to purchasing", waiting: "With purchasing", on_order: "Being bought", in_stock: "Purchasing has it in stock", arrived: "Arrived at the shop", told: "Finished by purchasing", closed: "Closed by purchasing without goods", unknown: "Purchasing no longer has it" };
const purchasingWords = ({ status, expectedBy, refused, unsure }: NonNullable<Topic["purchasing"]>) => unsure ? "Ordered, number not certain" : refused ? "Purchasing did not take it; Matlao tries again" : (PURCHASING[status] ?? "With purchasing") + (status === "on_order" && expectedBy ? ", asked for by " + dayWords(expectedBy) : "");

export function AdminShopRequests({ session }: { session: Session }) {
  const result = useResource<{ topics: Topic[] }>("/api/admin/shop/requests", viewerScope(session));
  const { reload: recount } = useAdminSummary();
  const [open, setOpen] = useState<string | null>(null);
  const [status, setStatus] = useState<Answer>("sourcing");
  const [answer, setAnswer] = useState("");
  const [counting, setCounting] = useState<string | null>(null);
  const [number, setNumber] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [receipt, setReceipt] = useState("");

  async function send(topic: Topic) {
    setBusy(true); setIssue(""); setReceipt("");
    try {
      const { told } = await api<{ told: number }>("/api/admin/shop/requests", { method: "POST", csrfToken: session.csrfToken, body: { key: topic.key, status, answer } });
      setReceipt(`${topic.title}: ${people(told)} told.`); setOpen(null); setAnswer(""); result.reload(); recount();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }

  async function count(topic: Topic) {
    setBusy(true); setIssue(""); setReceipt("");
    try {
      const { quantity } = await api<{ quantity: number }>("/api/admin/shop/requests/ordered", { method: "POST", csrfToken: session.csrfToken, body: { key: topic.key, quantity: Number(number) } });
      setReceipt(`${topic.title}: ${quantity.toLocaleString("en-GB")} ordered. Matlao asks for the rest by itself.`); setCounting(null); setNumber(""); result.reload(); recount();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }

  // What needs an answer comes first; the rest keeps its order.
  const topics = [...result.data?.topics ?? []].sort((a, b) => Number(b.needsAnswer) - Number(a.needsAnswer));
  return <div className="ap-hides">
    {receipt && <p className="mb-notice" role="status">{receipt}</p>}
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
            ? <form className="ct-admin-plan-form" onSubmit={event => { event.preventDefault(); void count(topic); }}>
              <small className="as-effect">In ERPNext, open the customer request with the number {topic.purchasing?.reference} and read how many it asks for.</small>
              <input aria-label={"How many of " + topic.title + " are ordered in ERPNext"} placeholder="How many" type="number" inputMode="numeric" min={1} max={100000} step={1} required value={number} onChange={event => setNumber(event.target.value)} />
              {issue && <p className="ct-error-text" role="alert">{issue}</p>}
              <button className="ct-button" type="submit" disabled={busy}>{busy ? "Saving…" : "Save number"}</button>
              <button className="ct-button ct-button-soft" type="button" onClick={() => setCounting(null)}>Cancel</button></form>
            : open === topic.key
            ? <form className="ct-admin-plan-form" onSubmit={event => { event.preventDefault(); void send(topic); }}>
              <select aria-label={"Answer about " + topic.title} value={status} onChange={event => setStatus(event.target.value as Answer)}>
                <option value="sourcing">We’re looking for it</option><option value="available">It can be bought now</option><option value="declined">We can’t get it</option>
              </select>
              <input aria-label={status === "declined" ? "Why the shop can’t get it" : "A word to them (optional)"} placeholder={status === "declined" ? "Why" : "A word to them (optional)"} required={status === "declined"} maxLength={500} value={answer} onChange={event => setAnswer(event.target.value)} />
              <small className="as-effect">{ANSWER_EFFECT[status]}</small>
              {issue && <p className="ct-error-text" role="alert">{issue}</p>}
              <button className="ct-button" type="submit" disabled={busy}>{busy ? "Sending…" : "Tell " + people(topic.people)}</button>
              <button className="ct-button ct-button-soft" type="button" onClick={() => setOpen(null)}>Cancel</button></form>
            : <><small className="as-effect">{requestWork(topic).now}</small>
              {topic.purchasing?.unsure && <button className="ct-button" type="button" aria-label={"Say how many of " + topic.title + " are ordered"} onClick={() => { setCounting(topic.key); setNumber(""); setIssue(""); setOpen(null); }}>Type the number…</button>}
              <button className={"ct-button" + (topic.needsAnswer && !topic.purchasing?.unsure ? "" : " ct-button-soft")} type="button" aria-label={"Answer about " + topic.title} onClick={() => { setOpen(topic.key); setCounting(null); setStatus(requestWork(topic).answer); setAnswer(""); setIssue(""); }}>Answer…</button></>}</td>
        </tr>)}</tbody>
      </table></div>}
  </div>;
}
