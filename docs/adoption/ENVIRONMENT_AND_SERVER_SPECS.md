# AEGISCLAW — Environment, Hardware and Server Specifications

**Document date:** 2026-11-25 (research access: 2026-11-24)
**Product:** AEGISCLAW by I2sltd.tech
**Creator / Programmer:** David Akpoviroro Oke — *MrIridescent (The Creative Renaissance Man)* — CEO i2sltd.tech
**Status:** Local verification only. No public VPS deployment was performed. Specifications below are recommendations derived from the checked-in deployment artifacts, not measured production capacity.

---

## 1. Scope and honesty note

This document describes the runtime environment that the repository's production artifacts actually define (`infra/docker-compose.prod.yml`, `infra/Caddyfile.production`, `infra/Dockerfile.brain`, `infra/generate-certs.py`, `infra/.env.production.example`). It is not a claim that the system has been operated at scale, audited, or hardened against every threat.

What was locally verified on 2026-11-24:

- `docker build -f infra/Dockerfile.brain -t aegisclaw-brain:verify .` succeeded (Next.js 15.5.29, 14/14 static pages).
- The runtime image contained only `PATH`, `NODE_VERSION`, `YARN_VERSION`, `NODE_ENV=production`, `PORT=3000` — no build-time secret placeholders.
- Both compose files passed `docker compose --env-file <temp> -f <file> config --quiet` with exit code 0.
- `node apps/cli/index.mjs deploy-prod-check --env-file <temp>` returned PASS with a redacted plan only.

Not verified: real VPS boot, real vendor credentials, real public TLS, independent external anchoring, monitoring/alerting, cert revocation, or live provider revoke.

---

## 2. Runtime and toolchain

| Component | Version / requirement | Source of truth |
|---|---|---|
| Node.js | `>=22.12.0` | root `package.json` engines; CI pins `22.12.0` |
| pnpm | `10.28.2` via corepack | `infra/Dockerfile.brain`, root `package.json` packageManager |
| Python | `>=3.11` | `apps/guardian/pyproject.toml` |
| `cryptography` | required to generate certs and for two Guardian test modules | `infra/generate-certs.py`, `apps/guardian/tests/test_phase7_identity.py`, `apps/guardian/tests/test_phase8_companion.py` (test-only, not declared in `pyproject.toml`) |
| Docker | Engine + Compose plugin | `infra/docker-compose.prod.yml` |
| Caddy | `caddy:2-alpine` image | `infra/docker-compose.prod.yml` |
| PostgreSQL | `pgvector/pgvector:pg17` | `infra/docker-compose.prod.yml` |
| Redis | `redis:7-alpine` (appendonly) | `infra/docker-compose.prod.yml` |
| Guardian runtime | `python:3.11-slim`; zero declared runtime dependencies (stdlib only) | `apps/guardian/pyproject.toml` |

---

## 3. Server sizing recommendations

These are planning guidance, not benchmark results. Size for the sum of Postgres + Redis + Next.js + Guardian on one host.

| Tier | vCPU | RAM | Disk (SSD) | Appropriate for | Rationale / constraint |
|---|---:|---:|---:|---|---|
| Local development | 4 | 8 GB | 20 GB free | Running the full 14-step suite, Docker builds, two Next.js dev servers | Docker image build and `next build` are the heaviest steps |
| VPS minimum | 2 | 4 GB | 40 GB | Single user, low tool volume, no heavy vector search | Postgres + Redis + Next.js + Guardian all resident; 4 GB is the practical floor |
| VPS recommended | 4 | 8 GB | 80 GB | One operator + a few users, routine pgvector memory queries | Headroom for Next.js workers, Postgres indexes and anchor log growth |
| VPS larger | 8 | 16 GB | 160 GB+ | Many runs, large memory corpus, frequent replays | Add CPU for capability/HMAC verification and ledger scans; add disk for anchor + DB backups |
| Backup target | — | — | 2–3× live DB volume, off-host | Postgres dumps + anchor log + cert bundle | Anchors are append-only JSONL; copy them with the DB for a coherent restore |

Notes:

- Disk growth is dominated by Postgres (runs, memory, embeddings), the SQLite Guardian ledger and the anchor JSONL file.
- Redis is configured with `--appendonly yes`; its `aegis_redisdata` volume must be included in backups.
- Swap is not a substitute for RAM here: Postgres and Next.js both suffer badly under memory pressure.
- The production compose publishes **no** Postgres or Redis port to the host — only `127.0.0.1:8787` (Guardian) and `80/443` (Caddy).

---

## 4. Network and port inventory

