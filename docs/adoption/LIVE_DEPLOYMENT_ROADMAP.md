# AEGISCLAW live deployment & testing roadmap

Status: **2026-11-24**. This document describes what can actually be run today, what is opt-in, and what still has to be built before a production identity-bound deployment is honest.

## Short answer

- **Yes, you can test the whole product live locally today** in bearer mode: Brain on `3100`, Guardian on `8787`, real sign-in, chat to Guardian-gated GitHub reads, signed custody receipts, approval inbox, and revocation APIs.
- **Yes, you can test identity-bound auth live locally today** with self-signed certificates on separate ports. Guardian requires mTLS; the Brain presents a client certificate; negative cases are testable.
- **No, the current container topology is not a production identity-bound deployment.** Caddy terminates TLS and reverse-proxies plain HTTP to Guardian; it does not pass or verify client certificates. There is also no mandatory TLS terminator, no shared HA store, no external anchoring, and no formal audit.

Do not enable identity mode on an existing Guardian instance with the same DB without a backup. Use a separate DB and port for the first identity-mode run.

---

## 0. Non-negotiable rules

1. Never put `AEGIS_APPROVER_TOKEN`, `AEGIS_EXECUTOR_TOKEN`, `AEGIS_API_TOKEN`, or any provider credential in `apps/brain/.env.local`.
2. Never print secret values. Use `python -c "import secrets; print(secrets.token_urlsafe(32))"` to generate them and paste them only into env files.
3. Never commit `.env`, `.env.local`, certificates, or private keys.
4. Do not kill ports `3000` or `3001` — they are unrelated user processes.
5. Do not revoke a real Composio/GitHub connection during a live test. Use mocked tRPC responses for destructive UI paths.
6. Keep `providers.json` unchanged. Local live testing uses `providers.smoke.json` (21 GitHub read-like tools).
7. No commits, pushes, or GitHub write actions.

---

## 1. Preflight (both tracks)

From the repo root (`trustclaw-aegis`):

```powershell
node --version              # v26+ verified
python --version            # 3.14 verified
pnpm --version

pnpm --filter @aegis/brain typecheck
pnpm --filter @aegis/brain lint
node scripts/check-brain-boundary.mjs
node scripts/test-all.mjs
python -m unittest discover -s apps/guardian/tests -v
```

Required env inputs (fill in your own values):

| Location | Variable | Purpose |
|---|---|---|
| `apps/guardian/.env` | `AEGIS_MASTER_KEY_HEX`, three distinct role tokens, `AEGIS_COMPOSIO_API_KEY` | Guardian authority + credentials |
| `apps/brain/.env.local` | `DATABASE_URL`, `BETTER_AUTH_SECRET`, `AEGIS_GUARDIAN_URL`, `AEGIS_BRAIN_TOKEN`, `AI_GATEWAY_API_KEY` | Brain runtime |
| root env | `AEGIS_SMOKE_USER_ID` (optional) | Stable Composio user for smoke tooling |

Load Guardian env into the current shell with `. .\scripts\use-guardian-env.ps1`. Guardian does not auto-load `.env`.

Expected baseline: `58` Guardian tests, `test-all.mjs` green, boundary check green (284 files), TrustBench `10/10 blocked, 0 bypassed`.

---

## 2. Track A — live bearer-mode proof (works today)

Use this to demonstrate the product, not to claim identity binding.

### 2.1 Start Guardian in dev mode with read-only provider scope

```powershell
$env:AEGIS_HOST = '127.0.0.1'
$env:AEGIS_PORT = '8787'
$env:AEGIS_AUTH_MODE = 'dev'
$env:AEGIS_PROVIDERS_JSON = 'providers.smoke.json'
python apps/guardian/server.py
```

Expected: Guardian listens on `8787`, `composio_tool_count=21`. A GET to `/healthz` without a bearer token returns `401` — all routes require a token.

### 2.2 Start the Brain

```powershell
$env:PORT = '3100'
pnpm dev
```

### 2.3 Live checks

