import { DEFAULTS, HOUR_MS, sanitizeSettings, selectTabsToClose, isReopenableUrl } from "./policy.js";

const ALARM = "hursttabs-tick";
const TICK_MINUTES = 5;
const SLEEP_GAP_MS = TICK_MINUTES * 3 * 60 * 1000;

// Serialize every read-modify-write of state so concurrent events can't clobber each other.
let queue = Promise.resolve();
function locked(fn) {
  const run = queue.then(fn, fn);
  queue = run.catch((e) => console.error("HurstTabs:", e));
  return run;
}

async function getSettings() {
  const { settings } = await browser.storage.local.get("settings");
  return sanitizeSettings(settings);
}

/**
 * Activity state lives in storage.session: it survives the event page being
 * suspended but is cleared when the browser quits, so time the browser was
 * closed never counts toward the idle limit.
 */
async function loadState() {
  const { state } = await browser.storage.session.get("state");
  if (state && state.lastActive) return state;
  const now = Date.now();
  const fresh = { lastActive: {}, lastTick: now };
  const tabs = await browser.tabs.query({});
  // Grace period: on browser start or extension install every tab starts at "now".
  for (const t of tabs) fresh.lastActive[t.id] = now;
  await saveState(fresh);
  return fresh;
}

function saveState(state) {
  return browser.storage.session.set({ state });
}

function touch(...tabIds) {
  return locked(async () => {
    const state = await loadState();
    const now = Date.now();
    for (const id of tabIds) if (typeof id === "number" && id >= 0) state.lastActive[id] = now;
    await saveState(state);
  });
}

async function recordHistory(closed, settings) {
  if (closed.length === 0) return;
  const { history = [] } = await browser.storage.local.get("history");
  const now = Date.now();
  const entries = closed
    .filter((t) => isReopenableUrl(t.url))
    .map((t) => ({ url: t.url, title: String(t.title || t.url).slice(0, 300), closedAt: now }));
  await browser.storage.local.set({ history: [...entries, ...history].slice(0, settings.historyLimit) });
}

function tick() {
  return locked(async () => {
    const settings = await getSettings();
    const state = await loadState();
    const now = Date.now();
    const tabs = await browser.tabs.query({});

    // If the machine slept (alarms did not fire), don't count the gap as idle time.
    const gap = now - state.lastTick;
    if (settings.pauseWhileAsleep && gap > SLEEP_GAP_MS) {
      for (const id of Object.keys(state.lastActive)) state.lastActive[id] += gap;
    }
    state.lastTick = now;

    const live = {};
    for (const t of tabs) {
      let seen = state.lastActive[t.id];
      if (typeof seen !== "number" || t.active) seen = now;
      live[t.id] = Math.min(seen, now);
    }
    state.lastActive = live; // drops ids of tabs that no longer exist

    const toClose = selectTabsToClose(tabs, state.lastActive, now, settings);
    if (toClose.length > 0) {
      const ids = toClose.map((t) => t.id);
      await browser.tabs.remove(ids);
      for (const id of ids) delete state.lastActive[id];
      await recordHistory(toClose, settings);
    }
    await saveState(state);
    await updateBadge(settings);
  });
}

async function updateBadge(settings) {
  await browser.action.setBadgeText({ text: settings.enabled ? "" : "off" });
  await browser.action.setBadgeBackgroundColor({ color: "#6b7280" });
}

async function ensureAlarm() {
  const existing = await browser.alarms.get(ALARM);
  if (!existing) browser.alarms.create(ALARM, { periodInMinutes: TICK_MINUTES, delayInMinutes: 1 });
}

async function getStatus() {
  const settings = await getSettings();
  const state = await locked(loadState);
  const tabs = await browser.tabs.query({});
  const now = Date.now();
  const limit = settings.hours * HOUR_MS;
  const upcoming = selectTabsToClose(tabs, state.lastActive, now + limit, settings)
    .slice(0, 8)
    .map((t) => ({
      tabId: t.id,
      title: String(t.title || t.url || "").slice(0, 200),
      remainingMs: Math.max(0, state.lastActive[t.id] + limit - now),
    }));
  const { history = [] } = await browser.storage.local.get("history");
  return { settings, tabCount: tabs.length, upcoming, history };
}

async function reopen(index) {
  const { history = [] } = await browser.storage.local.get("history");
  const entry = history[index];
  if (!entry || !isReopenableUrl(entry.url)) return false;
  await browser.tabs.create({ url: entry.url, active: true });
  history.splice(index, 1);
  await browser.storage.local.set({ history });
  return true;
}

// Only accept messages from this extension's own pages.
browser.runtime.onMessage.addListener((msg, sender) => {
  if (sender.id !== browser.runtime.id || !sender.url || !sender.url.startsWith(browser.runtime.getURL(""))) return;
  if (!msg || typeof msg.type !== "string") return;
  switch (msg.type) {
    case "getStatus":
      return getStatus();
    case "keep":
      return Number.isInteger(msg.tabId) ? touch(msg.tabId).then(() => true) : Promise.resolve(false);
    case "reopen":
      return Number.isInteger(msg.index) ? reopen(msg.index) : Promise.resolve(false);
    case "clearHistory":
      return browser.storage.local.set({ history: [] }).then(() => true);
    default:
      return;
  }
});

browser.tabs.onActivated.addListener(({ tabId, previousTabId }) => touch(tabId, previousTabId));
browser.tabs.onCreated.addListener((tab) => touch(tab.id));
browser.tabs.onUpdated.addListener((tabId) => touch(tabId), { properties: ["url", "audible"] });
browser.tabs.onRemoved.addListener((tabId) =>
  locked(async () => {
    const state = await loadState();
    delete state.lastActive[tabId];
    await saveState(state);
  }),
);
browser.alarms.onAlarm.addListener((alarm) => (alarm.name === ALARM ? tick() : undefined));
browser.storage.onChanged.addListener(async (changes, area) => {
  if (area === "local" && changes.settings) updateBadge(await getSettings());
});
browser.runtime.onInstalled.addListener(async ({ reason }) => {
  if (reason === "install") await browser.storage.local.set({ settings: { ...DEFAULTS } });
});

ensureAlarm();
getSettings().then(updateBadge);
