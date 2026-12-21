"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, errorText } from "./api";
import type { Notification, Page } from "./contracts";
import { postPath } from "./mode";
import { useResource } from "./resource";
import { useSession } from "./session";
import { Empty, Loading, Problem } from "./Shell";
import PushSettings from "./PushSettings";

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
    <PushSettings onChange={resource.reload} />
    {issue && <Problem message={issue} />}
    {resource.loading && !resource.data ? <Loading text="Opening your updates…" /> : resource.error ? <Problem message={resource.error} retry={resource.reload} /> : !resource.data?.items.length ? <Empty title="You’re all caught up."><p>Publication updates and other notices for your account will appear here.</p></Empty> : <div className="ct-notice-list">{resource.data.items.map(notice => <article key={notice.id} className={"ct-notice" + (!notice.readAt ? " unread" : "")}><div><span className="ct-eyebrow">{notice.readAt ? "Update" : "New update"}</span><h3>{notice.title}</h3><p>{notice.body}</p>{notice.postId ? <Link className="ct-text-link" href={postPath(notice.postId)}>Open post ↗</Link> : notice.kind === "contact" ? <Link className="ct-text-link" href="/help/contact/#mine">Open your messages ↗</Link> : notice.kind.startsWith("enquiry") ? <Link className="ct-text-link" href="/activity/?tab=enquiries">Open enquiries ↗</Link> : null}</div>{!notice.readAt && <button type="button" className="ct-text-button" disabled={Boolean(reading)} onClick={() => void markRead(notice.id)}>{reading === notice.id ? "Saving…" : "Mark read"}</button>}</article>)}</div>}
  </section>;
}
