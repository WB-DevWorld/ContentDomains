"use client";
import Link from "next/link";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { viewerScope } from "./social-scope";
import { Loading, Problem } from "./Shell";
import { change } from "./insights-view";
import { isQuiet, pathSteps, shareOf, weekLabel, type PathWeek } from "./search-to-visit";
import "./insights.css";

// Admin > Search to visit (M-176): the last full week first, then where people stop, then
// every week. Counts only; the server leaves out staff and curated accounts.
type PathReport = { practice: boolean; weeks: PathWeek[]; comeback: { days: number; clients: number; cameBack: number }; sharing?: { makers: number; shared: number }; notes: string[] };

export default function AdminSearchToVisit() {
  return <AccountRequired><AdminSearchToVisitContent /></AccountRequired>;
}

function AdminSearchToVisitContent() {
  const { session } = useSession();
  const allowed = session?.capabilities.platformSettings === true;
  const result = useResource<PathReport>(allowed ? "/api/admin/search-to-visit" : null, viewerScope(session));
  if (!session) return <div className="ct-page"><Loading text="Checking your account…" /></div>;
  if (!allowed) return <div className="ct-page"><div className="ct-empty"><h1>This page isn’t available for your account.</h1><Link className="ct-button" href="/">Return to the feed</Link></div></div>;
  return <div className="ct-page ct-settings-page ap-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Admin</span><h1>Search to visit</h1>
      <p>How people get from a search to a completed visit, week by week, and where they stop.</p></div>
      <div className="ap-save"><button className="ct-button ct-button-soft" type="button" onClick={result.reload} disabled={result.loading}>Refresh</button></div></header>
    {result.error ? <Problem message={result.error} retry={result.reload} /> : !result.data ? <Loading text="Counting the weeks…" /> : <Report view={result.data} />}
  </div>;
}

function Report({ view }: { view: PathReport }) {
  const full = view.weeks.filter(week => !week.inProgress);
  const last = full[full.length - 1], before = full[full.length - 2];
  const pair = (key: "usefulSearches" | "visits" | "makersWithNewClient" | "returningClients") => ({ now: last[key], before: before[key] });
  const { comeback } = view;
  return <>
    {view.practice && <p className="ct-muted" role="note">This is a practice server: bookings here are paid with simulated payments, and they are counted.</p>}
    <section className="ap-section" aria-labelledby="sv-last"><h2 id="sv-last">Last full week, {weekLabel(last)}</h2>
      {isQuiet(last) && <p className="ct-muted">Nothing happened on this path that week.</p>}
      <ul className="in-tiles">
        <li className="in-tile"><span>Useful searches</span><strong>{last.usefulSearches}</strong><small>{change(pair("usefulSearches"))}</small></li>
        <li className="in-tile"><span>Enquiries answered within a day</span><strong>{last.enquiriesDue ? `${last.answeredInADay} of ${last.enquiriesDue}` : "None"}</strong><small>{before.enquiriesDue ? `${before.answeredInADay} of ${before.enquiriesDue} the week before` : "None the week before"}</small></li>
        <li className="in-tile"><span>Completed visits</span><strong>{last.visits}</strong><small>{change(pair("visits"))}</small></li>
        <li className="in-tile"><span>Makers with a new client</span><strong>{last.makersWithNewClient}</strong><small>{change(pair("makersWithNewClient"))}</small></li>
        <li className="in-tile"><span>Clients who returned within {comeback.days} days</span><strong>{last.returningClients}</strong><small>{change(pair("returningClients"))}</small></li>
      </ul>
    </section>
    <section className="ap-section" aria-labelledby="sv-stop"><h2 id="sv-stop">Where people stop</h2>
      <p className="ct-muted">Last full week. The aim is that at least 5% of looks opened lead to an enquiry, and that 30% of visits leave a review.</p>
      <ul className="in-list">{pathSteps(last).map(step => <li key={step.label}>{step.label}<span>{step.count}{step.share ? ` · ${step.share}` : ""}</span></li>)}</ul>
    </section>
    <section className="ap-section" aria-labelledby="sv-weeks"><h2 id="sv-weeks">Every week</h2>
      <div className="ct-admin-table-wrap" role="region" aria-labelledby="sv-weeks" tabIndex={0}><table className="ct-admin-table">
        <thead><tr><th scope="col">Week</th><th scope="col">Searches</th><th scope="col">Useful</th><th scope="col">Looks opened</th><th scope="col">Enquiries</th><th scope="col">Answered in a day</th><th scope="col">Bookings paid</th><th scope="col">Visits</th><th scope="col">With a review</th><th scope="col">Makers with a new client</th><th scope="col">Returned</th></tr></thead>
        <tbody>{[...view.weeks].reverse().map(week => <tr key={week.from}><th scope="row">{weekLabel(week)}{week.inProgress ? " (so far)" : ""}</th>
          <td>{week.searches}</td><td>{week.usefulSearches}</td><td>{week.looksOpened}</td><td>{week.enquiries}</td><td>{week.enquiriesDue ? `${week.answeredInADay} of ${week.enquiriesDue}` : "—"}</td><td>{week.bookingsPaid}</td><td>{week.visits}</td><td>{week.visitsReviewed}</td><td>{week.makersWithNewClient}</td><td>{week.returningClients}</td></tr>)}</tbody>
      </table></div>
      <p className="ct-muted">{comeback.clients
        ? `Since the start, ${comeback.cameBack} of ${comeback.clients} clients (${shareOf(comeback.cameBack, comeback.clients)}) came back within ${comeback.days} days of their first visit.`
        : `The share of clients who come back shows once a first visit is more than ${comeback.days} days old.`}</p>
      {Boolean(view.sharing?.makers) && <p className="ct-muted">{view.sharing!.shared} of {view.sharing!.makers} makers with a service ({shareOf(view.sharing!.shared, view.sharing!.makers)}) have shared their own page. The aim is 40%.</p>}
    </section>
    <section className="ap-section"><h2>How this is counted</h2><ul>{view.notes.map(note => <li key={note}>{note}</li>)}</ul></section>
  </>;
}
