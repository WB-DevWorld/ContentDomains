import { effectivePlan } from "../membership/model.ts";
import { editorialAccounts } from "../community/seed.ts";
import { plans, type Plan } from "../matlao/policy.ts";

export type Account = {
  id: string;
  name: string;
  kind: "Personal" | "Organization" | "Guest";
  plan: Plan;
  focus: string;
};
const guest: Account = {
  id: "guest",
  name: "Guest",
  kind: "Guest",
  plan: "Free",
  focus: "",
};
export const activeAccounts: Account[] = [
  {
    id: "personal",
    name: "Sena Addo",
    kind: "Personal",
    plan: "Free",
    focus: "Natural",
  },
  {
    id: "salon",
    name: "Osu Curl Club",
    kind: "Organization",
    plan: "Pro",
    focus: "Natural",
  },
  ...[
    ["ama-mensah", "Ama Mensah", "Braids"],
    ["esi-owusu", "Esi Owusu", "Braids"],
    ["naa-adjei", "Naa Adjei", "Locs"],
    ["kojo-asare", "Kojo Asare", "Cuts"],
    ["abena-quaye", "Abena Quaye", "Silk press"],
  ].map(
    ([id, name, focus]): Account => ({
      id,
      name,
      focus,
      kind: "Personal",
      plan: "Basic",
    }),
  ),
];
// Additional editorial accounts make the incoming follow threshold testable without fake engagement.
export const communityAccounts: Account[] = [
  ...activeAccounts,
  {
    id: "adwoa-k",
    name: "Adwoa K.",
    kind: "Personal",
    plan: "Free",
    focus: "Braids",
  },
  {
    id: "kofi-d",
    name: "Kofi D.",
    kind: "Personal",
    plan: "Free",
    focus: "Cuts",
  },
  ...editorialAccounts,
];

const sessionKey = "matlao:preview-session:v1";
export const actorChangeEvent = "matlao:actor-change";
export function getActorId(): string {
  if (typeof window === "undefined") return "guest";
  try {
    const id = window.sessionStorage.getItem(sessionKey);
    return activeAccounts.some((a) => a.id === id) ? id! : "guest";
  } catch {
    return "guest";
  }
}
export function getAccount(id: string) {
  return communityAccounts.find((a) => a.id === id) ?? guest;
}
export function getActorPlan(id = getActorId()): Plan {
  const base = getAccount(id).plan;
  if (id === "guest" || typeof window === "undefined") return base;
  try {
    const value = window.localStorage.getItem("matlao:preview-plan:" + id);
    const selected = plans.includes(value as Plan) ? (value as Plan) : base;
    const rawTerm = window.localStorage.getItem("matlao:membership-term:" + id);
    if (rawTerm) {
      try {
        const term = JSON.parse(rawTerm);
        if (
          term?.membership &&
          plans.includes(term.membership.plan) &&
          Number.isFinite(term.membership.anchor)
        )
          return effectivePlan(term.membership, Date.now());
        if (
          term?.plan === selected &&
          Number.isFinite(term.end) &&
          Date.now() >= term.end
        )
          return "Free";
      } catch {
        /* Ignore an incomplete preview term. */
      }
    }
    return selected;
  } catch {
    return base;
  }
}
export function actorStorageKey(key: string, id = getActorId()) {
  return id === "personal" ? key : key + ":actor:" + id;
}
export function setActorPlan(plan: Plan) {
  if (!requireActor() || !plans.includes(plan)) return;
  window.localStorage.setItem("matlao:preview-plan:" + getActorId(), plan);
  window.dispatchEvent(new Event(actorChangeEvent));
}
export function accountUrl(returnTo?: string) {
  const path =
    returnTo ??
    (typeof window === "undefined"
      ? "/"
      : location.pathname + location.search + location.hash);
  return "/account/?next=" + encodeURIComponent(path);
}
export function requireActor(returnTo?: string) {
  if (getActorId() !== "guest") return true;
  if (typeof window !== "undefined") location.assign(accountUrl(returnTo));
  return false;
}
export function setSession(id: string) {
  if (!activeAccounts.some((a) => a.id === id) && id !== "guest")
    throw new Error("Unknown preview account.");
  window.sessionStorage.setItem(sessionKey, id);
  window.dispatchEvent(new Event(actorChangeEvent));
}
export function destination(raw: string | null) {
  if (
    !raw ||
    !raw.startsWith("/") ||
    raw.startsWith("//") ||
    /[\\\r\n]/.test(raw)
  )
    return "/";
  const url = new URL(raw, "https://matlao.invalid");
  return url.origin === "https://matlao.invalid" &&
    !url.pathname.startsWith("/account")
    ? url.pathname + url.search + url.hash
    : "/";
}
