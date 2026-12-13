"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { viewerScope } from "./social-scope";
import { Loading, Problem } from "./Shell";

// Admin › Invites (M-090): where new members came from and who brought them. Counts only:
// nothing is paid or granted for an invite until the owner sets reward rules.
type Report = {
  days: number;
  totals: { invite: number; memberLink: number; campaign: number; direct: number };
  campaigns: { source: string; medium: string | null; campaign: string | null; joined: number; posted: number }[];
  inviters: { accountId: string; displayName: string; codes: number; codesUsed: number; brought: number; viaLink: number; posted: number }[];
  recent: { createdAt: string; displayName: string; via: string; referrer: string | null; source: string | null; campaign: string | null; landingPath: string | null }[];
};
const VIA: Record<string, string> = { invite: "Invite code", member_link: "Member's link", campaign: "Tagged campaign link", direct: "No tag" };
const RANGES = [7, 30, 90, 365];

export default function AdminInvites() {
  return <AccountRequired><AdminInvitesContent /></AccountRequired>;
}

/** Builds a link with utm tags so a campaign's sign-ups show up in the report. */
export function taggedLink(origin: string, path: string, source: string, medium: string, campaign: string) {
  const clean = (value: string) => value.trim().toLowerCase().replace(/[^a-z0-9 ._+-]/g, "").slice(0, 64);
  const url = new URL(path.startsWith("/") && !path.startsWith("//") ? path : "/", origin);
  if (clean(source)) url.searchParams.set("utm_source", clean(source));
  if (clean(medium)) url.searchParams.set("utm_medium", clean(medium));
  if (clean(campaign)) url.searchParams.set("utm_campaign", clean(campaign));
  return url.href;
}

function LinkBuilder() {
  const [origin, setOrigin] = useState("");
  const [path, setPath] = useState("/join/");
  const [source, setSource] = useState("whatsapp");
  const [medium, setMedium] = useState("status");
  const [campaign, setCampaign] = useState("pilot");
  useEffect(() => setOrigin(location.origin), []);
  if (!origin) return null;
  const link = taggedLink(origin, path, source, medium, campaign);
  return <section className="ap-section" aria-labelledby="iv-builder"><h2 id="iv-builder">Make a tagged link</h2>
    <p className="ct-muted">Use a tagged link on a poster, a WhatsApp Status, a flyer QR code or an ad. People who join after opening it are counted under that campaign.</p>
    <div className="ap-rules">
      <label className="ct-field">Page<input value={path} onChange={event => setPath(event.target.value)} /></label>
      <label className="ct-field">Source<input value={source} onChange={event => setSource(event.target.value)} placeholder="whatsapp, instagram, flyer" /></label>
      <label className="ct-field">Medium<input value={medium} onChange={event => setMedium(event.target.value)} placeholder="status, story, poster" /></label>
      <label className="ct-field">Campaign<input value={campaign} onChange={event => setCampaign(event.target.value)} placeholder="pilot, madina-launch" /></label>
    </div>
    <label className="ct-field">Link<input readOnly value={link} onFocus={event => event.target.select()} /></label>
  </section>;
}

