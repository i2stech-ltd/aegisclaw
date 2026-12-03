# AEGISCLAW — Simplified Step-by-Step Technical Manual

**Document date:** 2026-11-25
**Product:** AEGISCLAW by I2sltd.tech
**Creator / Programmer:** David Akpoviroro Oke — *MrIridescent (The Creative Renaissance Man)* — CEO i2sltd.tech
**Audience:** Operators and developers who want to understand and verify the system without guessing.

> **Plain-language summary:** The Brain is the conversational front end. The Guardian is the security authority. The Brain asks; the Guardian decides, signs, approves, executes and records. Your browser extension only watches and sends page text — it cannot decide anything.

---

## Step 1 — Understand the four moving parts

| Part | Runs where | Holds | Never holds |
|---|---|---|---|
| Brain | Next.js (Node) | `AEGIS_BRAIN_TOKEN`, `AEGIS_GUARDIAN_URL`, mTLS material, app secrets | Provider credentials, approver/executor/all-scope tokens, signing master key |
| Guardian | Python process | Master key, role tokens, policy, approval state, ledger, provider adapters | User chat sessions |
| Companion | Chrome/Firefox MV3 | Two narrow tokens in `browser.storage.local` | Approval/execution/revocation/provider authority |
| Caddy gateway | Public edge | Companion gateway client cert | Guardian admin paths (not publicly routed) |

---

## Step 2 — Prepare a local development environment

1. Install Node `>=22.12.0`, pnpm `10.28.2` (via corepack), Python `>=3.11` with `cryptography`, and Docker with Compose plugin.
2. From the repo root, install JS dependencies: `pnpm install`.
3. Create env files from the provided examples in `apps/brain`, `apps/guardian` and `infra`. Fill **names** with your own local values. Never commit them.
4. Decide an auth mode:
   - `dev` (default): tolerant dev behavior, deterministic local tools available, legacy token allowed.
   - `identity`: production contract — mTLS required, no legacy token, local tools off by default.

---

## Step 3 — Start the services

