# `apps/guardian` — Phase 2 (implemented)

The Guardian is the **only** process that owns credentials, the master signing key, provider executors, the risk classifier, approval state and the ledger. The Brain sends intents; it never calls a tool directly.

## Run it

```powershell
$env:AEGIS_MASTER_KEY_HEX = ("61" * 32)
$env:AEGIS_BRAIN_TOKEN = "local-brain-token"
$env:AEGIS_APPROVER_TOKEN = "local-approver-token"
$env:AEGIS_EXECUTOR_TOKEN = "local-executor-token"
$env:AEGIS_DB_PATH = "guardian.db"
python apps/guardian/server.py
```

Binds `127.0.0.1:8787` by default and refuses a non-loopback bind without a token. `AEGIS_API_TOKEN` remains as a backward-compatible all-scopes token for local development; set the three scoped variables in production instead. If the master key is missing it generates an ephemeral one and warns — capabilities then do not survive a restart.

## Identity-bound mode

The default `AEGIS_AUTH_MODE=dev` is unchanged: bearer token scopes alone decide access, tolerant `Bearer` prefix parsing, and `AEGIS_API_TOKEN` still works for local development and existing test/e2e harnesses.

With `AEGIS_AUTH_MODE=identity`, possession of a token is **not enough**. Every HTTP request must present **both**:

1. a scoped bearer token (`AEGIS_BRAIN_TOKEN`, `AEGIS_APPROVER_TOKEN`, `AEGIS_EXECUTOR_TOKEN` or the verify-only `AEGIS_COMPANION_TOKEN`) sent as exactly `Authorization: Bearer <token>`; and
2. an mTLS client certificate signed by `AEGIS_TLS_CA`, whose URI SAN (preferred) or DNS SAN fallback equals the expected identity configured for that token (`AEGIS_BRAIN_IDENTITY`, `AEGIS_APPROVER_IDENTITY`, `AEGIS_EXECUTOR_IDENTITY`, `AEGIS_COMPANION_IDENTITY`), for example `spiffe://aegisclaw/brain`.

A mismatch fails closed: missing client certificate is `401 identity_required`, a certificate bound to a different principal is `403 identity_mismatch`, and an unknown token or malformed header is `401 unauthorized`. Scope checks still apply on top, so the Brain token still cannot approve and the executor token still cannot compile. Identity mode rejects `AEGIS_API_TOKEN` at startup and refuses to start without `AEGIS_IDENTITY_SOURCE=mtls`, all three TLS paths, and an identity for every configured role token. `oidc` is not implemented and is explicitly rejected.

For local experimentation only, generate a short-lived CA, server certificate and one client certificate per role with OpenSSL (do not commit keys or reuse these in production):

```powershell
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj "/CN=Aegis Local CA" -keyout ca.key -out ca.pem
openssl req -newkey rsa:2048 -nodes -subj "/CN=localhost" -addext "subjectAltName=DNS:localhost,IP:127.0.0.1" -keyout server.key -out server.csr
openssl x509 -req -in server.csr -CA ca.pem -CAkey ca.key -CAcreateserial -days 1 -copy_extensions copy -out server.pem
openssl req -newkey rsa:2048 -nodes -subj "/CN=aegis-brain" -addext "subjectAltName=URI:spiffe://aegisclaw/brain" -keyout brain.key -out brain.csr
openssl x509 -req -in brain.csr -CA ca.pem -CAkey ca.key -CAcreateserial -days 1 -copy_extensions copy -out brain.pem
```

Point `AEGIS_TLS_CERT`, `AEGIS_TLS_KEY` and `AEGIS_TLS_CA` at the server cert, server key and CA cert. Clients must connect over HTTPS and supply their role certificate. `apps/guardian/tests/test_phase7_identity.py` generates equivalent ephemeral certificates in-process and exercises the mTLS path without network access to live providers.

## Browser companion verification

`AEGIS_COMPANION_TOKEN` is an operator-issued, verify-only bearer credential. It carries **exactly** `verify:read` and can only reach `GET /ledger/verify` and `GET /anchors/verify`. It cannot read `/ledger`, `/approvals`, `/connections`, `/mission-control/state` or `/runs/*`, and it cannot call any POST route. It must be distinct from the Brain, Approver, Executor and legacy tokens. The Brain, Approver and Executor tokens also carry `verify:read` so their existing internal verification calls keep working; that scope alone never exposes ledger contents.

`AEGIS_COMPANION_ORIGINS` is a comma-separated list of **exact** extension origins (for example `chrome-extension://<id>,moz-extension://<uuid>`). Guardian emits CORS headers only on the two verify paths and only when `Origin` exactly matches one of those entries: `Access-Control-Allow-Origin: <origin>`, `Vary: Origin`, `Access-Control-Allow-Methods: GET, OPTIONS`, `Access-Control-Allow-Headers: Authorization` and `Access-Control-Max-Age: 600`. `OPTIONS` preflight returns `204` before any auth check; non-verify paths and non-allowlisted origins get `403` with no CORS headers. No wildcard origins are supported.

