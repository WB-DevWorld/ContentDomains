import { ORGANIZATIONS_PATH } from "./organization-hint.ts";

// Making or choosing an organisation happens at AccessLobby, which brings people back to Matlao's front page and
// takes no address from us (M-241). So this tab remembers where they left, and goes on there once.
const KEY = "matlao.organization-trip";
/** Somebody who comes back later than this came for something else. */
export const TRIP_MS = 60 * 60 * 1000;

export function leaveForOrganization(now = Date.now()) { try { sessionStorage.setItem(KEY, String(now)); } catch { /* They come back to the front page. */ } }
export function endOrganizationTrip() { try { sessionStorage.removeItem(KEY); } catch { /* nothing kept */ } }

/** Where the page that just opened should lead instead, or null. Only the front page does: any other one was asked for. Asking ends the trip. */
export function backFromOrganization(pathname: string, now = Date.now()): string | null {
  let left = 0;
  try { left = Number(sessionStorage.getItem(KEY)); } catch { /* nothing kept */ }
  endOrganizationTrip();
  return left && now >= left && now - left < TRIP_MS && pathname === "/" ? ORGANIZATIONS_PATH : null;
}