function AdminInvitesContent() {
  const { session } = useSession();
  const allowed = session?.capabilities.platformSettings === true;
  const [days, setDays] = useState(30);
  const result = useResource<Report>(allowed ? "/api/admin/referrals?days=" + days : null, viewerScope(session));
  if (!session) return <div className="ct-page"><Loading text="Checking your account…" /></div>;
  if (!allowed) return <div className="ct-page"><div className="ct-empty"><h1>This page isn’t available for your account.</h1><Link className="ct-button" href="/">Return to the feed</Link></div></div>;
  const view = result.data;
  const total = view ? view.totals.invite + view.totals.memberLink + view.totals.campaign + view.totals.direct : 0;
  return <div className="ct-page ct-settings-page ap-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Admin</span><h1>Invites and referrals</h1>
      <p>Where new members came from: an invite code, a member’s shared link, a tagged campaign link, or none of these. Nothing is paid or granted for invites yet.</p></div>
      <div className="ap-save"><label className="ct-field">Period<select value={days} onChange={event => setDays(Number(event.target.value))}>{RANGES.map(d => <option key={d} value={d}>Last {d} days</option>)}</select></label>
        <button className="ct-button ct-button-soft" type="button" onClick={result.reload} disabled={result.loading}>Refresh</button></div></header>
    {result.error ? <Problem message={result.error} retry={result.reload} /> : !view ? <Loading text="Counting new members…" /> : <>
      <section className="ap-section" aria-labelledby="iv-totals"><h2 id="iv-totals">{total} new {total === 1 ? "member" : "members"} in the last {view.days} days</h2>
        <dl className="ct-invite-stats ct-invite-stats-admin">
          <div><dt>Invite code</dt><dd>{view.totals.invite}</dd></div>
          <div><dt>Member’s link</dt><dd>{view.totals.memberLink}</dd></div>
          <div><dt>Tagged campaign</dt><dd>{view.totals.campaign}</dd></div>
          <div><dt>No tag</dt><dd>{view.totals.direct}</dd></div>
        </dl>
        <small className="ap-hint">Members who joined before this was added have no source.</small>
      </section>
      <section className="ap-section" aria-labelledby="iv-inviters"><h2 id="iv-inviters">Who brought people in</h2>
        {view.inviters.length === 0 ? <p className="ct-muted">No invites sent or used yet.</p> : <div className="ct-admin-table-wrap"><table className="ct-admin-table">
          <thead><tr><th scope="col">Member</th><th scope="col">Codes</th><th scope="col">Codes used</th><th scope="col">Joined from them</th><th scope="col">Of which by shared link</th><th scope="col">Have posted</th></tr></thead>
          <tbody>{view.inviters.map(r => <tr key={r.accountId}><th scope="row"><Link href={"/profile/?id=" + r.accountId}>{r.displayName}</Link></th><td>{r.codes}</td><td>{r.codesUsed}</td><td><strong>{r.brought}</strong></td><td>{r.viaLink}</td><td>{r.posted}</td></tr>)}</tbody>
        </table></div>}
        <small className="ap-hint">Codes are counted for all time; joins and posts for the chosen period.</small>
      </section>
      <section className="ap-section" aria-labelledby="iv-campaigns"><h2 id="iv-campaigns">Tagged campaigns</h2>
        {view.campaigns.length === 0 ? <p className="ct-muted">No sign-ups from tagged links in this period.</p> : <div className="ct-admin-table-wrap"><table className="ct-admin-table">
          <thead><tr><th scope="col">Source</th><th scope="col">Medium</th><th scope="col">Campaign</th><th scope="col">Joined</th><th scope="col">Have posted</th></tr></thead>
          <tbody>{view.campaigns.map(c => <tr key={c.source + c.medium + c.campaign}><td>{c.source}</td><td>{c.medium ?? "—"}</td><td>{c.campaign ?? "—"}</td><td>{c.joined}</td><td>{c.posted}</td></tr>)}</tbody>
        </table></div>}
      </section>
      <LinkBuilder />
      <section className="ap-section" aria-labelledby="iv-recent"><h2 id="iv-recent">Latest new members</h2>
        {view.recent.length === 0 ? <p className="ct-muted">Nobody joined in this period.</p> : <div className="ct-admin-table-wrap"><table className="ct-admin-table">
          <thead><tr><th scope="col">Joined</th><th scope="col">Member</th><th scope="col">How</th><th scope="col">Brought by</th><th scope="col">Campaign</th><th scope="col">First page</th></tr></thead>
          <tbody>{view.recent.map((r, i) => <tr key={r.createdAt + i}><td>{new Date(r.createdAt).toLocaleString()}</td><td>{r.displayName}</td><td>{VIA[r.via] ?? r.via}</td><td>{r.referrer ?? "—"}</td><td>{[r.source, r.campaign].filter(Boolean).join(" · ") || "—"}</td><td>{r.landingPath ?? "—"}</td></tr>)}</tbody>
        </table></div>}
      </section>
    </>}
  </div>;
}
