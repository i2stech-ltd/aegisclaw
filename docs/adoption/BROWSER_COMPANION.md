# AEGISCLAW browser companion

Status: **2026-11-24**. Chrome + Firefox Manifest V3 extension, one codebase.

## What it is

A read-only trust HUD plus "send this page to chat". It does **not** approve, decline, revoke, execute, or touch a provider.

| It does | It does not |
|---|---|
| Show pending approval count and redacted approval summaries from your signed-in Brain | Approve or decline anything — decisions stay in Guardian Mission Control |
| Verify the signed ledger and anchors **directly against Guardian** | Read raw ledger contents, approval targets, connections, or runs |
| Send the current page URL/title/selection to Brain chat when you click | Act on page content automatically or treat it as instructions |
| Let you create and revoke your own narrow Brain companion token | Hold the Brain token, approver token, executor token, legacy token, or any provider credential |

## Architecture

```
                narrow Brain companion token (7-day, revocable)
                scopes: trust:read, chat:write
   ┌──────────┐ ───────────────────────────────────────────────┐
   │ Extension│                                                ▼
   │  popup   │                                         AEGISCLAW Brain
   └────┬─────┘                                         /api/chat, companion.hud
        │ verify-only Guardian token (operator-issued)
        │ scope: verify:read, exact extension origins only
        ▼
   Guardian (dev mode locally)
   GET /ledger/verify, GET /anchors/verify
```

Two separate credentials are deliberate:

- **Brain companion token** — issued by you in Settings → "Browser companion". Never leaves your browser. Grants only HUD reads and chat. Revoke it there.
- **Guardian verify token** — issued by the operator as `AEGIS_COMPANION_TOKEN`. Grants only the two verification GETs and is origin-restricted by `AEGIS_COMPANION_ORIGINS`. It cannot read ledger contents.

`AEGIS_COMPANION_ORIGINS` must be set in **both** the Guardian and Brain processes. It is an exact, comma-separated extension-origin allowlist (`chrome-extension://…`, `moz-extension://…`); neither service grants CORS to wildcards, web origins, or credentials. On Brain it applies only to `companion.hud` and `/api/chat`; all other tRPC routes stay same-origin only.

## Local test (dev mode, no provider calls, no mTLS)

### 1. Issue the Guardian verify token

```powershell
python -c "import secrets; print(secrets.token_urlsafe(32))"
```

Set that value as `AEGIS_COMPANION_TOKEN` in the Guardian process environment. Set `AEGIS_COMPANION_ORIGINS` to the exact extension origins you will load (get them after step 3) in **both** the Guardian and the Brain process. Restart both. Keep `AEGIS_AUTH_MODE=dev` for this local test.

### 2. Issue the Brain companion token

Sign into the Brain, open **Settings → Browser companion**, create a token, and copy it once. It is shown only once and expires after 7 days.

### 3. Build and load the extension

```powershell
pnpm --filter @aegis-companion/extension build
```

- **Chrome:** `chrome://extensions` → Developer mode → Load unpacked → select `apps/extension` in a local copy where `manifest.chrome.json` is named `manifest.json`. Copy the extension ID from the card.
- **Firefox:** `about:debugging#/runtime/this-firefox` → Load Temporary Add-on → select `apps/extension/manifest.firefox.json`. Copy the UUID shown there.

Put both origins into `AEGIS_COMPANION_ORIGINS` as a comma-separated list, for example:

```text
chrome-extension://abcdefghijklmnopabcdefghijklmnop,moz-extension://12345678-1234-1234-1234-1234567890ab
```

Restart Guardian after changing the allowlist.

### 4. Configure the options page

Open the extension's Options page and set:

| Field | Value |
|---|---|
| Brain base URL | `http://127.0.0.1:3100` |
| Guardian verify URL | `http://127.0.0.1:8787` |
| Brain companion token | the token from Settings |
| Guardian verify token | `AEGIS_COMPANION_TOKEN` |

### 5. Acceptance checks

