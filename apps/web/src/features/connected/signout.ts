import { api } from "./api";
import { clearComments } from "./comment-draft";
import { clearProgress } from "./promote-plan";
import { clearShopLocal } from "./shop-local";
import { clearDrafts } from "./shop-momo";

export type SignOutScope = "this_app" | "all_connected_apps";
type SignOutResult = { signedOut?: boolean; sharedSignOut?: string; redirectTo?: string };

// AccessLobby's sign-out page is the only place outside Matlao a sign-out may send the browser.
export function accessLobbySignOut(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.toString() : null;
  } catch { return null; }
}

/**
 * Ends this Matlao sign-in. With all_connected_apps it also asks AccessLobby to end its own
 * sign-in, which signs the person out of every connected app. Returns a message to show when
 * Matlao signed out but AccessLobby could not be asked; otherwise the browser navigates away.
 */
export async function signOut(scope: SignOutScope, csrfToken: string): Promise<string> {
  const result = await api<SignOutResult>("/api/auth/logout", { method: "POST", csrfToken, body: { scope } });
  // Here, not in the pages: every place that signs out leaves nothing for the next person.
  clearDrafts(); clearShopLocal(); clearProgress(); clearComments();
  const next = scope === "all_connected_apps" ? accessLobbySignOut(result?.redirectTo) : null;
  if (next) { location.assign(next); return ""; }
  if (scope === "all_connected_apps") {
    return "You're signed out of Matlao. AccessLobby could not be reached to sign you out of your other apps, so sign out there too, especially on a shared computer.";
  }
  location.replace("/");
  return "";
}
