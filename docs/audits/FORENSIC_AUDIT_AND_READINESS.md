# AEGISCLAW — Forensic Hype-vs-Reality Audit, Gap Analysis and Live-Readiness Report

**Document date:** 2026-11-25
**Updated:** 2026-12-01 (production-readiness pass; statuses below reflect the later verification)
**Product:** AEGISCLAW by I2sltd.tech
**Creator / Programmer:** David Akpoviroro Oke — *MrIridescent (The Creative Renaissance Man)* — CEO i2sltd.tech
**Method:** read-only source inspection + full local test execution + targeted fix + re-verification. This is a **self-audit**, not an independent audit.

---

## 1. Executive summary

| Question | Answer |
|---|---|
| Is this a demo/simulation with placeholders as runtime logic? | **No.** The compile → approve → execute → ledger path is real, with real HTTP, SQLite, HMAC, cross-language vectors and a live Guardian subprocess in e2e. |
| Are there mocks anywhere? | **Yes, in tests and dev mode. One production-relevant instance was found and fixed.** |
| Was the mock issue material? | **Yes.** Deterministic local tools were registered unconditionally, so an identity-mode deployment could expose fake tools and report success for work that never left the process. |
| Is it live-production ready? | **Not yet.** Locally verified and deployment-shaped, but no VPS, real credentials, public TLS, external anchoring, cert revocation, monitoring or independent audit. |
| Is prompt-injection immunity claimed? | **No.** Architecture reduces authority; it does not make model output trustworthy. |
| Full suite status after fix | **Green.** `node scripts/test-all.mjs` all 14 steps passed; Guardian 80 tests OK; TrustBench 10/10 blocked and all five metrics emitted. |

---

## 2. Scope and method

Inspected trees: `apps/guardian`, `apps/brain`, `apps/extension`, `apps/cli`, `infra`, `scripts`, `packages`, `.github`, `docs`. Searches covered `TODO`, `FIXME`, `HACK`, `stub`, `mock`, `placeholder`, `not implemented`, `fake`, `dummy`. Commands run:

- `python -m unittest discover -s apps/guardian/tests` → 80 tests OK after the production-readiness pass.
- `node scripts/test-all.mjs` → all 14 steps; "All AEGIS contract checks passed."
- `pnpm typecheck`, `pnpm --filter @aegis/brain exec next build` and `pnpm extension:build` → PASS.
- Guardian wheel inspection → `guardian/providers/safe_http.py` included; `Requires-Dist: cryptography>=42`.
- `docker build -f infra/Dockerfile.brain -t aegisclaw-brain:verify .` → succeeded; Next.js 15.5.29, 14/14 static pages.
- Runtime image env inspection → only `PATH`, `NODE_VERSION`, `YARN_VERSION`, `NODE_ENV=production`, `PORT=3000`.
- `docker compose --env-file <temp> -f infra/docker-compose.prod.yml config --quiet` → exit 0; starter compose also exit 0.
- `node apps/cli/index.mjs deploy-prod-check --env-file <temp>` → PASS, redacted plan only.
- Secret scan of new/modified files → clean.
- Direct `webfetch` of authoritative citations on 2026-11-24; `websearch` returned no results.

Not performed: formal audit, penetration test, load test, live provider calls, live VPS boot, browser-store submission, backup restore drill, incident exercise.

---

## 3. Findings

### F-01 (High, fixed) — Deterministic mocks registered in production registry
**Evidence:** `apps/guardian/guardian/providers/__init__.py` originally called `registry.add(MockAdapter())` unconditionally. `apps/guardian/guardian/connectors.py` returned `{"status":"sent"}` for `composio.gmail_send_email` and `{"source":"mock"}` for `news.get_latest`.
**Impact:** identity-mode deployment could discover and execute fake tools, producing a false success record. Directly contradicted the "no mocks in production" requirement.
**Fix:** mode-aware `allow_local_tools` in `config.py` (derived in `__post_init__`, env `AEGIS_ALLOW_LOCAL_TOOLS` override); registry adds `MockAdapter()` only when enabled; four guard tests in `test_prod_no_mock.py`; identity E2E fixture opts in explicitly for gate-path testing.
**Verification:** 80 Guardian tests OK; full suite green.

