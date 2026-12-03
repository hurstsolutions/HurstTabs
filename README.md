# HurstTabs

A browser extension for [Zen Browser](https://zen-browser.app) that automatically closes tabs you haven't used in **12 hours** (configurable). It also works in Firefox, since Zen is built on Firefox. HurstTabs is an independent project and is not affiliated with Zen Browser or Mozilla.

## How it works

- Each tab's timer resets whenever you switch to it, navigate in it, or its audio starts or stops.
- Every 5 minutes, HurstTabs closes tabs that have gone longer than the limit without use.
- **Never closed:** the tab you're viewing in each window, pinned tabs and Zen Essentials, tabs playing audio, private-window tabs, and sites on your allowlist. You can also exempt tabs in tab groups.
- **Fair timing:** time the browser is closed never counts. When Zen starts, every tab gets a fresh window. Time the computer is asleep doesn't count either (you can turn this off).
- The toolbar popup lists the tabs that will close next, with a **Keep** button that resets a tab's timer. It also lists recently auto-closed tabs, with a **Reopen** button.

## Install

### From a build (permanent install)

Zen, like Firefox release builds, only installs signed extensions permanently. To get a signed build:

1. `npm ci && npm run build`. This writes a `.zip` to `web-ext-artifacts/`.
2. Upload it to [addons.mozilla.org](https://addons.mozilla.org/developers/) as an **unlisted** (self-distributed) add-on. You can also use `npx web-ext sign --channel=unlisted` with AMO API keys.
3. Open the signed `.xpi` in Zen to install it.

### For testing (temporary)

Open `about:debugging#/runtime/this-firefox` in Zen, choose **Load Temporary Add-on…**, and select `manifest.json`. The extension stays loaded until Zen restarts.

## Settings

Right-click the toolbar icon and choose **Manage Extension**, then open **Preferences**. You can also click **Settings…** in the popup.

## Development

```sh
npm ci
npm test           # unit + background integration tests (mocked browser API)
npm run security   # npm audit + eslint (no-unsanitized) + addons-linter
npm run build      # package to web-ext-artifacts/
```

See [SECURITY.md](SECURITY.md) for the security design and the automated checks.

## License

[MIT](LICENSE)
