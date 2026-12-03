# Security

## Design

- **Minimal permissions:** `tabs`, `alarms`, `storage`. No host permissions, no content scripts, no network access.
- **No data leaves the browser.** No telemetry, no remote code, no external requests (`data_collection_permissions: none`).
- **Strict CSP** on extension pages: `script-src 'self'; object-src 'none'`.
- **Untrusted text is never parsed as HTML.** Tab titles/URLs are rendered with `textContent` only; ESLint's `no-unsanitized` plugin fails the build on `innerHTML`-style sinks.
- **Message validation:** the background script only answers messages from this extension's own pages, and "reopen" takes an index into stored history, never a URL from the caller. Only `http(s)` URLs are stored or reopened.
- **Private windows** are never touched or recorded.
- **Settings are sanitized** (type checks, clamped hours, hostname-only allowlist) every time they're read.

## Automated checks

Run on every push and pull request, and **weekly on a schedule**:

| Check | Tool |
|---|---|
| Dependency vulnerabilities | `npm audit` + Dependabot alerts and updates |
| Code scanning | GitHub CodeQL (`security-extended` queries); the job fails on any finding |
| DOM-injection sinks, eval | ESLint + `eslint-plugin-no-unsanitized` |
| Extension manifest/API misuse | Mozilla `addons-linter` via `web-ext lint` |
| Committed secrets | `.gitignore` excludes `.env`, build artifacts. GitHub secret scanning needs a public repo or Advanced Security |

Locally: `npm run security`.

## Reporting

Please open a private security advisory on this repository.
