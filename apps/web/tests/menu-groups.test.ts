import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { menuGroups, sheetGroups } from "../src/features/connected/menu-groups.ts";

const read = (file: string) => readFileSync(new URL("../src/features/connected/" + file, import.meta.url), "utf8");
const paths = (viewer: Parameters<typeof menuGroups>[0]) => menuGroups(viewer).flatMap(group => group.links.map(link => link.href));
const free = { plan: "Free", managed: false };

test("one list feeds the account menu and the phone's More sheet, and every link has a page (M-154)", () => {
  const shell = read("Shell.tsx");
  assert.match(shell, /groups=\{menuGroups\(viewer\)\}/);
  assert.match(shell, /groups=\{sheetGroups\(viewer, items\.map\(item => item\.href\)\)\}/);
  for (const path of paths(free)) assert.ok(existsSync(new URL("../src/app" + path + "page.tsx", import.meta.url)), path);
  assert.equal(new Set(paths(free)).size, paths(free).length, "no page is listed twice");
  for (const group of menuGroups(free)) assert.ok(group.links.length <= 5, group.title + " is short enough to read at a glance");
});

test("visitors are not sent to pages that only ask them to sign in", () => {
  for (const path of ["/me/", "/saved/", "/library/", "/listings/", "/promote/", "/bookings/", "/insights/", "/plans/", "/wallet/", "/shop/orders/"]) assert.ok(!paths(null).includes(path), path);
  assert.ok(paths(null).includes("/people/"));
});

test("the plan link says what it does on each plan, and curated accounts see no selling or plan links", () => {
  const label = (plan: string) => menuGroups({ plan, managed: false }).flatMap(group => group.links).find(link => link.href === "/plans/")?.label;
  assert.equal(label("Free"), "Upgrade");
  assert.equal(label("Pro"), "Manage membership");
  const curated = paths({ plan: "Free", managed: true });
  for (const path of ["/plans/", "/listings/", "/shop/orders/"]) assert.ok(!curated.includes(path), path);
  assert.ok(curated.includes("/bookings/"), "they can book as a customer");
});

test("the More sheet does not repeat the bottom bar", () => {
  const links = sheetGroups(free, ["/me/", "/saved/", "/shop/"]).flatMap(group => group.links.map(link => link.href));
  assert.ok(!links.includes("/me/") && !links.includes("/saved/") && !links.includes("/shop/"));
  assert.ok(links.includes("/wallet/") && links.includes("/bookings/") && links.includes("/promote/"), "phones reach every page");
});
