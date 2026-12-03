# AEGISCLAW — Operational Runbook

**Document date:** 2026-11-25 (research access: 2026-11-24)
**Product:** AEGISCLAW by I2sltd.tech
**Creator / Programmer:** David Akpoviroro Oke — *MrIridescent (The Creative Renaissance Man)* — CEO i2sltd.tech
**Scope:** Single self-hosted VPS, identity mode + mTLS, Caddy TLS, verify-only companion gateway.

> **Authorization boundary:** This runbook never instructs you to revoke a live provider grant, delete an upstream connection, or run any destructive provider action without an explicit human go-ahead. Revocation endpoints in Guardian are real; they must be used deliberately.

---

## 0. Before you start

Locally verified on 2026-11-24: Docker image build, both compose configs, `deploy-prod-check`, full test suite, TrustBench. **Not** verified: any live deployment. Treat this as an operator checklist for a deployment you perform, not a record of one that already happened.

Never paste real secrets into chat, tickets, docs, or shell history. Use the env file only.

---

## 1. First boot on a fresh VPS

1. Install Docker Engine + Compose plugin, Python 3.11 with `cryptography`, and Node 22.12+ for the CLI.
2. Copy the hidden example env to a private env file:
   - `cp infra/.env.production.example infra/.env.production`
   - Fill every `REPLACE_*` value locally. Do not commit the file.
3. Generate the certificate bundle:
   - `python infra/generate-certs.py infra/certs`
   - The generator refuses to overwrite `ca.key` without `--force`. Keys are written `0600` where supported and are never printed.
4. Validate the configuration before starting anything:
   - `node apps/cli/index.mjs deploy-prod-check --env-file infra/.env.production`
   - Expect `PASS` and a redacted plan (lengths/modes only, never values). Fix every ERROR; WARNs are decisions to make explicitly.
5. Validate the compose file as rendered:
   - `docker compose --env-file infra/.env.production -f infra/docker-compose.prod.yml config --quiet`
6. Build and start:
   - `docker compose --env-file infra/.env.production -f infra/docker-compose.prod.yml up -d --build`
7. Health checks:
   - Public: `curl https://$DOMAIN_NAME/` returns the AEGISCLAW UI.
   - Verify path: `GET https://$DOMAIN_NAME/guardian/ledger/verify` with the companion verify token returns a JSON verdict (401/403 without the right token).
   - Internal from the VPS: `curl --cacert infra/certs/ca.pem --cert infra/certs/approver.pem --key infra/certs/approver.key https://127.0.0.1:8787/healthz` with the approver bearer token.
8. Confirm Guardian is in identity mode: the compose file forces `AEGIS_AUTH_MODE=identity` and `AEGIS_IDENTITY_SOURCE=mtls`; a legacy `AEGIS_API_TOKEN` cannot be used.

Failure semantics to remember: an anchor delivery failure is a hard error (502 on `POST /ledger/anchor`); Guardian does **not** save a local-only anchor and pretend it succeeded.

---

## 2. First-admin bootstrap (then lock down)

`ALLOW_OPEN_SIGNUP` defaults to `false` in production compose, so signup requires an invite code.

1. For the initial bootstrap only, start Brain with `ALLOW_OPEN_SIGNUP=true` (set it in the private env file and recreate the Brain container).
2. Register the first admin account through the UI.
3. Immediately set `ALLOW_OPEN_SIGNUP=false` and recreate the Brain container.
4. Create invite codes from the admin dashboard for any further users.
5. Verify that a fresh browser without an invite code cannot register.

Record the admin's stable Better Auth user id if you need `ADMIN_USER_ID`; connect links are created by Guardian with the acting user's stable id, and the Brain never starts a direct provider OAuth session.

---

## 3. Approver workflow over SSH tunnel

Guardian's API and Mission Control are not public. Approvers reach them through an SSH tunnel with a client certificate.

1. Establish a tunnel from your workstation:
   - `ssh -L 8787:127.0.0.1:8787 user@vps`
2. Open `https://127.0.0.1:8787/ui` with the approver client cert installed in the browser.
   - The static shell loads with a valid configured client cert **without** a bearer token.
   - Every data/decision route still requires the approver bearer token **and** the matching client cert.