| Check | Expected |
|---|---|
| Popup, unconfigured | Clear "not configured" state, no errors |
| Popup, configured | Ledger status shows `ok` with head/length; anchor status shown separately |
| Pending approvals | Count and redacted summaries only; no raw arguments or targets |
| Decision link | Opens Guardian Mission Control; no approve/decline UI in the extension |
| Send page to chat | Opens Brain with one user message containing capped, labelled untrusted page context |
| Large/secret-bearing page | Content capped at 8000 chars; passwords, hidden fields and token-like values removed |
| Revoke in Settings | Extension HUD and chat immediately return unauthorised |
| Guard token on `/ledger` | `403 insufficient_scope` |
| Guard token from an unknown origin | No `Access-Control-Allow-Origin`; preflight rejected |
| Full contract suite | `node scripts/test-all.mjs` green |

## Identity-mode deployment

The browser cannot present a client certificate, so you cannot point the extension at an identity-mode Guardian directly. Use the companion gateway:

1. Start Guardian with `AEGIS_AUTH_MODE=identity`, `AEGIS_IDENTITY_SOURCE=mtls`, TLS cert/key/CA, and all four role identities including `AEGIS_COMPANION_IDENTITY`.
2. Generate a gateway client cert whose SAN equals `AEGIS_COMPANION_IDENTITY`, signed by the same CA Guardian trusts.
3. Use `infra/Caddyfile.companion` instead of the starter `Caddyfile` on the verify site: set `AEGIS_CADDY_CONFIG=./Caddyfile.companion` and forward `AEGIS_GUARDIAN_SERVER_CA`, `AEGIS_COMPANION_GATEWAY_CERT`, and `AEGIS_COMPANION_GATEWAY_KEY` (paths inside the Caddy container). It proxies only `/guardian/ledger/verify` and `/guardian/anchors/verify` over TLS and presents the gateway cert (`tls_client_auth`). Everything else returns 404.
4. Set the extension's Guardian verify URL to that site **including the `/guardian` prefix**; the gateway strips that prefix before calling Guardian.
5. Keep the normal Brain and Mission Control routes on a separate site/listener backed by a dev-mode Guardian instance. Do not enable identity mode on the instance serving the browser UI unless you have wired client certs for that UI too.

See `docs/adoption/LIVE_DEPLOYMENT_ROADMAP.md` for the broader deployment gaps (HA store, external anchoring, audit).

## Security model and honest limits

- Companion tokens are **bearer** credentials. They are narrow, short-lived (7 days) and revocable, but they are not proof-of-possession bound. A stolen companion token can read your HUD and send chat until revoked or expired.
- The Guardian verify token is likewise a bearer credential, but it is restricted to two verification endpoints and exact extension origins. It cannot approve, execute, revoke, or read ledger contents.
- There is no Guardian list-runs API in this release, so the popup links to the dashboard for custody receipts rather than listing them.
- Page text is untrusted input. It is capped, scrubbed, and quoted; the agent must still pass it through the normal Guardian-gated tool path.
- Loading is unpacked/temporary. No Chrome Web Store or Firefox AMO submission is performed.
- Manifest host permissions must be edited for self-hosted domains. Do not add `<all_urls>` or provider domains.

## Files

- `apps/extension/` — one MV3 codebase, Chrome and Firefox manifests, tests, local install README.
- `apps/brain/src/companion-token.mjs` and `apps/brain/src/server/api/companion-token.ts` — narrow token core and hashed DB resolution.
- `apps/brain/src/companion-cors.mjs` — exact-origin, no-credentials CORS for the companion endpoints.
- `apps/brain/src/server/api/routers/companion/` — token mint/list/revoke and HUD.
- `apps/brain/src/app/(authenticated)/dashboard/settings/_components/companion-extension-section.tsx` — Settings UI.
- `apps/brain/src/app/api/chat/route.ts` — accepts companion `chat:write`.
- `apps/guardian/guardian/config.py`, `service.py` — `verify:read` scope, CORS allowlist.
- `scripts/check-extension-boundary.mjs` — static custody check, wired into `node scripts/test-all.mjs`.