Identity mode is unchanged for the companion token: it still requires a matching client certificate. Browsers cannot present an mTLS client certificate, so a deployed direct-verify path needs a gateway (for example Caddy) holding the companion client certificate and presenting it to Guardian. Local development uses `AEGIS_AUTH_MODE=dev` for the direct verify path. Startup validation requires `AEGIS_COMPANION_IDENTITY` in identity mode just as it does for the other role tokens.

## Implemented modules

| Module | Role |
|---|---|
| `guardian/config.py` | env-driven config: master key, scoped bearer tokens, provider/policy/autonomy paths |
| `guardian/store.py` | SQLite: missions, intents, runs, steps, approvals, capabilities, outcomes, ledger |
| `guardian/risk.py` | Guardian-side risk classifier — the Brain cannot downgrade risk |
| `guardian/missions.py` | DAG validation with cycle detection |
| `guardian/providers/` | the only executor registry: Composio, MCP, skill, HTTP and deterministic mock adapters |
| `guardian/policy.py` | per-tool ceilings compiled into signed attenuation caveats |
| `guardian/autonomy.py` | Wilson lower bound over outcomes; earned, revocable auto-allow |
| `guardian/service.py` | `GuardianApp` core, scoped auth and stdlib HTTP handler |
| `server.py` | entry point |

Provider configuration is opt-in via `AEGIS_PROVIDERS_JSON`:

```json
{
  "providers": [
    {
      "id": "composio",
      "type": "composio",
      "base_url": "https://api.composio.dev",
      "api_key_env": "AEGIS_COMPOSIO_API_KEY",
      "allow_private": false
    }
  ]
}
```

`AEGIS_POLICY_JSON` sets ceilings (`max_amount`, `target_domain`, `require_quorum`) per tool. `AEGIS_AUTONOMY_JSON` sets `min_samples`, `wilson_z`, `min_lower_bound` and `max_auto_risk`.

## HTTP API

| Method | Path | Required scope | Purpose |
|---|---|---|---|
| GET | `/healthz` | `read` | liveness |
| POST | `/intents/compile` | `intent:write` | validate proposal, assign risk, hash intent, open a run |
| POST | `/approvals` | `approval:write` | human approve/decline → issue capability on approval |
| POST | `/capabilities/verify` | `read` | verify signature + caveats + expiry |
| POST | `/execute` | `execution:write` | verify → quorum/approval → consume nonce → execute → ledger |
| GET | `/ledger` | `read` | inspect the hash chain |
| GET | `/ledger/verify` | `verify:read` | recompute the hash chain without ledger contents |
| GET | `/anchors/verify` | `verify:read` | verify the anchor chain without ledger contents |
| GET | `/runs/{id}` | `read` | run + step state machine |
| GET/POST | `/missions` | `read` / `intent:write` | DAG-backed mission definitions |
| GET | `/providers`, `/providers/{id}/tools` | `read` | dynamic provider/tool discovery |
| POST | `/providers/{id}/authorize` | `provider:auth` | Guardian-created provider Connect Link |
| POST | `/revocations/capability` | `revocation:write` | denylist a capability before its nonce is claimed |
| POST | `/revocations/approval` | `revocation:write` | cancel a pending approval (`cancelled` decision) |
| POST | `/revocations/autonomy` | `revocation:write` | timestamped autonomy reset; outcomes are retained |
| POST | `/connections/sync` | `provider:auth` | verify and register exactly one active account |
| POST | `/connections/revoke` | `revocation:write` | verify, revoke and delete one connected account |
| GET | `/connections?agent_id=...` | `read` | registered connections (no credentials) |
| GET | `/autonomy/{agent}/{tool}` | `read` | earned-autonomy status and Wilson bound |
| POST | `/attest`, `/attest/verify` | `read` | Guardian-signed memory attestations |

A Brain token has `read`, `intent:write`, `execution:write`, `provider:auth`, `revocation:write` and `verify:read` — never `approval:write`. Approver and executor tokens also carry `verify:read` but do **not** have `revocation:write`. `node scripts/e2e-phase1.mjs` proves that a Brain self-approval returns `403 insufficient_scope`.

Revocation custody: Guardian verifies a Composio connected account (user id + toolkit slug) before storing it, requires exactly one verified active match to auto-register, and re-verifies the account against both its own table and the provider before any revoke/DELETE. Revocation evidence is a signed ledger kind `revocation` (no replay steps); capability revocation denies execution before nonce consumption, approval cancellation is durable, and an autonomy reset starts a new outcome window without deleting history.

## Trust properties

1. `compile` classifies risk itself, ignoring any downgrade hint from the caller.
2. No capability is issued for `medium`+ without an explicit approval record.
3. `execute` verifies the capability and the exact canonical intent hash **before** consuming the nonce or touching a provider.
4. Nonce consumption is atomic (`BEGIN IMMEDIATE`), so replay is impossible.
5. `max_amount`, `target_domain` and `require_quorum` are enforced; quorum requires distinct approvers.
6. Auto-allow is earned from observed outcomes via a Wilson lower bound and can revoke after failures.
7. Every decision, denial and execution is appended to the Merkle ledger.
8. A real Composio/MCP/HTTP adapter makes real network calls from the Guardian; the credential never crosses to the Brain. Local skills run from a trusted manifest with a scrubbed environment and timeout.
