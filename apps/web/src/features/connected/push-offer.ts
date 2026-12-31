import type { DevicePush } from "./push-device";

/** One offer for a person on a device, whichever came first: an enquiry or an order. */
export const pushOfferKey = (userId: string) => "matlao-push-offer:" + userId;

/**
 * "On" is only true while the server still sends to this browser for this account: somebody else used the
 * phone before, or "Sign out everywhere else" ended it (M-146).
 */
export const devicePushNow = (device: DevicePush, ownKey: string | null, keys: string[] | null | undefined): DevicePush =>
  device === "on" && ownKey && keys && !keys.includes(ownKey) ? "off" : device;

/** Offered only where a press can lead to a notice about this: never when it is on, blocked or not wanted. */
export function offersPush(device: DevicePush, stored: string | null, answer: { settings: { enquiries: boolean }; rules?: { on: boolean } }, about: "enquiry" | "order"): boolean {
  return stored === null && (device === "off" || device === "install-first") && answer.rules?.on !== false && (about === "order" || answer.settings.enquiries);
}

export const pushOfferText = (about: "enquiry" | "order") => about === "enquiry"
  ? "Want to know when they reply? Matlao can send a notification to this device."
  : "Want to know when your order moves on? Matlao can send a notification to this device.";