| Check | Where | Expected evidence |
|---|---|---|
| Sign-in / user creation | `http://127.0.0.1:3100/login` | Better Auth user created |
| Gated GitHub read | Dashboard chat: ask for the authenticated GitHub user | Tool call emits `GITHUB_GET_THE_AUTHENTICATED_USER` |
| Custody receipt | Same chat message | Guardian run id, intent hash, linked signed ledger seq/root, `VERIFICATION OK`, read-only replay |
| Approval inbox | `/dashboard/approvals` | Pending items filtered to the signed-in user; redacted targets; "DECIDE IN MISSION CONTROL"; cancel with confirmation |
| Revocation UI | Settings → "Custody & access" | Real enabled sections; sync/revoke mocked at tRPC boundary for the demo; ambiguous accounts require explicit choice |
| Ledger integrity | Guardian `/ledger/verify` with Brain token | `ok=true` after all new revocation ledger kinds |

Run the GitHub smoke harness separately with Guardian env loaded:

```powershell
. .\scripts\use-guardian-env.ps1
pnpm smoke:github
```

This performs a real read via Composio. No write actions.

### 2.4 Known limitation of Track A

These are bearer tokens. A stolen `AEGIS_BRAIN_TOKEN` is sufficient to call every Brain-scoped Guardian route from anywhere that can reach the service. Track A does **not** demonstrate identity binding.

---

## 3. Track B — live identity-bound proof (opt-in mTLS)

This proves that a stolen token alone fails. Use separate ports and a separate ledger.

### 3.1 Generate local certificates

Either use the OpenSSL commands in `apps/guardian/README.md` ("Identity-bound mode"), or save the self-contained generator in the appendix to a temp directory outside the repo and run it. You need:

- `ca.pem`, `ca.key`
- `server.pem`, `server.key` with SANs `DNS:localhost`, `IP:127.0.0.1`
- `brain.pem`, `brain.key` with URI SAN `spiffe://aegisclaw/brain` and EKU `clientAuth`
- `approver.pem` / `executor.pem` if you want to exercise those roles

Keep the private keys outside the repo. Do not reuse the test-fixture certificates committed anywhere.

### 3.2 Start a second Guardian in identity mode

```powershell
$env:AEGIS_HOST = '127.0.0.1'
$env:AEGIS_PORT = '8788'
$env:AEGIS_DB_PATH = '.tmp-identity/guardian.db'
$env:AEGIS_AUTH_MODE = 'identity'
$env:AEGIS_IDENTITY_SOURCE = 'mtls'
$env:AEGIS_TLS_CERT = '<temp-cert-dir>\server.pem'
$env:AEGIS_TLS_KEY  = '<temp-cert-dir>\server.key'
$env:AEGIS_TLS_CA   = '<temp-cert-dir>\ca.pem'
$env:AEGIS_BRAIN_IDENTITY = 'spiffe://aegisclaw/brain'
$env:AEGIS_APPROVER_IDENTITY = 'spiffe://aegisclaw/approver'
$env:AEGIS_EXECUTOR_IDENTITY = 'spiffe://aegisclaw/executor'
$env:AEGIS_API_TOKEN = ''      # or unset; identity mode rejects it
$env:AEGIS_PROVIDERS_JSON = 'providers.smoke.json'
python apps/guardian/server.py
```

Startup is fail-closed. It exits before binding if the identity source is not `mtls`, TLS paths are missing, any role identity is empty, or a legacy all-scope token is configured.

### 3.3 Point a second Brain at it

In `apps/brain/.env.local` for this run (restore afterwards):

```text
AEGIS_GUARDIAN_URL=https://127.0.0.1:8788
AEGIS_GUARDIAN_IDENTITY=spiffe://aegisclaw/brain
AEGIS_GUARDIAN_TLS_CERT=<temp-cert-dir>/brain.pem
AEGIS_GUARDIAN_TLS_KEY=<temp-cert-dir>/brain.key
AEGIS_GUARDIAN_TLS_CA=<temp-cert-dir>/ca.pem
```

All four identity variables are required together; a partial set fails env validation at startup. Cert/key/ca accept PEM content or file paths. No approver/executor identity material belongs here.

```powershell
$env:PORT = '3101'
pnpm dev
```

### 3.4 Identity-mode acceptance tests

| Test | How | Expected |
|---|---|---|
| Correct Brain cert + token | Load `/dashboard`, run a gated tool | Works; receipt renders |
| Token only, no client cert | `curl --cacert ca.pem https://127.0.0.1:8787/healthz -H "Authorization: Bearer <brain-token>"` | TLS handshake fails |
| Wrong client cert | Present approver cert with Brain token | `403 identity_mismatch` |
| No `Bearer` prefix | Send raw token value in `Authorization` | `401 unauthorized` |
| Missing identity assertion | Valid token, no cert SAN | `401 identity_required` |
| Scope still enforced | Brain token `POST /approvals` | `403 insufficient_scope` |
| Legacy token | Try to start Guardian with `AEGIS_API_TOKEN` set | Startup rejection |
| Ledger after all of the above | `/ledger/verify` | `ok=true` |

