import { getActorId } from "../account/actor.ts";
export const demoRoles = [
  "Campaign reviewer",
  "Finance reviewer",
  "Moderator",
  "Editorial reviewer",
  "Shop operator",
  "Geography editor",
] as const;
export type StaffRole = (typeof demoRoles)[number];
let operator: string | undefined,
  role: StaffRole | null = null;
export function setStaffRole(id: string, selected: StaffRole | null) {
  operator = id;
  role = selected;
}
export function getStaffRole() {
  return operator && operator !== "guest" && operator === getActorId()
    ? role
    : null;
}
