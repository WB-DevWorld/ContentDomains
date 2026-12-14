"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { Loading, Problem } from "./Shell";

// Admin › Content domains (M-110): staff add domains and type each domain's style categories,
// with no code. A domain is ready once it has style categories and a published ranking (from
// Keywords and rankings); admins then switch it on, and Studio offers it. Moderators read.
type Domain = {
  id: string; name: string; active: boolean; ready: boolean; open: boolean; styleCategories: string[];
  keywordImports: number; rankings: number; posts: number; changedAt: string | null; changedBy: string | null;
};
type Data = { domains: Domain[] };

export default function ContentDomainsAdmin() {
  return <AccountRequired><ContentDomains /></AccountRequired>;
}

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Accra" });
const lines = (text: string) => text.split(/\n|,/).map(item => item.trim()).filter(Boolean);

function status(domain: Domain) {
  if (domain.open) return "On";
  if (domain.ready) return "Off";
  const missing = [!domain.styleCategories.length && "style categories", domain.id !== "hair" && !domain.rankings && "a published ranking"].filter(Boolean);
  return "Not ready: needs " + missing.join(" and ");
}

function ContentDomains() {
  const { session } = useSession();
  const allowed = session?.capabilities.editorialReview === true || session?.capabilities.platformSettings === true;
  const canEdit = session?.capabilities.platformSettings === true;
  const page = useResource<Data>(allowed ? "/api/admin/content-domains" : null, session?.user.id ?? "public");
  const [rows, setRows] = useState<Domain[] | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState("");
  const [issue, setIssue] = useState("");
  const [done, setDone] = useState("");
  if (!allowed) return <div className="ct-page"><div className="ct-empty"><h1>This page isn’t available for your account.</h1><Link className="ct-button" href="/">Return to the feed</Link></div></div>;
  const domains = rows ?? page.data?.domains ?? [];
  const openCount = domains.filter(domain => domain.open).length;

  async function send(key: string, path: string, method: "POST" | "PUT", body: unknown, message: string) {
    if (!session || busy) return false;
    setBusy(key); setIssue(""); setDone("");
    try {
      const result = await api<Data>(path, { method, csrfToken: session.csrfToken, body });
      setRows(result.domains); setDone(message); return true;
    } catch (error) { setIssue(errorText(error)); return false; }
    finally { setBusy(""); }
  }
  const toggle = (domain: Domain) => void send("toggle:" + domain.id, "/api/admin/content-domains/" + domain.id, "PUT", { active: !domain.active },
    domain.active ? `${domain.name} is off. Studio no longer offers it; posts already in it stay up.` : `${domain.name} is on. Studio offers it from the next visit.`);

  return <div className="ct-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Admin</span><h1>Content domains</h1>
      <p>This list controls which domains Studio offers when members post, and which domains the server accepts posts in. A domain only works once it has its own style categories and rankings. Add a domain and type its style categories here; build its ranking from that domain’s keyword import in <Link href="/admin/research/">Keywords and rankings</Link> and publish it. Then switch the domain on. No code or server work is needed. Today only Hair is ready.</p>
    </div></header>
    {page.loading && !page.data ? <Loading text="Opening content domains…" /> : page.error ? <Problem message={page.error} retry={page.reload} /> : <>
      <p className="ct-admin-meta">{openCount === 1 ? "1 domain is open for posts." : `${openCount} domains are open for posts.`} {canEdit ? "Each change asks for your password again if you haven’t entered it recently, and is recorded under your name." : "Only admins can change domains."}</p>
      {canEdit && <AddDomain busy={busy === "add"} onAdd={(name, categories) => send("add", "/api/admin/content-domains", "POST", { name, styleCategories: categories }, `${name} was added. It stays off until it has style categories and a published ranking.`)} />}
      <div className="ct-admin-table-wrap"><table className="ct-admin-table">
        <thead><tr><th scope="col">Domain</th><th scope="col">Status</th><th scope="col">Style categories</th><th scope="col">Keyword imports</th><th scope="col">Published rankings</th><th scope="col">Live posts</th><th scope="col">Last changed</th>{canEdit && <th scope="col">Action</th>}</tr></thead>
        <tbody>{domains.map(domain => <DomainRows key={domain.id} domain={domain} canEdit={canEdit} openCount={openCount} busy={busy} editing={editing === domain.id}
          onEdit={() => { setEditing(editing === domain.id ? null : domain.id); setIssue(""); setDone(""); }}
          onToggle={() => toggle(domain)}
          onSave={async (name, categories) => { if (await send("save:" + domain.id, "/api/admin/content-domains/" + domain.id, "PUT", { name, styleCategories: categories }, `${name} was saved.`)) setEditing(null); }} />)}</tbody>
      </table></div>
      {done && <p role="status">{done}</p>}
      {issue && <p role="alert">{issue}</p>}
    </>}
  </div>;
}

