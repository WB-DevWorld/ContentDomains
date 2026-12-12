import {
  actorStorageKey,
  getAccount,
  getActorId,
  getActorPlan,
} from "../account/actor.ts";
import { isBlocked } from "../account/follows.ts";
import { atLeast, type Plan } from "../matlao/policy.ts";

export const bioChangeEvent = "matlao:profile-bio";
const key = "matlao:profile-bio:v1";

export function bioLimit(plan: Plan) {
  if (atLeast(plan, "Max")) return 5000;
  return atLeast(plan, "Plus") ? 3000 : 0;
}

export function publicBio(source: string, plan: Plan) {
  return Array.from(source).slice(0, bioLimit(plan)).join("");
}

export function readBio(owner: string) {
  if (typeof window === "undefined" || getAccount(owner).id === "guest")
    return "";
  const viewer = getActorId();
  if (isBlocked(owner, viewer)) return "";
  try {
    const text = window.localStorage.getItem(actorStorageKey(key, owner)) ?? "";
    return owner === viewer ? text : publicBio(text, getActorPlan(owner));
  } catch {
    return "";
  }
}

export function saveBio(owner: string, source: string) {
  if (owner === "guest" || getActorId() !== owner) {
    throw new Error("Switch to this account to edit its bio.");
  }
  const limit = bioLimit(getActorPlan(owner));
  const text = source.trim();
  if (text && !limit)
    throw new Error("A profile bio is available with Plus and above.");
  if (Array.from(text).length > limit)
    throw new Error(
      `Keep your bio within ${limit.toLocaleString("en-US")} characters.`,
    );
  try {
    const storageKey = actorStorageKey(key, owner);
    if (text) window.localStorage.setItem(storageKey, text);
    else window.localStorage.removeItem(storageKey);
  } catch {
    throw new Error(
      "This browser could not save the bio. Keep your text and try again.",
    );
  }
  window.dispatchEvent(new Event(bioChangeEvent));
}

export type BioPart = { text: string; href?: string };

export function bioParts(text: string, plan: Plan): BioPart[] {
  const visible = publicBio(text, plan);
  if (!atLeast(plan, "Max")) return [{ text: visible }];
  const result: BioPart[] = [];
  let end = 0;
  for (const match of visible.matchAll(/\bhttps?:\/\/[^\s<>"']+/gi)) {
    let candidate = match[0].replace(/[.,!?;:]+$/, "");
    if (
      candidate.endsWith(")") &&
      (candidate.match(/\)/g)?.length ?? 0) >
        (candidate.match(/\(/g)?.length ?? 0)
    ) {
      candidate = candidate.slice(0, -1);
    }
    let url: URL;
    try {
      url = new URL(candidate);
    } catch {
      continue;
    }
    if (
      !url.hostname ||
      url.username ||
      url.password ||
      /[\\\u0000-\u001f\u007f]/.test(candidate)
    )
      continue;
    const start = match.index!;
    if (start > end) result.push({ text: visible.slice(end, start) });
    result.push({ text: candidate, href: url.href });
    end = start + candidate.length;
  }
  if (end < visible.length) result.push({ text: visible.slice(end) });
  return result;
}
