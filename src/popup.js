// All DOM is built with textContent / createElement: page titles and URLs are untrusted.

function fmt(ms) {
  const m = Math.round(ms / 60000);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

function item(titleText, tooltip, buttonText, onClick) {
  const li = document.createElement("li");
  const span = document.createElement("span");
  span.className = "title";
  span.textContent = titleText;
  span.title = tooltip;
  li.append(span);
  if (buttonText) {
    const b = document.createElement("button");
    b.textContent = buttonText;
    b.addEventListener("click", onClick);
    li.append(b);
  }
  return li;
}

async function render() {
  const status = await browser.runtime.sendMessage({ type: "getStatus" });
  const { settings, tabCount, upcoming, history } = status;
  document.getElementById("enabled").checked = settings.enabled;
  document.getElementById("summary").textContent =
    `${tabCount} open tabs · tabs close after ${settings.hours}h without use`;

  const up = document.getElementById("upcoming");
  up.replaceChildren(
    ...upcoming.map((u) =>
      item(`${fmt(u.remainingMs)} · ${u.title}`, u.title, "Keep", async () => {
        await browser.runtime.sendMessage({ type: "keep", tabId: u.tabId });
        render();
      }),
    ),
  );
  document.getElementById("upcoming-empty").hidden = upcoming.length > 0 && settings.enabled;
  if (!settings.enabled) up.replaceChildren();

  const hist = document.getElementById("history");
  hist.replaceChildren(
    ...history.map((h, i) =>
      item(h.title, `${h.url}\nClosed ${new Date(h.closedAt).toLocaleString()}`, "Reopen", async () => {
        await browser.runtime.sendMessage({ type: "reopen", index: i });
        render();
      }),
    ),
  );
  document.getElementById("history-empty").hidden = history.length > 0;
}

document.getElementById("enabled").addEventListener("change", async (e) => {
  const { settings = {} } = await browser.storage.local.get("settings");
  await browser.storage.local.set({ settings: { ...settings, enabled: e.target.checked } });
  render();
});
document.getElementById("clear").addEventListener("click", async () => {
  await browser.runtime.sendMessage({ type: "clearHistory" });
  render();
});
document.getElementById("options").addEventListener("click", () => {
  browser.runtime.openOptionsPage();
  window.close();
});

render();
