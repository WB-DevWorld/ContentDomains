export type SignIn = { id: string; device: string | null; current: boolean; signedInAt: string; lastUsedAt: string };

export const deviceLabel = (item: Pick<SignIn, "device">) => item.device ?? "Unknown device";

/** What the member reads after ending sign-ins. */
export function endedNote(ended: number, all: boolean, device = "") {
  if (!all) return `${device} ${ended ? "is signed out of Matlao" : "was already signed out"}. Matlao notifications may still show there; “Sign out everywhere else” turns them off.`;
  const signedOut = ended === 0 ? "No other device was signed in." : ended === 1 ? "The other device is signed out of Matlao." : `${ended} other devices are signed out of Matlao.`;
  return `${signedOut} Notifications are off on your other devices.`;
}
