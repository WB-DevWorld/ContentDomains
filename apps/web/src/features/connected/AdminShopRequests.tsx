"use client";
import { useState } from "react";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import type { Session } from "./contracts";
import { dayWords, requestLine, type ShopRequest } from "./shop-requests";
import { viewerScope } from "./social-scope";

// M-182: what members ask the shop for, added up, with one answer to everybody who waits.
type Topic = { key: string; productId: string | null; title: string; people: number; quantity: number; businessPeople: number; businessQuantity: number; neededBy: string | null; status: "open" | "sourcing";
  /** M-184: where it stands with purchasing in ERPNext; null until it was sent. */
  purchasing?: { status: string; expectedBy: string | null; refused: boolean } | null;
  requests: (ShopRequest & { accountId: string; displayName: string })[] };
const people = (n: number) => n === 1 ? "1 person" : n + " people";

const PURCHASING: Record<string, string> = { new: "Being sent to purchasing", waiting: "With purchasing", on_order: "Being bought", in_stock: "Purchasing has it in stock", arrived: "Arrived at the shop", told: "Finished by purchasing", closed: "Closed by purchasing without goods", unknown: "Purchasing no longer has it" };
const purchasingWords = ({ status, expectedBy, refused }: NonNullable<Topic["purchasing"]>) => refused ? "Purchasing did not take it; Matlao tries again" : (PURCHASING[status] ?? "With purchasing") + (status === "on_order" && expectedBy ? ", asked for by " + dayWords(expectedBy) : "");

export function AdminShopRequests({ session }: { session: Session }) {
  const result = useResource<{ topics: Topic[] }>("/api/admin/shop/requests", viewerScope(session));
  const [open, setOpen] = useState<string | null>(null);
  const [status, setStatus] = useState("sourcing");
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [receipt, setReceipt] = useState("");

  async function send(topic: Topic) {
    setBusy(true); setIssue(""); setReceipt("");
    try {
      const { told } = await api<{ told: number }>("/api/admin/shop/requests", { method: "POST", csrfToken: session.csrfToken, body: { key: topic.key, status, answer } });
      setReceipt(`${topic.title}: ${people(told)} told.`); setOpen(null); setAnswer(""); result.reload();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }

  const topics = result.data?.topics ?? [];
  return <div className="ap-hides">
    {receipt && <p className="mb-notice" role="status">{receipt}</p>}
    {result.error ? <p className="ct-error-text" role="alert">{result.error} <button className="ct-button ct-button-soft" type="button" onClick={result.reload}>Try again</button></p>
      : !result.data ? <p className="ct-muted">Opening requests…</p>
      : !topics.length ? <p className="ct-muted">Nobody is waiting for anything.</p>
      : <div className="ct-admin-table-wrap"><table className="ct-admin-table">
        <thead><tr><th scope="col">Asked for</th><th scope="col">Wanted</th><th scope="col">Needed by</th><th scope="col">Step</th></tr></thead>
        <tbody>{topics.map(topic => <tr key={topic.key}>
          <td><strong>{topic.title}</strong>{topic.status === "sourcing" && <span className="ct-admin-badge">Looking for it</span>}{topic.purchasing && <small>{purchasingWords(topic.purchasing)}</small>}
            <details><summary>{people(topic.people)}</summary><ul>{topic.requests.map(request => <li key={request.id}>{request.displayName}: {requestLine(request)}{request.details && <small>{request.details}</small>}</li>)}</ul></details></td>
          <td>{topic.quantity.toLocaleString("en-GB")}{topic.businessPeople > 0 && <small>{topic.businessQuantity.toLocaleString("en-GB")} for {topic.businessPeople === 1 ? "a business" : topic.businessPeople + " businesses"}</small>}</td>
          <td>{topic.neededBy ? dayWords(topic.neededBy) : "–"}</td>
          <td>{open === topic.key
            ? <form className="ct-admin-plan-form" onSubmit={event => { event.preventDefault(); void send(topic); }}>
              <select aria-label={"Answer about " + topic.title} value={status} onChange={event => setStatus(event.target.value)}>
                <option value="sourcing">We’re looking for it</option><option value="available">It can be bought now</option><option value="declined">We can’t get it</option>
              </select>
              <input aria-label={status === "declined" ? "Why the shop can’t get it" : "A word to them (optional)"} placeholder={status === "declined" ? "Why" : "A word to them (optional)"} required={status === "declined"} maxLength={500} value={answer} onChange={event => setAnswer(event.target.value)} />
              {issue && <p className="ct-error-text" role="alert">{issue}</p>}
              <button className="ct-button" type="submit" disabled={busy}>{busy ? "Sending…" : "Tell " + people(topic.people)}</button>
              <button className="ct-button ct-button-soft" type="button" onClick={() => setOpen(null)}>Cancel</button></form>
            : <button className="ct-button ct-button-soft" type="button" aria-label={"Answer about " + topic.title} onClick={() => { setOpen(topic.key); setStatus(topic.status === "sourcing" ? "available" : "sourcing"); setAnswer(""); setIssue(""); }}>Answer…</button>}</td>
        </tr>)}</tbody>
      </table></div>}
  </div>;
}
