import { sanitizeSettings } from "./policy.js";

const BOOLS = ["enabled", "skipPinned", "skipAudible", "skipGrouped", "pauseWhileAsleep"];
const $ = (id) => document.getElementById(id);

async function load() {
  const { settings } = await browser.storage.local.get("settings");
  const s = sanitizeSettings(settings);
  for (const k of BOOLS) $(k).checked = s[k];
  $("hours").value = s.hours;
  $("allowlist").value = s.allowlist.join("\n");
}

$("save").addEventListener("click", async () => {
  const raw = { hours: $("hours").value, allowlist: $("allowlist").value.split(/\s*[\n,]\s*/) };
  for (const k of BOOLS) raw[k] = $(k).checked;
  const s = sanitizeSettings(raw);
  await browser.storage.local.set({ settings: s });
  await load(); // show the normalised values back to the user
  $("saved").textContent = "Saved.";
  setTimeout(() => ($("saved").textContent = ""), 2000);
});

load();