The automated equivalents already exist in `apps/guardian/tests/test_phase7_identity.py` (11 tests, real HTTPS/mTLS round trips) and in the Brain identity smoke checks. A local HTTPS smoke test was run on a separate port against generated certs; it covered correct cert, wrong cert, missing cert, scope denial, and `http://` rejection.

### 3.5 Mission Control caveat

Guardian's `/ui` approver flow pastes a token at runtime. In identity mode the browser also needs a client certificate signed by `AEGIS_TLS_CA` (import `approver.pem` + key into the browser), and `AEGIS_APPROVER_IDENTITY` must match that cert's SAN. The **static shell** loads with a valid configured client certificate without a navigation-time Bearer header; all data reads and decisions still require the scoped token bound to that certificate. See [`PRODUCTION_DEPLOYMENT.md`](PRODUCTION_DEPLOYMENT.md) for the deployed approver tunnel.

---

## 4. What is required to actually deploy this

The current compose stack is a starter, not a production identity-bound deployment.

| Gap | Current state | Required work | Done when |
|---|---|---|---|
| TLS / mTLS path | Caddy terminates public TLS and `reverse_proxy`es plain HTTP to `guardian:8787`; no client cert verification or identity forwarding | Either run Guardian identity mode with direct mTLS from the Brain (TCP reachability, no HTTP proxy in path), or teach Caddy to verify client certs and add a trusted-proxy identity mode to Guardian that only accepts identity headers from a pinned proxy peer | Stolen token cannot reach Guardian without a valid client cert in the deployed topology |
| Service auth | Identity mode is implemented and opt-in; local compose still starts in dev mode | Set `AEGIS_AUTH_MODE=identity` in the Guardian service, forward the identity env vars, mount certs read-only, and rotate the role tokens | Production Guardian refuses dev-mode requests |
| Identity lifetime | Static role tokens and long-lived certs | Short-lived certs or OIDC-issued identity tokens with rotation and revocation | Compromised identity material expires quickly |
| HA | SQLite single-writer, local DB volume | Shared transactional store and a multi-node-safe ledger/anchor writer | Two Guardian nodes operate concurrently without lock contention |
| Anchoring | Local anchor file/URL, key derived from master unless set | Separate anchor key, external notary/transparency log, independent monitor and divergence alerting | Rewriting DB + master key + local anchor is detected externally |
| Assurance | No formal audit | External cryptographic review of canonicalization, HMAC chain, attenuation, capability verification, ledger, anchors, providers | Published report with no unaddressed high findings |
| Proof kit | Tests exist, third-party demo kit does not | Secret canary, malicious-code, prompt-injection, admin non-viewability, fail-closed, policy-version demos | Third party runs each demo and sees expected deny + ledger evidence |

Do not claim production identity binding until the first two rows are complete.

---

## 5. Deployment sequence (recommended order)

1. **Local proof** — Track A, then Track B. Capture logs and ledger verification output as evidence.
2. **Deploy topology** — add a TLS terminator that preserves client identity, or expose Guardian directly over mTLS to the Brain only. Remove the public catch-all route from Caddy: today `handle { reverse_proxy guardian:8787 }` exposes the Guardian API at the domain root.
3. **Enable identity mode in staging** — new DB, rotated role tokens, fresh certs, all four Brain identity vars, then verify every row in §3.4 through the deployed path.
4. **Add HA store and external anchoring** — before any multi-node or high-value deployment.
5. **Ship the proof kit** — run it in staging and publish outputs.
6. **Commission the external audit** — last, once the deployed topology is stable; give the auditor the proof kit and the negative-case logs.

---

