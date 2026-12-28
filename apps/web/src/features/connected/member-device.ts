import { clearDelivery } from "./delivery-draft.ts";
import { isMarkOf, markOf } from "./member-mark.ts";
import { clearProgress } from "./promote-plan.ts";
import { clearShopLocal, putBackShopLocal, takeShopLocal } from "./shop-local.ts";
import { clearDrafts } from "./shop-momo.ts";

// Whose things are on this device (EA-184, EA-187). One rule:
// - signing out by hand clears them;
// - a sign-in that just ends puts the member's lists away, so a guest does not see them, and leaves what
//   was typed (only its owner's pages show that). The same member gets everything back;
// - another member signing in clears what the one before left.
// What a guest chose in between is the guest's own and stays for whoever signs in.
// The shared things (localStorage) carry one mark for the browser. What a tab keeps for itself carries
// that tab's own mark, since each tab hears of a change at another moment.

const DEVICE = "matlao:member-device";
const TAB = "matlao:member-tab";
const OUT = "out";
/** `away`: the lists of a member whose sign-in ended. */
type Device = { who: string; away?: unknown };

function device(): Device | null {
  try {
    const kept = JSON.parse(localStorage.getItem(DEVICE) ?? "null") as Partial<Device> | null;
    return kept && typeof kept.who === "string" ? kept as Device : null;
  } catch { return null; }
}
function setDevice(next: Device) {
  // An old mark must not stay when the new one does not fit: it would call this member a stranger again and again.
  try { localStorage.setItem(DEVICE, JSON.stringify(next)); } catch { try { localStorage.removeItem(DEVICE); } catch { /* no storage: nothing was kept either */ } }
}
const tabMark = () => { try { return sessionStorage.getItem(TAB); } catch { return null; } };
function setTabMark(mark: string | null) {
  try { if (mark) sessionStorage.setItem(TAB, mark); else sessionStorage.removeItem(TAB); } catch { try { sessionStorage.removeItem(TAB); } catch { /* no storage */ } }
}
function clearTab() { clearDrafts(); clearDelivery(); }

/** The server confirmed who is signed in. `person` is the member, whichever of their accounts they act for. */
export function memberHere(person: string) {
  const before = device();
  if (!before || before.who === OUT) setDevice({ who: markOf(person) });
  else if (!isMarkOf(before.who, person)) {
    // Not put away: the first sign-in never ended in sight of a page, so all of it is the other member's.
    if (!before.away) clearShopLocal();
    clearProgress();
    setDevice({ who: markOf(person) });
  } else if (before.away) {
    setDevice({ who: before.who });
    putBackShopLocal(before.away);
  }
  const tab = tabMark();
  if (tab && isMarkOf(tab, person)) return;
  if (tab) clearTab();
  setTabMark(markOf(person));
}

/** Nobody is signed in any more, though nobody pressed Sign out here. */
export function memberGone() {
  const before = device();
  // Signed out by hand in another tab: this tab's own things go too.
  if (before?.who === OUT) { if (tabMark()) { clearTab(); setTabMark(null); } return; }
  if (before && !before.away) setDevice({ who: before.who, away: takeShopLocal() });
}

/** The lists on this device are a member's, while the page does not know yet who is looking. */
export function listsAreAMembers(): boolean { const now = device(); return Boolean(now && now.who !== OUT && !now.away); }

/** Signing out on purpose leaves nothing of one person for the next. */
export function forgetMember() {
  clearTab(); clearShopLocal(); clearProgress();
  setDevice({ who: OUT }); setTabMark(null);
}
