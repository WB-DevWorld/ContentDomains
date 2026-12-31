import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = (path: string) => readFileSync(new URL("../" + path, import.meta.url), "utf8");

function worker() {
  const handlers: Record<string, (event: unknown) => void> = {};
  const shown: { title: string; options: { body: string; data: { url: string } } }[] = [];
  const opened: string[] = [];
  const badges: number[] = [];
  const self = {
    location: { origin: "https://matlao.com" },
    navigator: { setAppBadge: async (n: number) => { badges.push(n); } },
    registration: { showNotification: async (title: string, options: { body: string; data: { url: string } }) => { shown.push({ title, options }); } },
    clients: { matchAll: async () => [], openWindow: async (url: string) => { opened.push(url); } },
    addEventListener: (name: string, handler: (event: unknown) => void) => { handlers[name] = handler; },
    skipWaiting: () => {},
  };
  vm.runInNewContext(read("public/app-sw.js"), { self, caches: {}, fetch, URL, Response, Request });
  return { handlers, shown, opened, badges };
}

async function push(data: unknown) {
  const scope = worker();
  let work: Promise<unknown> = Promise.resolve();
  scope.handlers.push({ data: { json: () => data }, waitUntil: (p: Promise<unknown>) => { work = p; } });
  await work;
  return scope;
}

test("a push shows Matlao's title, text and unread badge", async () => {
  const { shown, badges } = await push({ title: "Ama replied", body: "Lovely photo", url: "/posts/1/", unread: 3 });
  assert.equal(shown[0].title, "Ama replied");
  assert.equal(shown[0].options.body, "Lovely photo");
  assert.equal(shown[0].options.data.url, "/posts/1/");
  assert.deepEqual(badges, [3]);
});

test("a push link that leaves Matlao is replaced with Activity", async () => {
  for (const url of ["https://evil.example/", "//evil.example/", "javascript:alert(1)"]) {
    const { shown } = await push({ title: "x", url });
    assert.equal(shown[0].options.data.url, "/activity/");
  }
});

test("tapping a notification opens the Matlao page it names", async () => {
  const scope = worker();
  let work: Promise<unknown> = Promise.resolve();
  scope.handlers.notificationclick({ notification: { close() {}, data: { url: "/posts/1/" } }, waitUntil: (p: Promise<unknown>) => { work = p; } });
  await work;
  assert.deepEqual(scope.opened, ["https://matlao.com/posts/1/"]);
});

test("permission is asked only from a button, and iPhones are told to install first", () => {
  const settings = read("src/features/connected/PushSettings.tsx");
  const device = read("src/features/connected/push-device.ts");
  assert.match(device, /requestPermission/);
  assert.match(device, /"install-first"/);
  // Only a press may lead to the browser's question.
  for (const source of [settings, read("src/features/connected/PushOffer.tsx")]) {
    assert.doesNotMatch(source, /requestPermission/);
    assert.match(source, /onClick=\{\(\) => void turnOn\(\)\}/);
  }
  assert.match(settings, /install-first/);
});

test("members choose follows, likes, comments and enquiries, and safety notices always show (M-062)", () => {
  const settings = read("src/features/connected/PushSettings.tsx");
  for (const group of ["comments", "likes", "follows", "enquiries", "shares", "updates"]) assert.match(settings, new RegExp(`\\["${group}", "`));
  assert.match(settings, /Safety, moderation and billing notices always show/);
  assert.match(settings, /id="notification-settings"/);
});

test("admins set device notification rules and members see them in plain words (M-086)", async () => {
  const { hourLabel } = await import("../src/features/connected/hour-label.ts");
  assert.deepEqual([0, 7, 12, 19, 22].map(hourLabel), ["12 AM", "7 AM", "12 PM", "7 PM", "10 PM"]);
  assert.match(read("src/features/connected/NotificationAdmin.tsx"), /"\/api\/admin\/notifications", \{ method: "PUT"/);
  assert.match(read("src/features/connected/admin-sections.ts"), /\/admin\/notifications\//);
  assert.match(read("src/features/connected/PushSettings.tsx"), /at most \$\{rules\.dailyLimit\} a day/);
});

