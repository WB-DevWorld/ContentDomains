"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, errorText } from "./api";
import type { Notification, Page } from "./contracts";
import { useResource } from "./resource";
import { useSession } from "./session";
import { Empty, Loading, Problem } from "./Shell";
import PushSettings from "./PushSettings";

/** Day and time: two notices about orders on one day must be told apart (M-224). */
const noticeTime = (at: string) => new Date(at).toLocaleString("en-GH", { dateStyle: "medium", timeStyle: "short" });

export default function Notifications() {
  const { session } = useSession();
  const resource = useResource<Page<Notification>>("/api/notifications", session!.account.id);
  const [reading, setReading] = useState("");
  const [issue, setIssue] = useState("");
  useEffect(() => { const refresh = () => resource.reload(); window.addEventListener("focus", refresh); return () => window.removeEventListener("focus", refresh); }, [resource.reload]);
  async function markRead(id: string) {
    if (reading) return;
    setReading(id); setIssue("");
    try { await api("/api/notifications/" + encodeURIComponent(id) + "/read", { method: "PATCH", csrfToken: session!.csrfToken }); resource.reload(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setReading(""); }
  }
  return <section className="ct-updates"><div className="ct-section-heading"><h2>Your updates</h2><button type="button" className="ct-text-button" onClick={resource.reload} disabled={resource.loading}>Refresh</button></div>
    {issue && <Problem message={issue} />}
    {resource.loading && !resource.data ? <Loading text="Opening your updates…" /> : resource.error ? <Problem message={resource.error} retry={resource.reload} /> : !resource.data?.items.length ? <Empty title="You’re all caught up."><p>Replies, new followers and news about your posts will appear here.</p></Empty> : <div className="ct-notice-list">{resource.data.items.map(notice => <article key={notice.id} className={"ct-notice" + (!notice.readAt ? " unread" : "")}><div><span className="ct-eyebrow">{notice.readAt ? "Update" : "New update"} · <time dateTime={notice.createdAt}>{noticeTime(notice.createdAt)}</time></span><h3>{notice.title}</h3><p>{notice.body}</p>{notice.link && <Link className="ct-text-link" href={notice.link.href}>{notice.link.label} ↗</Link>}</div>{!notice.readAt && <button type="button" className="ct-text-button" disabled={Boolean(reading)} onClick={() => void markRead(notice.id)}>{reading === notice.id ? "Saving…" : "Mark read"}</button>}</article>)}</div>}
    <PushSettings onChange={resource.reload} ready={Boolean(resource.data || resource.error)} />
  </section>;
}
