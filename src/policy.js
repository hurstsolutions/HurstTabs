// Pure decision logic for HurstTabs. No browser APIs here so it can be unit tested.

export const HOUR_MS = 60 * 60 * 1000;
export const MIN_HOURS = 0.25;
export const MAX_HOURS = 24 * 30;

export const DEFAULTS = Object.freeze({
  enabled: true,
  hours: 12,
  skipPinned: true,
  skipAudible: true,
  skipGrouped: false,
  pauseWhileAsleep: true,
  allowlist: [],
  historyLimit: 25,
});

/** Coerce stored settings into a safe, fully-populated settings object. */
export function sanitizeSettings(raw) {
  const s = { ...DEFAULTS };
  if (!raw || typeof raw !== "object") return s;
  for (const key of ["enabled", "skipPinned", "skipAudible", "skipGrouped", "pauseWhileAsleep"]) {
    if (typeof raw[key] === "boolean") s[key] = raw[key];
  }
  const hours = Number(raw.hours);
  if (Number.isFinite(hours)) s.hours = Math.min(MAX_HOURS, Math.max(MIN_HOURS, hours));
  if (Array.isArray(raw.allowlist)) {
    s.allowlist = raw.allowlist.map(normalizeHostPattern).filter(Boolean).slice(0, 500);
  }
  return s;
}

/**
 * Normalise a user-entered allowlist entry into a bare hostname pattern.
 * Accepts "example.com", "*.example.com", "https://example.com/path".
 * Returns "" for anything that is not a plausible hostname.
 */
export function normalizeHostPattern(input) {
  if (typeof input !== "string") return "";
  let v = input.trim().toLowerCase();
  if (!v) return "";
  v = v.replace(/^[a-z][a-z0-9+.-]*:\/\//, "");
  v = v.split(/[/?#]/)[0];
  v = v.replace(/:\d+$/, "");
  v = v.replace(/^\*\./, "");
  v = v.replace(/\.$/, "");
  if (v.length > 253) return "";
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*$/.test(v)) return "";
  return v;
}

/** True when the URL's host equals an allowlisted host or is a subdomain of one. */
export function isAllowlisted(url, allowlist) {
  if (!url || !allowlist || allowlist.length === 0) return false;
  let host;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return false;
  }
  if (!host) return false;
  return allowlist.some((p) => host === p || host.endsWith("." + p));
}

/**
 * Decide which tabs to close.
 * @param {Array} tabs        tabs.Tab objects (all windows)
 * @param {Object} lastActive map tabId -> ms timestamp of last activity
 * @param {number} now        current time in ms
 * @param {Object} settings   sanitized settings
 * @returns {Array} tabs to close
 */
export function selectTabsToClose(tabs, lastActive, now, settings) {
  if (!settings.enabled) return [];
  const limit = settings.hours * HOUR_MS;
  // The active tab of every window is never selected, so a window is never emptied.
  return tabs
    .filter((t) => {
      if (t.active) return false;
      if (t.incognito) return false;
      if (settings.skipPinned && t.pinned) return false;
      if (settings.skipAudible && t.audible) return false;
      if (settings.skipGrouped && typeof t.groupId === "number" && t.groupId !== -1) return false;
      if (isAllowlisted(t.url, settings.allowlist)) return false;
      const seen = lastActive[t.id];
      if (typeof seen !== "number") return false; // unknown tab: never close blind
      return now - seen >= limit;
    })
    .sort((a, b) => lastActive[a.id] - lastActive[b.id]);
}

/** Only these schemes may be reopened from the history list. */
export function isReopenableUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}