function AddDomain({ busy, onAdd }: { busy: boolean; onAdd: (name: string, categories: string[]) => Promise<boolean | undefined> }) {
  const [name, setName] = useState("");
  const [categories, setCategories] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (await onAdd(name.trim(), lines(categories))) { setName(""); setCategories(""); }
  }
  return <details className="ct-form-section"><summary><strong>Add a domain</strong></summary>
    <form onSubmit={event => void submit(event)}>
      <div className="ct-admin-toolbar">
        <label className="ct-field">Name<input value={name} required minLength={2} maxLength={60} placeholder="e.g. Nails" onChange={event => setName(event.target.value)} /></label>
      </div>
      <label className="ct-field">Style categories <span className="ct-optional">One per line</span><textarea rows={4} value={categories} placeholder={"Acrylics\nGel\nNail art"} onChange={event => setCategories(event.target.value)} /></label>
      <button className="ct-button" type="submit" disabled={busy || name.trim().length < 2}>{busy ? "Adding…" : "Add domain"}</button>
    </form>
  </details>;
}

function DomainRows({ domain, canEdit, openCount, busy, editing, onEdit, onToggle, onSave }: {
  domain: Domain; canEdit: boolean; openCount: number; busy: string; editing: boolean;
  onEdit: () => void; onToggle: () => void; onSave: (name: string, categories: string[]) => Promise<void>;
}) {
  const [name, setName] = useState(domain.name);
  const [categories, setCategories] = useState(domain.styleCategories.join("\n"));
  const lastOpen = domain.open && openCount <= 1;
  return <>
    <tr>
      <th scope="row">{domain.name}</th>
      <td>{status(domain)}</td>
      <td>{domain.styleCategories.length ? <span title={domain.styleCategories.join(", ")}>{domain.styleCategories.length}</span> : "—"}</td>
      <td>{domain.keywordImports.toLocaleString()}</td>
      <td>{domain.rankings.toLocaleString()}</td>
      <td>{domain.posts.toLocaleString()}</td>
      <td>{domain.changedAt ? `${when(domain.changedAt)}${domain.changedBy ? " · " + domain.changedBy : ""}` : "—"}</td>
      {canEdit && <td><div className="ct-admin-actions">
        <button type="button" className="ct-button ct-button-soft" aria-expanded={editing} onClick={() => { setName(domain.name); setCategories(domain.styleCategories.join("\n")); onEdit(); }}>{editing ? "Close" : "Edit"}</button>
        {(domain.ready || domain.active) && <button type="button" className="ct-button ct-button-soft" disabled={!!busy || lastOpen} title={lastOpen ? "Keep at least one domain on, or nobody can post." : undefined} onClick={onToggle}>{busy === "toggle:" + domain.id ? "Saving…" : domain.active ? "Switch off" : "Switch on"}</button>}
      </div></td>}
    </tr>
    {editing && <tr><td colSpan={8}>
      <form onSubmit={event => { event.preventDefault(); void onSave(name.trim(), lines(categories)); }}>
        <div className="ct-admin-toolbar"><label className="ct-field">Name<input value={name} required minLength={2} maxLength={60} onChange={event => setName(event.target.value)} /></label></div>
        <label className="ct-field">Style categories <span className="ct-optional">One per line, in the order Studio shows them</span><textarea rows={Math.min(12, Math.max(4, domain.styleCategories.length + 1))} value={categories} onChange={event => setCategories(event.target.value)} /></label>
        <p className="ct-admin-meta">Posts keep the category they were published with. Removing every category is refused while the domain is on.{domain.id !== "hair" && !domain.rankings ? <> This domain still needs a published ranking: start one in <Link href="/admin/research/">Keywords and rankings</Link>.</> : null}</p>
        <button className="ct-button" type="submit" disabled={!!busy}>{busy === "save:" + domain.id ? "Saving…" : "Save"}</button>
      </form>
    </td></tr>}
  </>;
}