## 6. Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Guardian exits at startup in identity mode | Missing TLS paths, missing role identity, unsupported source, or legacy token set | Read the startup error (it never prints values); check `.env.example` identity section |
| Browser/Brain gets TLS error | Server cert SANs lack `127.0.0.1`/`localhost`, or client does not trust `ca.pem` | Regenerate certs with correct SANs; set `AEGIS_GUARDIAN_TLS_CA` |
| `403 identity_mismatch` | Cert SAN does not equal the token's configured identity | Check URI SAN (`spiffe://aegisclaw/brain`) and `AEGIS_BRAIN_IDENTITY` |
| `401 identity_required` | No client cert presented | Configure all four Brain identity vars; `AEGIS_GUARDIAN_URL` must be `https://` |
| `guardian_identity_requires_https` | Identity vars set with an `http://` Guardian URL | Switch to `https://127.0.0.1:8788` for the identity instance |
| Brain env startup error "all four or none" | Partial identity config | Set principal, cert, key and ca together, or none |
| Existing dev tests fail | An identity env leaked into the shell | Clear `AEGIS_GUARDIAN_IDENTITY` and `AEGIS_GUARDIAN_TLS_*`, restart dev processes |

---

## 7. Browser companion

The Chrome/Firefox companion is documented separately in `docs/adoption/BROWSER_COMPANION.md`.

- It is read-only: trust HUD plus send-page-to-chat. No approval, execution, revocation or provider authority in the browser.
- It uses two narrow credentials: a user-issued 7-day Brain companion token (`trust:read`, `chat:write`) and an operator-issued Guardian verify token (`verify:read`, exact extension origins only).
- Local proof runs against a dev-mode Guardian. For an identity-mode Guardian, use `infra/Caddyfile.companion` (`AEGIS_CADDY_CONFIG=./Caddyfile.companion` plus the gateway cert env vars), which presents a gateway client certificate and exposes only `/guardian/ledger/verify` and `/guardian/anchors/verify`. Brain and Guardian must both receive the same exact `AEGIS_COMPANION_ORIGINS` allowlist; CORS never grants credentials.
- Add the browser companion checks (`scripts/check-extension-boundary.mjs`, manifest check, extension tests) to the preflight list above; they are already part of `node scripts/test-all.mjs`.

## Appendix — local certificate generator

Save outside the repo as `make-dev-certs.py`; run with `python make-dev-certs.py <output-dir>`. Requires `cryptography` (already installed).

```python
import ipaddress
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.x509.oid import ExtendedKeyUsageOID, NameOID

root = Path(sys.argv[1])
root.mkdir(parents=True, exist_ok=True)


def write_cert(path, cert):
    path.write_bytes(cert.public_bytes(serialization.Encoding.PEM))


def write_key(path, key):
    path.write_bytes(key.private_bytes(
        serialization.Encoding.PEM,
        serialization.PrivateFormat.TraditionalOpenSSL,
        serialization.NoEncryption(),
    ))


def issue(name, issuer_cert, issuer_key, sans, eku, ca=False):
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    subject = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, name)])
    now = datetime.now(timezone.utc)
    builder = (
        x509.CertificateBuilder()
        .subject_name(subject)
        .issuer_name(issuer_cert.subject if issuer_cert else subject)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - timedelta(days=1))
        .not_valid_after(now + timedelta(days=7))
        .add_extension(x509.BasicConstraints(ca=ca, path_length=None), critical=True)
        .add_extension(x509.SubjectAlternativeName(sans), critical=False)
        .add_extension(x509.ExtendedKeyUsage(eku), critical=False)
    )
    signer = issuer_key or key
    return key, builder.sign(signer, hashes.SHA256())


ca_key, ca_cert = issue(
    "Aegis Local CA", None, None,
    [x509.DNSName("aegis-local-ca")], [], ca=True,
)
write_key(root / "ca.key", ca_key)
write_cert(root / "ca.pem", ca_cert)

server_key, server_cert = issue(
    "localhost", ca_cert, ca_key,
    [x509.DNSName("localhost"), x509.IPAddress(ipaddress.ip_address("127.0.0.1"))],
    [ExtendedKeyUsageOID.SERVER_AUTH],
)
write_key(root / "server.key", server_key)
write_cert(root / "server.pem", server_cert)

for role, identity in (
    ("brain", "spiffe://aegisclaw/brain"),
    ("approver", "spiffe://aegisclaw/approver"),
    ("executor", "spiffe://aegisclaw/executor"),
):
    key, cert = issue(
        f"aegis-{role}", ca_cert, ca_key,
        [x509.UniformResourceIdentifier(identity)],
        [ExtendedKeyUsageOID.CLIENT_AUTH],
    )
    write_key(root / f"{role}.key", key)
    write_cert(root / f"{role}.pem", cert)

print(f"certificates written to {root}")  # paths only; no key material
```
