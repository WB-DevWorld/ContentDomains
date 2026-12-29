// Words and shares for Admin > Search to visit (M-176). No React, so the rules are tested alone.
export type PathWeek = {
  from: string; to: string; inProgress: boolean;
  searches: number; usefulSearches: number; looksOpened: number; enquiries: number; lookEnquiries: number; enquiriesDue: number;
  answeredInADay: number; bookingsPaid: number; visits: number; visitsReviewed: number; makersWithNewClient: number; returningClients: number;
};

/** "12%", or "0.4%" where whole numbers would hide a small share. */
export function shareOf(part: number, whole: number): string {
  if (!whole) return "";
  const percent = (part / whole) * 100;
  return `${percent > 0 && percent < 10 ? Number(percent.toFixed(1)) : Math.round(percent)}%`;
}

/** "14 to 20 Dec", or "28 Dec to 3 Jan". */
export function weekLabel({ from, to }: Pick<PathWeek, "from" | "to">): string {
  const parts = (day: string) => new Intl.DateTimeFormat("en-GH", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(day + "T00:00:00Z"));
  return from.slice(0, 7) === to.slice(0, 7) ? `${Number(from.slice(8))} to ${parts(to)}` : `${parts(from)} to ${parts(to)}`;
}

/** The path in order, each step with its share of an earlier one where that comparison is fair. */
export function pathSteps(week: PathWeek): { label: string; count: number; share: string }[] {
  const share = (part: number, whole: number, of: string) => whole ? `${shareOf(part, whole)} of ${of}` : "";
  return [
    { label: "Searches", count: week.searches, share: "" },
    { label: "Useful searches", count: week.usefulSearches, share: share(week.usefulSearches, week.searches, "searches") },
    { label: "Looks opened", count: week.looksOpened, share: "" },
    { label: "Enquiries from a look", count: week.lookEnquiries, share: share(week.lookEnquiries, week.looksOpened, "looks opened") },
    { label: "All enquiries", count: week.enquiries, share: "" },
    { label: "Bookings paid", count: week.bookingsPaid, share: "" },
    { label: "Visits completed", count: week.visits, share: "" },
    { label: "Visits with a review", count: week.visitsReviewed, share: share(week.visitsReviewed, week.visits, "visits") },
  ];
}

export const isQuiet = (week: PathWeek) => pathSteps(week).every(step => step.count === 0);