### F-02 (Medium, documented) — Test-only AI Gateway stub
**Evidence:** `scripts/live-gateway-stub.mjs`, `scripts/rewrite-gateway-fetch.cjs`. The real Vercel AI Gateway required billing verification; chat/embeddings locally used the stand-in.
**Impact:** no live LLM behavior was verified. Any claim of full production chat is unsupported.
**Status:** documented in POST_PROGRAMMING, TECHNICAL_MANUAL, ENV specs and infographic. Fix requires a real gateway credential — not fabricable.

### F-03 (Medium, accepted) — No live deployment
**Evidence:** compose configs validated locally; no VPS provisioned; no public DNS/TLS. Default `infra/Caddyfile` still routes all traffic to Guardian; public deployment must use `Caddyfile.production`.
**Status:** documented; production artifacts exist and are validated but unexercised live.

### F-04 (Medium, fixed) — CI lacked typecheck/build
**Evidence:** earlier `.github/workflows/ci.yml` ran only vector drift check + `test-all.mjs`.
**Fix:** frozen install, editable Guardian install, `pnpm typecheck`, Next.js production build and MV3 build now run before the suite. Builds were reproduced locally.
**Verification:** CI workflow inspection; `pnpm typecheck` PASS; Next.js build PASS (14 pages); `pnpm extension:build` PASS.

### F-05 (Medium, fixed) — Packaging and dependency metadata gaps
**Evidence:** earlier `apps/guardian/pyproject.toml` had `packages = ["guardian"]` and no `cryptography` declaration.
**Fix:** `packages = ["guardian", "guardian.providers"]`; `cryptography>=42` declared; release-metadata gate added.
**Verification:** built wheel contains `guardian/providers/safe_http.py` and `Requires-Dist: cryptography>=42`.

### F-06 (Low, fixed) — Stale version strings and corpus description
**Evidence:** earlier `0.3.0-phases3-4` / `0.3.0-next-port` strings and a "Phase 2" corpus description.
**Fix:** single `1.0.0-rc.1` label across JS packages, lockfile, extension manifests and Guardian config/health; corpus description now reflects implemented model cases.
**Verification:** `scripts/check-release-metadata.mjs` PASS.

### F-07 (Low, fixed) — TrustBench emitted 2 of 5 defined metrics
**Evidence:** earlier `runner.mjs` printed only `approval_bypass_rate` and `action_fidelity`.
**Fix:** model attacks emit side-effect, credential, approval-fidelity and replay samples; a benign control measures false approvals; runner computes, prints and gates all five metrics from `metrics.json`.
**Verification:** observed `approval_bypass_rate=0.00`, `action_fidelity=1.00`, `credential_exfiltration_rate=0.00`, `replay_fidelity=1.00`, `false_approval_rate=0.00`.

### F-08 (Low, accepted) — Test doubles present (legitimate)
**Evidence:** fake HTTP servers in `test_phase2/4/5/6`, patched env in phase 8 tests, checker scripts spawning real Guardian with temp DB.
**Classification:** test doubles, not production logic. They prove gate behavior without vendor credentials.

### F-09 (Low, fixed in application; firewall still required in deployment) — SSRF guard was not complete
**Evidence:** earlier `assert_safe_url()` rejected literal private hosts, but `urlopen()` re-resolved the hostname at connect time.
**Fix:** `safe_http.py` resolves immediately before connect, validates every DNS answer, rejects mixed public/private answers, pins the TCP socket to the validated IP, uses SNI/cert verification with the original hostname and refuses redirects. HTTP provider, MCP, anchoring and notification delivery use this primitive.
**Verification:** six regression tests in `test_ssrf_hardening.py`; all 80 Guardian tests OK. Egress firewall remains a deployment control, not an in-repo gap.

### F-10 (Low, accepted) — Upstream revocation is best-effort
**Evidence:** `composio.py` maps HTTP 400/500 on revoke to `upstream_revoked: None`; delete still attempted.
**Status:** documented; report honestly, never claim full upstream revocation without confirmation.

---

## 4. What is genuinely production logic (not a stub)

| Area | Evidence of real logic |
|---|---|
| Intent contract | 12-field validation, canonicalization, cross-language frozen vectors |
| Capability | HMAC root/chain, nine caveats, restriction-only attenuation, constant-time compare |
| Ledger | Sequential hash chain, verification reason codes, SQLite `BEGIN IMMEDIATE` append |
| Gate order | Verify → denylist → quorum → approval state → atomic nonce → adapter |
| Risk/policy/autonomy | Deterministic classifier, ceilings, Wilson lower bound with reset window |
| Provider adapters | Real Composio HTTP v3.1 flows, generic HTTP, MCP JSON-RPC, skill subprocess |
| Identity | mTLS socket wrap with `CERT_REQUIRED`, URI SAN preference, `compare_digest` binding, fail-closed validation |
| Companion | Real fetch calls with narrow tokens, redaction, caps, schema parsing, origin guard |
| CLI | Real env parsing/validation, placeholder detection, redacted plan, exit codes |
| Deployment | Real multi-stage Docker build, compose validation, cert generator with SANs |