3. Review pending approvals, inspect the intent hash, target, risk and caveats, then approve or decline in Mission Control.
4. Only after approval can execution proceed with the single-use capability.

The Brain has no `approval:write` scope. It can read the inbox and **cancel** pending approvals via `revocation:write`, but it cannot approve. Keep approver tokens out of Brain configuration.

---

## 4. Ledger verification and anchoring

1. Verify the ledger chain:
   - `GET /ledger/verify` with a `verify:read` token returns a verdict (`ok`, `reason`, `head`, `length`).
   - `GET /ledger` with `read` returns entries plus verification.
2. Anchor the current head:
   - `POST /ledger/anchor` with `execution:write`.
   - Default production config writes a signed record to `/data/anchors.jsonl` on the persistent Guardian volume, with `fsync`.
3. Verify anchors:
   - `GET /anchors/verify` with `verify:read`.
   - It checks anchor chain, signature, ledger validity, anchored prefix length/head, and reports `head_is_current`.
4. For independent anchoring, set `AEGIS_ANCHOR_URL` and clear `AEGIS_ANCHOR_PATH`; use a distinct `AEGIS_ANCHOR_KEY_HEX`. Plain HTTP requires explicit `AEGIS_ANCHOR_ALLOW_PRIVATE`.
   - This remains your own chosen endpoint; no public transparency service is configured or claimed.

Interpretation: a passing local verify proves internal chain integrity since the last verified state. It is not a formal audit and does not prove the anchored copy is independent unless you configured it that way.

---

## 5. Companion tokens and extension pairing

Brain companion tokens are user-issued, expire in 7 days, have exactly `trust:read` and `chat:write`, are hashed in the Prisma `Verification` table, and are never mapped to `ctx.session`.

1. In the Brain UI, create a companion token and copy it once.
2. In the extension options page, set:
   - Brain base URL, Guardian verify base URL, Brain companion token, Guardian `verify:read` token.
3. The extension calls only three endpoints:
   - `GET {guardian}/ledger/verify`
   - `GET {brain}/api/trpc/companion.hud`
   - `POST {brain}/api/chat`
4. It has no approval, execution, revocation or provider authority. It stores tokens in `browser.storage.local` and uses `credentials:"omit"`, `redirect:"error"`, and an origin allowlist.
5. Revoke a token in the Brain UI when it is no longer needed; the hashed record stops authorizing immediately.

The browser **cannot** present mTLS client certificates. In production, Caddy holds the companion gateway client certificate and proxies only the two verify paths. Do not expose other Guardian paths through Caddy.

---

## 6. Changing the exact extension-origin allowlist

Origins must match in **four** places or the companion stops working or fails closed:

1. `AEGIS_COMPANION_ORIGINS` in the Guardian container (compose/env).
2. `AEGIS_COMPANION_ORIGINS` in the Brain container (compose/env).
3. `apps/extension/manifest.chrome.json` `host_permissions`.
4. `apps/extension/manifest.firefox.json` `host_permissions`.

Use exact origins such as `chrome-extension://<id>` and `moz-extension://<uuid>`. Never use wildcards. CORS in Guardian never grants credentials. After changing, recreate containers and reload the extension.

---

## 7. Revocation procedures

All revocations are Guardian-side and require the scoped Brain token (or the appropriate operator token). They write a `revocation` ledger entry.

| Target | Action | Caveat |
|---|---|---|
| Capability | `POST /revocations/capability` with intent hash | Denies before nonce claim; replay already-consumed capabilities stay denied |
| Pending approval | `POST /revocations/approval` | Durable cancellation; Brain can cancel but never approve |
| Autonomy | `POST /revocations/autonomy` with agent + tool | Starts a new statistics window; history is retained |
| Provider connection | Sync first (`POST /connections/sync`), then revoke (`POST /connections/revoke`) | Requires exact provider/toolkit/agent + verified account; ambiguous accounts are never touched |

**Provider caveat:** upstream Composio revocation is best-effort and toolkit-dependent. `upstream_revoked: null` means upstream grant revocation could not be confirmed — do not report it as fully revoked. Do not run any live revoke or delete without explicit authorization.