| Port | Bound to | Service | Exposure | Purpose |
|---:|---|---|---|---|
| 80 | `0.0.0.0` | Caddy | Public | HTTP → HTTPS redirect / ACME |
| 443 | `0.0.0.0` | Caddy | Public | Brain UI, tRPC, chat, HUD; verify-only Guardian proxy paths |
| 8787 | `127.0.0.1` only | Guardian | SSH tunnel only | Mission Control and all Guardian APIs for approvers/operators |
| 3000 | container network only | Brain | Internal | Next.js runtime; reached through Caddy catch-all |
| 8787 (container) | container network only | Guardian | Internal | Reached by Brain mTLS and Caddy verify gateway |
| 5432 | container network only | Postgres | Internal | Brain Prisma client |
| 6379 | container network only | Redis | Internal | Resumable streams / streaming state |

Public Guardian routes in `infra/Caddyfile.production` are limited to exactly:

- `/guardian/ledger/verify`
- `/guardian/anchors/verify`

The default starter `infra/Caddyfile` does **not** have this restriction — it routes all traffic to Guardian. Public deployment must use `infra/Caddyfile.production`.

---

## 5. Certificate inventory

Generated by `python infra/generate-certs.py infra/certs` (requires `cryptography`; 825-day validity; RSA 3072; keys written `0600` where supported; contents never printed).

| File | Subject / identity | SANs | Used by |
|---|---|---|---|
| `ca.pem` / `ca.key` | `AEGISCLAW production CA` | CA constraint | Trust root for Guardian, Brain, Caddy |
| `server.pem` / `server.key` | `guardian` | DNS `guardian`, DNS `localhost`, IP `127.0.0.1` | Guardian mTLS server |
| `brain.pem` / `brain.key` | `spiffe://aegisclaw/brain` | URI SAN | Brain → Guardian client identity |
| `approver.pem` / `approver.key` | `spiffe://aegisclaw/approver` | URI SAN | Approver Mission Control over tunnel |
| `executor.pem` / `executor.key` | `spiffe://aegisclaw/executor` | URI SAN | Executor role client |
| `companion-gateway.pem` / `companion-gateway.key` | `spiffe://aegisclaw/companion-gateway` | URI SAN | Caddy verify-only gateway to Guardian |

Identity binding is fail-closed in Guardian identity mode: a token is valid only when the peer certificate's SPIFFE URI matches the token's configured identity. `oidc` is explicitly rejected as an identity source.

**Certificate revocation is not implemented.** Rotation requires regenerating the bundle and restarting dependent services; plan a maintenance window.

---

## 6. Environment variable inventory (names only — never values)

Values live in `infra/.env.production.example` and in a real, uncommitted env file. Nothing below is a value.

### 6.1 Guardian (`infra/docker-compose.prod.yml`)

| Variable | Required | Notes |
|---|---|---|
| `AEGIS_MASTER_KEY_HEX` | Yes | ≥32-byte hex; signing root |
| `AEGIS_BRAIN_TOKEN` | Yes | Scoped: no `approval:write` |
| `AEGIS_APPROVER_TOKEN` | Yes | `read`, `approval:write`, `verify:read` |
| `AEGIS_EXECUTOR_TOKEN` | Yes | `read`, `execution:write`, `verify:read` |
| `AEGIS_COMPANION_TOKEN` | Yes | Exactly `verify:read` |
| `AEGIS_COMPANION_ORIGINS` | Yes | Exact extension origins, comma-separated |
| `AEGIS_AUTH_MODE` | Fixed `identity` | Forced by compose |
| `AEGIS_IDENTITY_SOURCE` | Fixed `mtls` | Forced by compose |
| `AEGIS_TLS_CERT` / `AEGIS_TLS_KEY` / `AEGIS_TLS_CA` | Yes | Paths inside container |
| `AEGIS_BRAIN_IDENTITY` / `AEGIS_APPROVER_IDENTITY` / `AEGIS_EXECUTOR_IDENTITY` / `AEGIS_COMPANION_IDENTITY` | Yes | SPIFFE URI SANs |
| `AEGIS_PROVIDERS_JSON` | Optional | Defaults to `providers.json` |
| `AEGIS_COMPOSIO_API_KEY` | Optional | Stays in Guardian only |
| `AEGIS_ANCHOR_PATH` / `AEGIS_ANCHOR_URL` | Mutually exclusive | Path defaults to `/data/anchors.jsonl` |
| `AEGIS_ANCHOR_KEY_HEX` / `AEGIS_ANCHOR_TOKEN` / `AEGIS_ANCHOR_ALLOW_PRIVATE` | Optional | Separate 32-byte anchor key recommended |
| `AEGIS_ALLOW_LOCAL_TOOLS` | Optional | **Leave unset in production.** Local deterministic tools are off by default in identity mode; `true` is a controlled migration opt-in only |

