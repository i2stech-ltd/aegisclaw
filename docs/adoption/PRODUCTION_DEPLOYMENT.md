# AEGISCLAW production deployment (single VPS)

Status: **2026-11-24**. This is the deployable path for one Linux VPS: Guardian authority
in **identity mode** (mTLS + scoped bearer), Brain over mTLS, Caddy for public TLS, Postgres,
Redis, and a verify-only gateway for the browser companion.

It is production-shaped and locally proven, but it is **not** a claim of formal audit, HA,
or external anchoring. Read [Honest limits](#honest-limits) before exposing it publicly.

## What runs where

| Service | Exposure | Authority |
|---|---|---|
| `guardian` | `127.0.0.1:8787` on the host only | All signing, policy, approvals, execution, ledger, provider credentials |
| `brain` | Private `aegis` network only; public via Caddy `/` | No provider credential, no approval authority |
| `caddy` | `80`, `443` | Public TLS. Brain UI/API at `/`, verify-only Guardian reads at `/guardian/…` |
| `postgres`, `redis` | Private `aegis` network only | Durable Brain state and stream/rate-limit state |

Approvers reach Guardian over an SSH tunnel with a client certificate; the public site never
exposes the Guardian API or its Mission Control state.

## Prerequisites

- One Linux VPS with Docker Engine 29+ and Compose v5+ (`docker compose version`).
- A public DNS name pointing at the VPS, and port `80`/`443` reachable (Caddy obtains a cert).
- Python 3 with `cryptography` on the host for `infra/generate-certs.py`
  (`python3 -m pip install cryptography` if missing). This is a deploy-time tool, not a runtime dependency.
- A **working Vercel AI Gateway account** with a valid payment method and an API key.
  Chat and embeddings fail without it; this account billing step is outside this repo.
- A Composio API key if you use Composio-backed toolkits.
- SSH access to the VPS for the approver tunnel.

## 1. Put the code on the VPS

Copy this repository to the VPS (for example under `/opt/aegisclaw`). Do not create a git
remote or push anything; these artifacts are intended to stay uncommitted.

```bash
cd /opt/aegisclaw
```

## 2. Generate the certificate set

```bash
python3 infra/generate-certs.py infra/certs
```

This writes a CA, a Guardian server certificate, and four client certificates:
`brain`, `approver`, `executor`, `companion-gateway`. Private keys are written `0600`.

Keep `infra/certs/` out of version control and out of Docker build contexts (both are already
excluded by `.dockerignore`). Rotate by regenerating with `--force` and restarting services.

## 3. Create secrets and fill the env file

Generate distinct values locally; never paste them into chat or logs:

```bash
openssl rand -hex 32   # AEGIS_MASTER_KEY_HEX (repeat separately for each value below)
openssl rand -hex 32   # AEGIS_ANCHOR_KEY_HEX — must differ from the master key
openssl rand -hex 32   # AEGIS_BRAIN_TOKEN
openssl rand -hex 32   # AEGIS_APPROVER_TOKEN
openssl rand -hex 32   # AEGIS_EXECUTOR_TOKEN
openssl rand -hex 32   # AEGIS_COMPANION_TOKEN
openssl rand -hex 24   # POSTGRES_PASSWORD (URL-safe)
openssl rand -hex 48   # BETTER_AUTH_SECRET
openssl rand -hex 48   # CRON_SECRET
```

```bash
cp infra/.env.production.example infra/.env.production
chmod 600 infra/.env.production
# edit infra/.env.production and replace every REPLACE_* value
```

Required distinctness: the four Guardian tokens and the anchor key must all be different.
`AEGIS_API_TOKEN` (all-scope legacy) must remain unset.

## 4. Get the exact extension origins

Load the companion in Chrome (`chrome://extensions` → Developer mode → Load unpacked) and
Firefox (`about:debugging` → This Firefox → Load Temporary Add-on, select `manifest.firefox.json`).
Copy each extension ID and set the **same** comma-separated list in both places:

```bash
AEGIS_COMPANION_ORIGINS=chrome-extension://<chrome-id>,moz-extension://<firefox-uuid>
```

This value must be identical in Guardian and Brain. Wildcards, schemes other than
`chrome-extension:`/`moz-extension:`, and trailing slashes are rejected.

In the extension options set:

- **Brain base URL** = `https://<your-domain>`
- **Guardian verify URL** = `https://<your-domain>/guardian`
- **Guardian verify token** = the `AEGIS_COMPANION_TOKEN` value (verify-only)
- then create a Brain companion token in Dashboard → Settings and paste it into the extension.

## 5. Validate before boot

```bash
pnpm deploy:prod:check
```

This fails closed on placeholders, dev mode, weak or duplicate secrets, URL-unsafe Postgres
passwords, http `NEXT_PUBLIC_APP_URL`, domain mismatch, missing AI Gateway credential, and
incomplete identity config. The printed plan is redacted; it never shows secret values.

Also render the compose file to confirm interpolation:

```bash
cd infra
docker compose --env-file .env.production -f docker-compose.prod.yml config --quiet
cd ..
```

## 6. Boot

```bash
cd infra
docker compose --env-file .env.production -f docker-compose.prod.yml up -d
docker compose --env-file .env.production -f docker-compose.prod.yml ps
```

The Brain image is built from `infra/Dockerfile.brain`. Build-time values are placeholders;
all real secrets are injected at runtime. `.dockerignore` prevents `.env` files, certificates,
databases and caches from entering the build context.

## 7. Create the first admin

`ALLOW_OPEN_SIGNUP=false` means new users need an invite code. For the very first account:

1. Temporarily set `ALLOW_OPEN_SIGNUP=true` in `infra/.env.production`.
2. Recreate the Brain container: `docker compose --env-file .env.production -f docker-compose.prod.yml up -d brain`.
3. Register at `https://<your-domain>/login`.
4. Find the user id:
   `docker compose --env-file .env.production -f docker-compose.prod.yml exec postgres psql -U aegis -d aegis -c 'SELECT id, email FROM "user";'`
5. Set `ADMIN_USER_ID=<that id>` and `ALLOW_OPEN_SIGNUP=false` in the env file.
6. Recreate Brain again. Further users are created via Dashboard → Admin → Invites.

## 8. Approver access (identity mode)

Guardian listens with TLS on the host loopback only. On your workstation:

```bash
ssh -L 8787:127.0.0.1:8787 <user>@<vps>
```

Import `infra/certs/ca.pem` as a trusted CA and `infra/certs/approver.pem` +
`infra/certs/approver.key` as a client certificate in the browser. Then open
`https://127.0.0.1:8787/ui` and paste the **approver token** into the token field.

The static Mission Control shell loads with a valid client certificate alone; every data read
and every approve/decline call still requires the approver token bound to that certificate.
The Brain token cannot approve (`403 insufficient_scope`).

For non-browser approval automation, use the same pair over the tunnel:

```bash
curl --cacert infra/certs/ca.pem \
     --cert infra/certs/approver.pem --key infra/certs/approver.key \
     -H "Authorization: Bearer $AEGIS_APPROVER_TOKEN" \
     https://127.0.0.1:8787/mission-control/state
```

Never place the approver token in the Brain process or its environment.

## 9. Verify the deployed trust path

From the public site:

- Sign in, load `/dashboard/settings`, create a companion token, and confirm it appears in the list.
- Popup: pending count, redacted approval entries, dashboard link, no decision buttons.
- Popup verification line: `ledger ok` and `anchors ok` through `/guardian/ledger/verify` and
  `/guardian/anchors/verify`.
- Send-page-to-chat works only if the AI Gateway account is valid.

From the approver tunnel:

- `/ui` shows live ledger/anchor/approval state after pasting the approver token.
- `/healthz` with the Brain token + brain cert succeeds; with the approver cert it returns
  `403 identity_mismatch`; without a cert the TLS handshake fails.
- `POST /approvals` with the Brain token returns `403 insufficient_scope`.

Negative browser checks:

- Change the extension origin by one character → no CORS grant, `Vary: Origin` present.
- Revoke the companion token in Settings → the popup stops resolving Brain data immediately.
- Add the verify token to a normal fetch from a web page origin → CORS blocks it.

## 10. Backup and restore

Back up the named Compose volumes (`aegis_pgdata`, `aegis_guardian_data`,
`aegis_redisdata`, `caddy_data`) and `infra/certs/` separately, encrypted and off-host.
`aegis_guardian_data` contains the signing DB and ledger; losing it loses custody evidence.
Never back up secrets into the same plaintext archive as the DB.

## Honest limits

- **Identity mode is real but static.** Tokens and certificates are long-lived; there is no
  short-lived OIDC issuer, rotation service, or certificate revocation list.
- **Gateway model.** Public clients reach verify-only Guardian reads through a Caddy gateway
  holding the companion client certificate. The browser does not present a client certificate,
  and the full Guardian API is not public.
- **Bearer tokens remain bearer tokens.** The extension's credentials are narrow and
  origin/CORS-restricted, but they are not proof-of-possession bound.
- **No external notary by default.** Anchoring is a signed file on the persistent Guardian
  volume. Set `AEGIS_ANCHOR_URL` (and clear `AEGIS_ANCHOR_PATH`) for external anchoring.
- **Single node.** Guardian uses SQLite with a single writer; this stack is not HA and has no
  shared multi-node store or external monitoring/alerting.
- **No formal audit, no prompt-injection immunity, no store submission.** Chrome/Firefox
  loading is unpacked/temporary only.
- **AI Gateway billing is a hard prerequisite.** The locally blocked `customer_verification_required`
  response means chat/embeddings will not work until the Vercel account is verified.

## Related documents

- [`LIVE_DEPLOYMENT_ROADMAP.md`](LIVE_DEPLOYMENT_ROADMAP.md) — local bearer and identity proofs
- [`BROWSER_COMPANION.md`](BROWSER_COMPANION.md) — install/config/threat model
- [`SECURITY_AND_PROOF.md`](SECURITY_AND_PROOF.md) — boundary evidence and caveats