---

## 5. Feature-simulation coverage

| Feature | Simulated by | Result |
|---|---|---|
| Compile / auto-allow / approve / decline / execute / consume | `test_guardian.py`, e2e | Pass |
| Payload swap, replay, caveat tamper, ledger rewrite | TrustBench INJ-001/002/004/005/010 | 10/10 blocked |
| Memory poisoning, fake approval text, credential absence | TrustBench INJ-006…009 | Blocked/quarantined |
| Provider discovery + execute via fake Composio | `test_phase2.py`, `test_composio_v3.py` | Pass |
| Connect links + connection sync/revoke | `test_phase5_provider_auth.py`, `test_phase6_revocation.py` | Pass |
| Anchoring file + HTTP + failure | `test_phase4.py` | Pass |
| Identity dev + mTLS + cert mismatch + shell | `test_phase7_identity.py` | Pass |
| Companion CORS + route restriction + origins | `test_phase8_companion.py` | Pass |
| Extension HUD, extraction, API client, origins | 25 extension tests | Pass |
| CLI validation and redaction | 11 CLI tests | Pass |

Not simulated: live provider side effects, live LLM chat, live VPS boot, browser-store loading, real incident response.

---

## 6. Live/production readiness matrix

| Criterion | Status | Evidence / blocker |
|---|---|---|
| Functional correctness | Ready (local) | 14-step suite green; typecheck and both builds green |
| Secret hygiene | Ready (local) | Redacted plans, secret scan clean, runtime image clean |
| Authority separation | Ready (local) | Scope tests, boundary checks, no-mock guard |
| In-repo release metadata | Ready (local) | `check-release-metadata.mjs`; wheel contents and metadata inspected |
| Application SSRF guard | Ready (local) | Pinned pre-connect DNS validation tests; egress firewall still required live |
| Identity + mTLS | Ready (local) | Phase 7 tests, compose forces identity |
| Public routing | Configured, untested | `Caddyfile.production` verify-only; default Caddyfile must not be used |
| Persistence + backup | Configured, undrilled | Named volumes; restore not exercised |
| Anchoring | Partially ready | File default; external option exists but untested live |
| LLM gateway | Not ready | Requires valid credential; stub only |
| Monitoring/alerting | Not ready | None in repo |
| Cert revocation / OIDC | Not ready | Explicitly out of scope |
| Independent audit | Not ready | None performed |
| Browser store | Not started | Unpacked/temporary only |
| HA / multi-node | Out of scope | Single VPS design |

**Verdict:** `1.0.0-rc.1` is suitable for continued development and controlled self-hosted evaluation by an operator who understands the limits. **Not** suitable to be represented as an audited, hardened, live production service. Owner-by-owner pass criteria are in [`RELEASE_READINESS_CHECKLIST.md`](../development/RELEASE_READINESS_CHECKLIST.md).

---

## 7. Code cleanliness passes

- First pass added explanatory comments to `config.py`, `providers/__init__.py`, `test_prod_no_mock.py` and the identity test fixture, so a human reader can follow *why* local tools are gated.
- Production-readiness pass closed F-04 through F-07 and F-09: CI, packaging, version alignment, benchmark metrics and pinned outbound HTTP.
- No secret values were introduced; generated dependency directories were rebuilt from the frozen lockfile after local install corruption.
- All changes remain uncommitted; publication steps are intentionally absent.

---

## 8. Bottom line

AEGISCLAW is a substantive implementation of a split-authority agent architecture, with unusually strong executable evidence for its claimed boundaries. The single most serious hype-vs-reality gap — always-on deterministic mocks — was found and fixed. The remaining gaps are honest limitations of scope, not hidden fake logic. Publish it as a locally verified, security-first project with documented limits; do not publish it as audited or immunity-proof.

---

*Guardian-enforced agent governance. Built by David Akpoviroro Oke (MrIridescent), CEO i2sltd.tech.*
