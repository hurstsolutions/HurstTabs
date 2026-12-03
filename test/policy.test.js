import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULTS, HOUR_MS, sanitizeSettings, normalizeHostPattern, isAllowlisted, selectTabsToClose, isReopenableUrl } from "../src/policy.js";

const NOW = 1_800_000_000_000;
const tab = (id, extra = {}) => ({ id, windowId: 1, active: false, pinned: false, audible: false, incognito: false, url: `https://site${id}.com/`, ...extra });
const S = sanitizeSettings({});

test("defaults to 12 hours", () => assert.equal(S.hours, 12));

test("closes only tabs idle >= limit, oldest first", () => {
  const tabs = [tab(1), tab(2), tab(3), tab(4, { active: true })];
  const last = { 1: NOW - 12 * HOUR_MS, 2: NOW - 11.9 * HOUR_MS, 3: NOW - 20 * HOUR_MS, 4: NOW - 50 * HOUR_MS };
  assert.deepEqual(selectTabsToClose(tabs, last, NOW, S).map((t) => t.id), [3, 1]);
});

test("never closes active, pinned, audible, private, or unknown tabs", () => {
  const old = NOW - 100 * HOUR_MS;
  const tabs = [tab(1, { active: true }), tab(2, { pinned: true }), tab(3, { audible: true }), tab(4, { incognito: true }), tab(5)];
  const last = { 1: old, 2: old, 3: old, 4: old }; // 5 unknown
  assert.deepEqual(selectTabsToClose(tabs, last, NOW, S), []);
});

test("pinned/audible exemptions can be turned off; grouped exemption on", () => {
  const old = NOW - 100 * HOUR_MS;
  const s = sanitizeSettings({ skipPinned: false, skipAudible: false, skipGrouped: true });
  const tabs = [tab(1, { pinned: true }), tab(2, { audible: true }), tab(3, { groupId: 7 }), tab(4, { groupId: -1 })];
  const last = { 1: old, 2: old, 3: old, 4: old };
  assert.deepEqual(selectTabsToClose(tabs, last, NOW, s).map((t) => t.id), [1, 2, 4]);
});

test("disabled closes nothing", () => {
  assert.deepEqual(selectTabsToClose([tab(1)], { 1: 0 }, NOW, sanitizeSettings({ enabled: false })), []);
});

test("allowlist matches host and subdomains only", () => {
  const list = ["example.com"];
  assert.ok(isAllowlisted("https://example.com/x", list));
  assert.ok(isAllowlisted("https://mail.example.com/", list));
  assert.ok(!isAllowlisted("https://badexample.com/", list));
  assert.ok(!isAllowlisted("https://example.com.evil.net/", list));
  assert.ok(!isAllowlisted("about:blank", list));
  assert.ok(!isAllowlisted(undefined, list));
});

test("normalizeHostPattern", () => {
  assert.equal(normalizeHostPattern(" HTTPS://Mail.Google.com:443/inbox?x "), "mail.google.com");
  assert.equal(normalizeHostPattern("*.github.com"), "github.com");
  assert.equal(normalizeHostPattern("<script>"), "");
  assert.equal(normalizeHostPattern(""), "");
  assert.equal(normalizeHostPattern(42), "");
});

test("sanitizeSettings clamps and rejects junk", () => {
  assert.equal(sanitizeSettings({ hours: -5 }).hours, 0.25);
  assert.equal(sanitizeSettings({ hours: 1e9 }).hours, 720);
  assert.equal(sanitizeSettings({ hours: "abc" }).hours, 12);
  assert.equal(sanitizeSettings({ enabled: "yes" }).enabled, true);
  assert.deepEqual(sanitizeSettings({ allowlist: ["ok.com", "bad host", null] }).allowlist, ["ok.com"]);
  assert.deepEqual(sanitizeSettings(null), { ...DEFAULTS });
});

test("only http(s) URLs are reopenable", () => {
  assert.ok(isReopenableUrl("https://a.com"));
  assert.ok(isReopenableUrl("http://a.com"));
  for (const u of ["javascript:alert(1)", "data:text/html,x", "file:///etc/passwd", "about:config", "moz-extension://x/y", "not a url"]) {
    assert.ok(!isReopenableUrl(u), u);
  }
});