### 6.2 Brain (`apps/brain/src/env.ts`, compose)

| Variable | Required | Notes |
|---|---|---|
| `DATABASE_URL` | Yes | Compose builds it from `POSTGRES_PASSWORD` |
| `REDIS_URL` | Optional | Resumable streams disabled when absent |
| `BETTER_AUTH_SECRET` | Yes | ≥32 chars recommended by validator |
| `CRON_SECRET` | Yes | ≥32 chars recommended by validator |
| `NEXT_PUBLIC_APP_URL` | Yes | Must be `https://` and match `DOMAIN_NAME` |
| `ALLOW_OPEN_SIGNUP` | Optional | Compose defaults to `false`; invite code required |
| `ADMIN_USER_ID` | Optional | First-admin bootstrap aid |
| `AEGIS_GUARDIAN_URL` | Yes in prod | `https://guardian:8787` |
| `AEGIS_BRAIN_TOKEN` | Yes | Same role token as Guardian side |
| `AEGIS_GUARDIAN_PROVIDER` | Optional | Label only; default `composio` |
| `AEGIS_GUARDIAN_IDENTITY` / `AEGIS_GUARDIAN_TLS_CERT` / `AEGIS_GUARDIAN_TLS_KEY` / `AEGIS_GUARDIAN_TLS_CA` | All four or none | Compose supplies all four |
| `AEGIS_COMPANION_ORIGINS` | Yes | Must match Guardian's list exactly |
| `AI_GATEWAY_API_KEY` or `VERCEL_OIDC_TOKEN` | One required for real chat | Local verification used a **test-only** stub because the real gateway required billing verification |
| `RATE_LIMIT_FAIL_MODE` | Fixed `closed` | Forced by prod compose |
| `RATE_LIMIT_*` knobs | Optional | Chat/cron/Telegram limits |
| `TELEGRAM_*`, `GLEN_ENABLED` | Optional | Optional features |

### 6.3 Postgres / Caddy

| Variable | Required | Notes |
|---|---|---|
| `POSTGRES_PASSWORD` | Yes | ≥16 URL-safe chars per validator |
| `DOMAIN_NAME` | Yes | Bare public hostname |
| `AEGIS_GUARDIAN_SERVER_CA` | Yes | CA path for Caddy → Guardian TLS |
| `AEGIS_COMPANION_GATEWAY_CERT` / `AEGIS_COMPANION_GATEWAY_KEY` | Yes | Caddy holds the client cert; browser cannot |
| `AEGIS_CADDY_CONFIG`, `AEGIS_CADDY_CERT_DIR` | Optional (starter compose) | Production compose pins `Caddyfile.production` |

### 6.4 Deliberately absent in production

- `AEGIS_API_TOKEN` — legacy all-scope token, rejected in identity mode.
- `AEGIS_ALLOW_LOCAL_TOOLS=true` — would re-enable deterministic tools in a production registry.
- Any real secret in an image build arg or ENV in `infra/Dockerfile.brain` (only builder-stage placeholders exist, and the runtime image was verified clean).
- Provider credentials in the Brain process.
- Approver/executor tokens in the Brain process.

---

## 7. Storage and backup targets

| Volume | Content | Back up? |
|---|---|---|
| `aegis_pgdata` | Postgres 17 + pgvector | Yes — primary state |
| `aegis_guardian_data` | `guardian.db` (SQLite ledger, approvals, revocations, runs), anchor file | Yes — required for verification |
| `aegis_redisdata` | Redis append-only file | Yes, if resumable streams matter |
| `caddy_data` / `caddy_config` | Caddy TLS state | Optional; certs are also in `infra/certs` |
| `infra/certs` | CA, server and client certs/keys | Yes — store encrypted/off-host; keys are secrets |

A coherent backup includes Postgres dump + Guardian data volume + cert bundle. Copy the anchor file with the DB so verification can still validate the anchored prefix.

---

## 8. What these specifications do not guarantee

- No capacity benchmark or load test was run.
- No VPS was provisioned; compose configs were validated locally only.
- No formal audit, penetration test, or cryptographic review was performed.
- No prompt-injection immunity is claimed; controls reduce authority, they do not make model output trustworthy.
- Default anchoring is a local file in a volume, not an independent external transparency log.
- Certificate revocation, short-lived OIDC, and external monitoring/alerting are out of scope for this release.
- The real Vercel AI Gateway was unavailable during local verification; chat/embeddings used a test-only local stub.

---

*Guardian-enforced agent governance. Built by David Akpoviroro Oke (MrIridescent), CEO i2sltd.tech.*
