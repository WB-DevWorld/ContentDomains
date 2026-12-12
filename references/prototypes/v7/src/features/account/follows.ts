import {
  communityAccounts,
  getAccount,
  getActorId,
  getActorPlan,
  requireActor,
} from "./actor.ts";

const prefix = "mane-atlas:social:v1:";
export const followChangeEvent = "matlao:follows";
function followKey(from: string, to: string) {
  return (
    prefix +
    (from === "personal" ? "" : "account/" + from + "/") +
    "follow/" +
    to
  );
}
const graceKey = (id: string) => prefix + "incoming-grace/" + id;
export function incomingGraceUntil(id = getActorId(), now = Date.now()) {
  try {
    const until = Number(window.localStorage.getItem(graceKey(id)));
    return Number.isFinite(until) && until > now ? until : 0;
  } catch {
    return 0;
  }
}
function blockKey(from: string, to: string) {
  return prefix + "block/" + from + "/" + to;
}
function has(key: string) {
  try {
    return window.localStorage.getItem(key) !== null;
  } catch {
    return false;
  }
}
export function isBlocked(a: string, b: string) {
  return has(blockKey(a, b)) || has(blockKey(b, a));
}
export function getFollows(id = getActorId()) {
  return communityAccounts
    .filter(
      (a) => a.id !== id && has(followKey(id, a.id)) && !isBlocked(id, a.id),
    )
    .map((a) => a.id);
}
export function getFollowers(id = getActorId()) {
  return communityAccounts
    .filter(
      (a) => a.id !== id && has(followKey(a.id, id)) && !isBlocked(id, a.id),
    )
    .map((a) => a.id);
}
export function ownBlocks(id = getActorId()) {
  return communityAccounts
    .filter((a) => has(blockKey(id, a.id)))
    .map((a) => a.id);
}
export function setBlocked(other: string, blocked: boolean) {
  if (!requireActor()) return;
  const me = getActorId();
  if (me === other || getAccount(other).id === "guest") return;
  if (blocked) {
    // Losing an outgoing edge because its recipient blocked you is involuntary.
    const fallsBelowThreshold =
      has(followKey(other, me)) &&
      getActorPlan(other) === "Free" &&
      getFollows(other).length === 20;
    if (fallsBelowThreshold)
      window.localStorage.setItem(
        graceKey(other),
        String(Date.now() + 72 * 60 * 60 * 1000),
      );
    if (has(followKey(me, other))) window.localStorage.removeItem(graceKey(me));
    window.localStorage.setItem(blockKey(me, other), "1");
    window.localStorage.removeItem(followKey(me, other));
    window.localStorage.removeItem(followKey(other, me));
  } else window.localStorage.removeItem(blockKey(me, other));
  window.dispatchEvent(new Event(followChangeEvent));
}
export function toggleFollow(to: string): string {
  if (!requireActor()) return "";
  const from = getActorId();
  if (from === to) return "This is your account.";
  if (getAccount(to).id === "guest") return "This account is unavailable.";
  const key = followKey(from, to);
  try {
    if (has(key)) {
      window.localStorage.removeItem(key);
      window.localStorage.removeItem(graceKey(from));
    } else {
      if (isBlocked(from, to)) return "This follow is unavailable.";
      if (
        getActorPlan(to) === "Free" &&
        getFollows(to).length < 20 &&
        !incomingGraceUntil(to)
      )
        return "This Free account can receive new follows after it follows 20 eligible accounts.";
      window.localStorage.setItem(key, String(Date.now()));
      if (incomingGraceUntil(from) && getFollows(from).length >= 20)
        window.localStorage.removeItem(graceKey(from));
    }
    window.dispatchEvent(new Event(followChangeEvent));
    return "";
  } catch {
    return "Your browser could not save this follow.";
  }
}