---

## 8. Rotation and renewal

- Certificates: 825-day validity. Regenerate with `python infra/generate-certs.py infra/certs` (use `--force` deliberately), redistribute, and restart Guardian, Brain and Caddy. Cert revocation is not implemented — treat old certs as valid until removed from the trust bundle.
- Guardians keys/secrets: rotate `AEGIS_MASTER_KEY_HEX` only with a planned migration; it is the signing root, so existing capabilities and ledger signatures depend on it.
- Role tokens, companion token, `BETTER_AUTH_SECRET`, `CRON_SECRET`, `POSTGRES_PASSWORD`, `AI_GATEWAY_API_KEY`: rotate in the private env file, recreate the affected containers, revoke old companion tokens in the UI.
- Anchor key: rotating `AEGIS_ANCHOR_KEY_HEX` invalidates verification of previously signed anchors unless you retain the old key.

---

## 9. Backup and restore

1. Stop writes or accept a consistent point-in-time snapshot.
2. Back up: Postgres dump, `aegis_guardian_data` volume (SQLite DB + anchor file), `aegis_redisdata` if used, and the encrypted `infra/certs` bundle.
3. Store backups off-host. Test a restore on a separate machine before relying on it.
4. Restore order: certs → Postgres → Guardian data volume → Redis → start compose → run `/ledger/verify` and `/anchors/verify`.

No automated backup or monitoring/alerting is included in this repository.

---

## 10. Incident response / leaked token

1. Identify the token class: Brain role, approver, executor, companion `verify:read`, companion chat token, master key, or provider key.
2. Revoke or rotate it immediately:
   - Companion chat token: revoke in Brain UI (hashed record stops authorizing).
   - Brain role token: rotate in Guardian + Brain env, recreate containers.
   - Provider connection: follow §7 with explicit authorization.
   - Master key: planned migration; do not rotate casually.
3. Inspect `/ledger`, `/ledger/verify`, `/missions`, and `/runs/{id}` for actions taken with the compromised token.
4. Use `GET /runs/{id}/replay` for a side-effect-free replay trace.
5. Preserve logs and ledger state before cleanup.
6. Record what is unknown: no live incident exercise was performed, and no automatic alerting exists.

---

## 11. Common failures

| Symptom | Likely cause | Action |
|---|---|---|
| `401 identity_required` | No client cert / identity not presented | Present the correct role cert through tunnel or gateway |
| `403 identity_mismatch` | Token's configured identity ≠ peer cert SAN | Match token to the right SPIFFE identity |
| `403 insufficient_scope` | Wrong role token | Use the role that owns the route; Brain cannot approve |
| `400 unknown_tool` | Tool not in registry | Check `AEGIS_PROVIDERS_JSON`; in identity mode local tools are off by default — set `AEGIS_ALLOW_LOCAL_TOOLS=true` only for controlled migration |
| `409 already_consumed` | Capability replay | Expected single-use enforcement; do not retry |
| `400 identifier_mismatch` | Payload changed after approval | Expected; recompile and reapprove |
| CORS failure in companion | Origin mismatch in one of the four locations | Align Brain, Guardian and both manifests |
| `502` on anchor | Anchor delivery failed | Check target/token/URL; no local-only anchor was saved |
| Chat returns stubbed output | Real AI Gateway unavailable | Supply a valid `AI_GATEWAY_API_KEY` or `VERCEL_OIDC_TOKEN`; local stub is test-only |
| Signup blocked | `ALLOW_OPEN_SIGNUP=false` | Use an invite code; bootstrap per §2 |

---

## 12. What this runbook does not prove

- No formal audit or penetration test.
- No prompt-injection immunity; untrusted page content stays untrusted.
- No live public deployment, no browser-store submission, no independent external anchoring by default.
- No certificate revocation, no short-lived OIDC, no automatic monitoring/alerting.
- No guarantee of upstream provider revocation success.

---

*Guardian-enforced agent governance. Built by David Akpoviroro Oke (MrIridescent), CEO i2sltd.tech.*
