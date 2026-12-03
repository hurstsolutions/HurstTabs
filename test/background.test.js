// Drives src/background.js against an in-memory mock of the WebExtension API.
import test from "node:test";
import assert from "node:assert/strict";

const HOUR = 3600_000;
let now = 1_800_000_000_000;
Date.now = () => now;

const listeners = {};
const ev = (name) => ({ addListener: (fn) => (listeners[name] = fn) });
const store = { local: {}, session: {} };
const area = (a) => ({
  get: async (k) => (k in store[a] ? { [k]: structuredClone(store[a][k]) } : {}),
  set: async (o) => Object.assign(store[a], structuredClone(o)),
});
let tabs = [];
const removed = [];
const created = [];
globalThis.browser = {
  runtime: { id: "me", getURL: (p) => "moz-extension://me/" + p, onMessage: ev("message"), onInstalled: ev("installed") },
  storage: { local: area("local"), session: area("session"), onChanged: ev("changed") },
  tabs: {
    query: async () => structuredClone(tabs),
    remove: async (ids) => { removed.push(...ids); tabs = tabs.filter((t) => !ids.includes(t.id)); },
    create: async (o) => created.push(o),
    onActivated: ev("activated"), onCreated: ev("created"), onUpdated: ev("updated"), onRemoved: ev("removed"),
  },
  alarms: { get: async () => null, create: () => {}, onAlarm: ev("alarm") },
  action: { setBadgeText: async () => {}, setBadgeBackgroundColor: async () => {} },
};

const mk = (id, extra = {}) => ({ id, windowId: 1, active: false, pinned: false, audible: false, incognito: false, title: "T" + id, url: `https://s${id}.com/`, ...extra });
tabs = [mk(1, { active: true }), mk(2), mk(3, { pinned: true }), mk(4, { url: "about:config" })];

await import("../src/background.js");
const tick = () => listeners.alarm({ name: "hursttabs-tick" });
const advance = async (ms, step = 5 * 60_000) => { for (let t = 0; t < ms; t += step) { now += step; await tick(); } };
const msg = (m) => listeners.message(m, { id: "me", url: "moz-extension://me/src/popup.html" });

test("tabs get a grace period at startup, idle tabs close at 12h", async () => {
  await advance(11.5 * HOUR);
  assert.deepEqual(removed, []);
  listeners.activated({ tabId: 1, previousTabId: 1 }); // keep-alive irrelevant
  await advance(0.6 * HOUR);
  assert.deepEqual(removed.sort(), [2, 4]); // pinned 3 and active 1 survive
});

test("history keeps only reopenable URLs and reopen works", async () => {
  const status = await msg({ type: "getStatus" });
  assert.deepEqual(status.history.map((h) => h.url), ["https://s2.com/"]);
  assert.equal(await msg({ type: "reopen", index: 0 }), true);
  assert.deepEqual(created, [{ url: "https://s2.com/", active: true }]);
});

test("visiting a tab resets its timer", async () => {
  tabs.push(mk(5));
  await listeners.created(mk(5));
  await advance(10 * HOUR);
  await listeners.activated({ tabId: 5, previousTabId: 1 });
  await listeners.activated({ tabId: 1, previousTabId: 5 });
  await advance(10 * HOUR);
  assert.ok(!removed.includes(5));
  await advance(2.5 * HOUR);
  assert.ok(removed.includes(5));
});

test("sleep gap is not counted as idle time", async () => {
  tabs.push(mk(6));
  await listeners.created(mk(6));
  await advance(1 * HOUR);
  now += 20 * HOUR; // machine asleep, no alarms
  await tick();
  assert.ok(!removed.includes(6));
});

test("messages from other senders are ignored", async () => {
  assert.equal(listeners.message({ type: "clearHistory" }, { id: "evil", url: "https://evil.com" }), undefined);
  assert.equal(listeners.message({ type: "clearHistory" }, { id: "me", url: "https://evil.com" }), undefined);
});
