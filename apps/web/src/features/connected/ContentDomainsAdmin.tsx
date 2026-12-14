"use client";
import Link from "next/link";
import { useState } from "react";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { Loading, Problem } from "./Shell";

// Admin > Content domains (M-110): which domains Studio offers and the server accepts posts in.
// Staff read the list; admins switch a domain on or off. Only a ready domain (its own style
// categories and rankings exist) can be switched on, and at least one stays on.
type Domain = { id: string; name: string; active: boolean; ready: boolean; open: boolean; posts: number; changedAt: string | null; changedBy: string | null };
type Data = { domains: Domain[] };

export default function ContentDomainsAdmin() {
  return <AccountRequired><ContentDomains /></AccountRequired>;
}

function when(iso: string) {
  return new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Accra" });
}

function ContentDomains() {
  const { session } = useSession();
  const allowed = session?.capabilities.editorialReview === true || session?.capabilities.platformSettings === true;
  const canEdit = session?.capabilities.platformSettings === true;
  const page = useResource<Data>(allowed ? "/api/admin/content-domains" : null, session?.user.id ?? "public");
  const [rows, setRows] = useState<Domain[] | null>(null);
  const [busy, setBusy] = useState("");
  const [issue, setIssue] = useState("");
  const [done, setDone] = useState("");
  if (!allowed) return <div className="ct-page"><div className="ct-empty"><h1>This page isn’t available for your account.</h1><Link className="ct-button" href="/">Return to the feed</Link></div></div>;
  const domains = rows ?? page.data?.domains ?? [];
  async function toggle(domain: Domain) {
    if (!session || busy) return;
    setBusy(domain.id); setIssue(""); setDone("");
    try {
      const result = await api<Data>("/api/admin/content-domains/" + domain.id, { method: "PUT", csrfToken: session.csrfToken, body: { active: !domain.active } });
      setRows(result.domains);
      setDone(`${domain.name} is now ${domain.active ? "off. Studio no longer offers it; posts already in it stay up" : "on. Studio offers it from the next visit"}.`);
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(""); }
  }
  const openCount = domains.filter(domain => domain.open).length;
  return <div className="ct-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Admin</span><h1>Content domains</h1>
      <p>This list controls which domains Studio offers when members post, and which domains the server accepts posts in. A domain only works once it has its own style categories and rankings, so today only Hair can be switched on. The other domains are listed so staff can see what comes next; each one becomes switchable when its style categories and rankings are built.</p>
    </div></header>
    {page.loading && !page.data ? <Loading text="Opening content domains…" /> : page.error ? <Problem message={page.error} retry={page.reload} /> : <>
      <p className="ct-admin-meta">{openCount === 1 ? "1 domain is open for posts." : `${openCount} domains are open for posts.`} {canEdit ? "Switching asks for your password again if you haven’t entered it recently, and is recorded under your name." : "Only admins can switch domains."}</p>
      <div className="ct-admin-table-wrap"><table className="ct-admin-table">
        <thead><tr><th scope="col">Domain</th><th scope="col">Status</th><th scope="col">Live posts</th><th scope="col">Last changed</th>{canEdit && <th scope="col">Action</th>}</tr></thead>
        <tbody>{domains.map(domain => <tr key={domain.id}>
          <th scope="row">{domain.name}</th>
          <td>{domain.open ? "On" : domain.ready ? "Off" : "Not ready: needs style categories and rankings"}</td>
          <td>{domain.posts.toLocaleString()}</td>
          <td>{domain.changedAt ? `${when(domain.changedAt)}${domain.changedBy ? " · " + domain.changedBy : ""}` : "—"}</td>
          {canEdit && <td>{domain.ready
            ? <button type="button" className="ct-button ct-button-soft" disabled={!!busy || (domain.active && openCount <= 1)} title={domain.active && openCount <= 1 ? "Keep at least one domain on, or nobody can post." : undefined} onClick={() => void toggle(domain)}>{busy === domain.id ? "Saving…" : domain.active ? "Switch off" : "Switch on"}</button>
            : <span className="ct-admin-meta">Not ready</span>}</td>}
        </tr>)}</tbody>
      </table></div>
      {done && <p role="status">{done}</p>}
      {issue && <p role="alert">{issue}</p>}
    </>}
  </div>;
}