**Minimal local path (dev mode):**
1. Start Guardian: `python apps/guardian/server.py` (loads env you exported).
2. Start Brain: `pnpm dev --filter @aegis/brain` (or the repo's documented dev command).
3. Check Guardian: `GET http://127.0.0.1:8787/healthz` → `{"ok": true, "service": "guardian"}`.

**Production-shaped path:**
1. `python infra/generate-certs.py infra/certs`
2. `node apps/cli/index.mjs deploy-prod-check --env-file infra/.env.production`
3. `docker compose --env-file infra/.env.production -f infra/docker-compose.prod.yml up -d --build`

---

## Step 4 — Run the verification suite

From the repo root: `node scripts/test-all.mjs`.

It runs 13 steps in order: intent-schema Python tests, trust-protocol Python tests, frozen vector check, TypeScript protocol tests, Guardian Python tests, Brain boundary check, extension boundary check, extension manifest check, extension tests, Brain tests, CLI tests, scoped e2e, TrustBench.

Observed result on 2026-12-01: all 14 steps passed; Guardian suite 80 tests OK; e2e ALL CHECKS PASSED; TrustBench `executed=10 blocked=10 bypassed=0 passed=10` with all five defined metrics passing.

Additional checks that are not part of `test-all.mjs`: TypeScript typecheck/build, Docker image build, compose config validation, deploy-prod-check, secret scan.

---

## Step 5 — Compile an intent (propose, do not execute)

Guardian builds the canonical intent itself from your proposal. With a Brain-scoped bearer token:

```
POST /intents/compile
Authorization: Bearer <BRAIN_TOKEN>
Content-Type: application/json

{
  "run_id": "<unique-run-id>",
  "agent_id": "user-1",
  "tool": "<tool-name-from-discovery>",
  "action_class": "read",
  "args": {},
  "target": "example:resource"
}
```

What happens:
1. Guardian validates required fields and checks the tool exists in the provider registry.
2. It computes risk (caller hint can only escalate), clamps TTL, checks policy and issues a capability bound to `sha256(canonical(intent))`.
3. Low risk with policy permission may auto-allow. Otherwise run status becomes `awaiting_approval`.
4. No external tool is called at this stage.

In identity mode you must also present the correct client certificate, and the token's configured SPIFFE identity must match the certificate SAN.

---

## Step 6 — Approve (only in Guardian Mission Control)

```
POST /approvals
Authorization: Bearer <APPROVER_TOKEN>
{ "intent_hash": "<hash-from-compile>", "approved": true }
```

- Requires `approval:write`. The Brain token does **not** have it.
- Mission Control can be opened at `GET /ui` with a valid approver cert; the shell loads without a bearer token, but the data routes still need one.
- A Brain user can **cancel** a pending approval through `POST /revocations/approval`, but cannot approve it.

---

## Step 7 — Execute the capability once

```
POST /execute
Authorization: Bearer <BRAIN_TOKEN>
{ "capability": { ... }, "intent": { ... } }
```

Guardian checks in this order:
1. Capability signature + all nine caveats + expiry + attenuation constraints.
2. Intent revalidation and `identifier == intent_hash`.
3. Revocation denylist (before nonce claim).
4. Quorum with distinct approvers if required.
5. Approval state.
6. Atomic nonce claim — one use only.
7. Provider adapter call.

Failures are deliberate: `bad_signature`, `identifier_mismatch`, `revoked`, `insufficient_quorum`, `not_approved`, `already_consumed`. None of them call the provider.

---

## Step 8 — Verify the ledger and a run

```
GET /ledger/verify        with verify:read  -> { ok, reason, head, length }
GET /ledger               with read         -> entries + verification
GET /runs/<run_id>        with read         -> status, outcome, agent_id
GET /runs/<run_id>/replay with read         -> side-effect-free trace, executed:false
```

Anchor:
```
POST /ledger/anchor       with execution:write
GET /anchors/verify       with verify:read
```

If anchoring is configured but delivery fails, Guardian returns 502 and does **not** save a local-only anchor.

---

## Step 9 — Configure providers honestly

1. Real provider discovery/execution is configured through `AEGIS_PROVIDERS_JSON` (see `providers.json`). Guardian resolves API keys from its own environment.
2. Supported adapter types in the registry: `composio`, `http`, `mcp`, `skill`, plus deterministic local tools.
3. Local deterministic tools (`news.get_latest`, `state.set`, `composio.gmail_send_email`) exist so the gate path is testable offline.
   - Dev mode: on by default.
   - Identity mode: **off by default**. Only set `AEGIS_ALLOW_LOCAL_TOOLS=true` for a controlled migration, then remove it.
4. Only the Composio adapter implements connection custody (`authorize`, `list_connections`, `get_connection`, `revoke_connection`, `delete_connection`). Other adapters return explicit `authorization_unsupported:<id>` / `connections_unsupported:<id>` errors rather than pretending.
5. There is no dedicated GitHub adapter; GitHub is a Composio toolkit slug.

---

## Step 10 — Pair the browser companion

1. In Brain settings, create a companion token. It expires in 7 days and has exactly `trust:read` and `chat:write`. It is hashed in the Prisma `Verification` table and never mapped to `ctx.session`.
2. Create a Guardian verify token with exactly `verify:read`.
3. In extension options, set both base URLs and both tokens.
4. Add the exact extension origins to **four** places: Brain `AEGIS_COMPANION_ORIGINS`, Guardian `AEGIS_COMPANION_ORIGINS`, `manifest.chrome.json` host permissions, `manifest.firefox.json` host permissions.
5. The popup shows ledger status, pending decisions, a Mission Control link and *Send page to chat*. There are no approve/decline buttons.
6. Browser mTLS is impossible, so deployed verification uses Caddy with the companion gateway client cert and only two Guardian paths.

---

## Step 11 — Validate a production deployment

1. `node apps/cli/index.mjs init-env` → redacted template.
2. `deploy-prod-check --env-file <file>` → PASS with redacted plan; no cloud calls.
3. `docker compose ... config --quiet`.
4. Build the Brain image and inspect runtime env: only base Node vars should be present.
5. Confirm public routes: `/` → Brain; `/guardian/ledger/verify` and `/guardian/anchors/verify` → verify-only Guardian; everything else on the Guardian host is tunnel-only.
6. Bootstrap the first admin, then close signup.

---

## Step 12 — Troubleshoot

| Symptom | Meaning | Fix |
|---|---|---|
| `400 unknown_tool` | Tool not registered, or local tools disabled in identity mode | Check `AEGIS_PROVIDERS_JSON`; opt in only deliberately |
| `403 insufficient_scope` | Wrong role token | Use the correct scoped token |
| `401 identity_required` / `403 identity_mismatch` | Missing/wrong client cert | Present matching cert identity |
| `409 already_consumed` | Correct single-use enforcement | Recompile for a new action |
| `400 identifier_mismatch` | Payload changed after approval | Recompile and reapprove |
| `400 policy_max_amount_exceeded` | Amount above ceiling | Adjust policy or request |
| Companion CORS failure | Origin mismatch in one of four places | Align all four |
| Chat returns stubbed output | Real AI Gateway unavailable | Provide a valid gateway credential |

---

## Step 13 — Know what this manual does not prove

- No formal audit, no prompt-injection immunity.
- No live public deployment or browser-store submission.
- No live provider calls in the standard test suite; only `scripts/smoke-github-live.mjs` is live and is outside CI/`test-all`.
- Real AI Gateway was unavailable locally; chat/embeddings used a **test-only** stub.
- Default anchoring is a local volume, not independent external anchoring.
- No certificate revocation, short-lived OIDC, or automatic monitoring/alerting.

---

*Guardian-enforced agent governance. Built by David Akpoviroro Oke (MrIridescent), CEO i2sltd.tech.*
