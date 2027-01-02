"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ScrollRow } from "../../components/ScrollRow";
import { ADMIN_HOME, currentPage, hasQueue, isAdminPath, visibleGroups, type AdminGroup, type AdminPage } from "./admin-sections";
import { useResource } from "./resource";
import type { ShopTask } from "./shop-work";
import { useSession } from "./session";

export { ADMIN_PATHS, isAdminPath } from "./admin-sections";

// Admin navigation (M-041, regrouped by M-101). Twenty-odd pages are grouped by the job
// a staff member is doing (docs/design/07-ADMIN-DOCTRINE.md). Wide screens get a sticky
// sidebar with every group in view; narrower screens get the current group's pages in
// one row and an "All admin pages" panel. Queue links carry the number of items waiting.

/** Each part is null for staff whose role does not cover it. */
export type AdminSummary = {
  review: { posts: number; reports: number; places: number; articles: number; services: number; appeals: number; total: number } | null;
  moderation: { total: number } | null;
  /** Messages from Contact Matlao that wait for an answer; safety is part of the total. */
  contact: { safety: number; total: number } | null;
  bookings: { total: number } | null;
  shop: { orders: Record<ShopTask, number>; requests: number; total: number } | null;
  /** Place updates that wait for a decision (M-239); only for an admin. */
  placeUpdates?: { total: number };
};
type SummaryState = { data: AdminSummary | null; reload: () => void };
const SummaryContext = createContext<SummaryState>({ data: null, reload: () => {} });
/** Counts of work waiting for staff; null until loaded or for roles without a queue. */
export function useAdminSummary() { return useContext(SummaryContext); }

/** Wraps every admin page: navigation beside (or above) the page, one shared summary. */
export function AdminFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { session } = useSession();
  const groups = visibleGroups(session);
  const inAdmin = isAdminPath(pathname) && groups.length > 0;
  const counted = inAdmin && hasQueue(session);
  const summary = useResource<AdminSummary>(counted ? "/api/admin/summary" : null, session?.user.id ?? "public");
  // Refresh the counts when staff move between admin pages, so a cleared queue updates.
  const { reload } = summary;
  const seen = useRef(pathname);
  useEffect(() => { if (counted && seen.current !== pathname) reload(); seen.current = pathname; }, [pathname, counted, reload]);
  if (!inAdmin) return <>{children}</>;
  return <SummaryContext.Provider value={{ data: summary.data, reload }}>
    <div className="ct-admin-frame">
      <AdminNav groups={groups} summary={summary.data} />
      <div className="ct-admin-body">{children}</div>
    </div>
  </SummaryContext.Provider>;
}

function countFor(page: AdminPage, summary: AdminSummary | null) {
  if (!summary || !page.count) return 0;
  // Requests for another review are answered on the Moderation page, so they count there.
  if (page.count === "shop" || page.count === "contact" || page.count === "bookings" || page.count === "placeUpdates") return summary[page.count]?.total ?? 0;
  const { review, moderation } = summary;
  if (!review || !moderation) return 0;
  return page.count === "review" ? review.total - review.appeals : moderation.total + review.appeals;
}

function PageLink({ page, here, summary }: { page: AdminPage; here?: string; summary: AdminSummary | null }) {
  const count = countFor(page, summary);
  return <Link href={page.href} aria-current={page.href === here ? "page" : undefined}>
    <span>{page.label}</span>
    {count > 0 && <span className="ct-admin-count" aria-label={`${count} waiting`}>{count > 99 ? "99+" : count}</span>}
  </Link>;
}

function AdminNav({ groups, summary }: { groups: AdminGroup[]; summary: AdminSummary | null }) {
  const pathname = usePathname();
  const found = currentPage(pathname, groups);
  const here = found?.page.href;
  const [open, setOpen] = useState(false);
  const panelId = useId();
  useEffect(() => { setOpen(false); }, [pathname]);
  const siblings = found?.group?.pages ?? [];
  return <>
    {/* Wide screens: every group in a sticky sidebar. */}
    <nav className="ct-admin-side" aria-label="Admin">
      <Link className="ct-admin-side-title" href={ADMIN_HOME.href} aria-current={here === ADMIN_HOME.href ? "page" : undefined}>Admin</Link>
      {groups.map(group => <section key={group.id} aria-labelledby={`admin-group-${group.id}`}>
        <h2 id={`admin-group-${group.id}`}>{group.label}</h2>
        {group.pages.map(page => <PageLink key={page.href} page={page} here={here} summary={summary} />)}
      </section>)}
    </nav>
    {/* Narrower screens: where you are, the pages next to it, and the full list on demand. */}
    <nav className="ct-admin-top" aria-label="Admin">
      <div className="ct-admin-top-bar">
        <button type="button" className="ct-admin-switch" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(value => !value)}>
          <span className="ct-admin-switch-eyebrow">Admin</span>
          <span className="ct-admin-switch-where">{found?.group ? found.group.label : "Overview"}</span>
          <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16"><path d="m7 10 5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
        {siblings.length > 1 && <ScrollRow className="ct-admin-siblings" itemsLabel="admin pages">
          {siblings.map(page => <PageLink key={page.href} page={page} here={here} summary={summary} />)}
        </ScrollRow>}
      </div>
      <div id={panelId} className="ct-admin-panel" hidden={!open}>
        <PageLink page={ADMIN_HOME} here={here} summary={summary} />
        {groups.map(group => <section key={group.id}>
          <h2>{group.label}</h2>
          {group.pages.map(page => <PageLink key={page.href} page={page} here={here} summary={summary} />)}
        </section>)}
      </div>
    </nav>
  </>;
}
