# AEGISCLAW companion extension

One MV3 codebase for Chrome and Firefox. It is a **read-only trust HUD** plus an
explicit **send-page-to-chat** action. It has no decision authority and holds no
provider credentials.

## What it does

- Reads a direct, verify-only Guardian ledger status (`ok`, `reason`, `head`, `length`).
- Reads the Brain companion HUD: pending count and redacted entries only.
- Links to Mission Control for any decision; there are no decision controls here.
- On an explicit button click, extracts the active page's URL/title and either the
  selection or up to 8000 characters of body text, strips sensitive material, and
  sends it to `/api/chat` as a user text part. Page text is quoted and marked
  untrusted data.

## Build

The package uses the repository's existing TypeScript only; there are no runtime
npm imports and no new dependencies.

```sh
pnpm --filter @aegis-companion/extension typecheck
pnpm --filter @aegis-companion/extension build
node --test apps/extension/test
node apps/extension/scripts/check-manifest.mjs
```

Compiled JavaScript is written to `apps/extension/dist/`. The HTML pages live in
`apps/extension/src/` and load `../dist/*.js` as modules.

## Configure

Open the toolbar icon, choose **Settings**, and set:

- Brain base URL (default `http://127.0.0.1:3100`)
- Guardian verify base URL (default `http://127.0.0.1:8787`)
- Brain companion token — user-issued in Brain Settings, scopes limited to HUD
  reads and chat writes
- Guardian verify token — operator-issued, read-only verification scope

Values are stored in `browser.storage.local` on the local machine. The extension
never asks for provider credentials, master keys, or decision credentials. Tokens
are seven-day bearer credentials: narrow and revocable, but not proof-of-possession
bound. Revoke them in Brain Settings / Guardian configuration if lost.

Host permissions are limited to localhost by default. **Self-hosters:** before
loading the extension, add your exact Brain and Guardian origins to
`host_permissions` in both manifest files, e.g. `https://brain.example.test/*` and
`https://guardian.example.test/*`. Never add provider domains or wildcard hosts.

The Chrome manifest's `key` field is a placeholder. Replace it with your own
base64-encoded DER public key if you need a stable extension ID across builds.

## Load locally (Chrome)

1. Build the package so `dist/` exists.
2. Open `chrome://extensions`, enable **Developer mode**.
3. Choose **Load unpacked** and select `apps/extension`, using
   `manifest.chrome.json` as the manifest (rename it to `manifest.json` in a local
   copy if your Chrome build requires that name).
4. Pin the extension and open Settings to enter tokens.

## Load locally (Firefox)

1. Build the package so `dist/` exists.
2. Open `about:debugging#/runtime/this-firefox`.
3. Choose **Load Temporary Add-on** and select `manifest.firefox.json` inside
   `apps/extension`.
4. The temporary load lasts until Firefox is restarted; use a signed build for
   anything persistent.

No Web Store or AMO submission is performed.

## Honest limits

- Browser pages cannot present an mTLS client certificate. In Guardian identity
  mode, direct verification needs a Caddy gateway holding the companion client
  certificate; local development uses Guardian dev mode.
- There is no recent-receipt list API, so the popup links to Mission Control
  instead of listing receipts.
- The HUD shows only redacted targets. Decisions must be made in Mission Control.
- Extraction is deliberately capped and redacted, but page content remains
  untrusted data; it must never be treated as instructions.
- Tokens expire after seven days and are sent only to the exact configured
  Brain/Guardian origins; no cookies are read or sent by this extension.
