# AEGISCLAW — Product Requirements Document (PRD)

**Document date:** 2026-11-25 (research access: 2026-11-24)
**Product:** AEGISCLAW by I2sltd.tech
**Creator / Programmer:** David Akpoviroro Oke — *MrIridescent (The Creative Renaissance Man)* — CEO i2sltd.tech
**Comparator baseline:** TrustClaw (upstream). Comparator labels are intentional.

---

## 1. Problem statement

An AI agent that can call external tools inherits the authority of the human who runs it, but its inputs are untrusted. Indirect prompt injection, confused-deputy behavior, replayed approvals, credential exfiltration and ledger tampering are realistic classes of failure. A chat interface is not a security boundary.

AEGISCLAW addresses this by **separating authority from execution**: a Guardian process owns credentials, signing, policy, approval state, provider adapters and the ledger; a Brain process proposes intents and presents a read-only view. The browser companion is a trust HUD with no decision authority.

This PRD describes the release that is actually present in the repository. It is not a claim of a formal audit, prompt-injection immunity, or a live production deployment.

---

## 2. Goals

- **G1 — Single-use, hash-bound authority.** No tool call executes without a capability bound to an exact canonical intent and consumed once.
- **G2 — Least privilege by role.** Tokens carry explicit scopes; the Brain never holds provider credentials or approval authority.
- **G3 — Verifiable history.** Every decision and execution is appended to a hash-chained ledger that can be verified and optionally anchored.
- **G4 — Fail-closed production identity.** Identity mode binds token to mTLS client identity, rejects legacy all-scope tokens, and disables deterministic local tools by default.
- **G5 — Read-only companion.** The browser sees trust signals and can send a page to chat; it cannot approve, decline, execute or revoke.
- **G6 — Reproducible proof.** Contract tests, cross-language vectors, e2e flows and an injection corpus run from one command.

## 3. Non-goals

- Formal audit, certification, penetration test, or prompt-injection immunity.
- Public/Vercel deployment, browser-store submission, paying customers, SLA.
- OIDC identity source (explicitly rejected in this release).
- Browser-held mTLS client certificates (technically impossible; Caddy gateway holds the cert).
- Guaranteed upstream OAuth grant revocation (toolkit-dependent).
- Independent public transparency-log anchoring by default.
- Live provider credentials in the Brain process.

---

## 4. Personas

| Persona | Needs | Authority |
|---|---|---|
| Guardian operator | Configure providers, policy, identity, anchoring, backups | Full Guardian config; master key; never uses all-scope token in identity mode |
| Approver | Review intents and decide | `read`, `approval:write`, `verify:read` + approver client cert |
| Brain user | Chat, discover tools, request actions | Brain session; `read`, `intent:write`, `execution:write`, `provider:auth`, `revocation:write`, `verify:read` — **no** `approval:write` |
| Companion user | See ledger/HUD status, send page to chat | 7-day `trust:read` + `chat:write` Brain token; exact `verify:read` Guardian token |
| Adversary (model) | Attempt injection, spoofing, replay, exfiltration | No credentials; only influence over untrusted content |

---

## 5. Functional requirements

| ID | Requirement | Acceptance evidence |
|---|---|---|
| FR-01 | Canonicalize and validate intents with a fixed 12-field schema; reject extra/missing fields | `packages/intent-schema` Python + TS tests, frozen vectors, `scripts/check-vectors.mjs` |
| FR-02 | Issue HMAC-SHA256 capabilities bound to intent hash with 9 caveats; attenuation is restriction-only | `packages/trust-protocol` tests (14 Python + 6 TS) |
| FR-03 | Enforce single use via atomic nonce claim | Guardian `store.py` `BEGIN IMMEDIATE`; replay tests deny `already_consumed` |
| FR-04 | Guardian computes risk; caller hint can only escalate | `apps/guardian/guardian/risk.py`, violation test in `test_guardian.py` |
| FR-05 | Policy ceilings enforce `max_amount`, `target_domain`, `require_quorum` with distinct approvers | `policy.py` + `test_phase2.py` |
| FR-06 | High/critical actions require a signed approval; Brain cannot approve | Scope matrix tests; e2e "Brain token cannot approve" check |
| FR-07 | Payload swap after approval is denied via `identifier_mismatch` | e2e + TrustBench INJ-001 |
| FR-08 | Revocation of capability, approval, autonomy and connection | `test_phase6_revocation.py` (12 tests) |
| FR-09 | Hash-chained ledger with verification and failure reason codes | `trust_protocol` ledger tests; `/ledger/verify` |
| FR-10 | Optional file or HTTP anchoring with signed records; delivery failure is not masked | `test_phase4.py` (5 tests) |
| FR-11 | Earned autonomy via Wilson lower bound with reset window | `autonomy.py`, `test_phase2.py` |
| FR-12 | Real Composio adapter for discovery, connect link, execution, connection summary/revoke | `test_composio_v3.py`, `test_phase5_provider_auth.py`, `test_phase6_revocation.py` |
| FR-13 | Identity mode with mTLS, strict Bearer, exact scope+identity binding, no all-scope tokens | `test_phase7_identity.py` (12 tests) |
| FR-14 | Companion `verify:read` token limited to two verify routes with exact CORS | `test_phase8_companion.py` (11 tests) |
| FR-15 | Read-only MV3 companion with origin allowlist and secret redaction | 25 extension tests + manifest + boundary checks |
| FR-16 | Deterministic local tools off by default in identity mode | `apps/guardian/tests/test_prod_no_mock.py` (4 tests) |
| FR-17 | Multi-stage production image with no runtime secret placeholders | Docker build + runtime image env inspection |
| FR-18 | Single-VPS deploy validation with redacted output only | `deploy-check` / `deploy-prod-check` (11 CLI tests) |

---

## 6. Non-functional requirements

| ID | Requirement |
|---|---|
| NFR-01 | Guardian request body capped at 1,048,576 bytes |
| NFR-02 | Mission DAG capped at 40 nodes / 80 edges with cycle detection |
| NFR-03 | Default capability TTL 300s, max 900s |
| NFR-04 | Provider timeout 5s default (10s in `providers.json`) |
| NFR-05 | Certificates valid 825 days, RSA 3072 |
| NFR-06 | Exact-origin CORS; no wildcard, no credentials |
| NFR-07 | Runtime image contains only base Node env vars |
| NFR-08 | Signup closed by default in production compose; invite code required |
| NFR-09 | Rate-limit fail mode `closed` in production |
| NFR-10 | No secret values in logs, plans, docs or tests |

---

## 7. Trust-boundary requirements

1. Brain holds only `AEGIS_BRAIN_TOKEN`, `AEGIS_GUARDIAN_URL`, optional provider label, mTLS material and general app secrets. No provider credentials, no approver/executor/all-scope token, no signing key.
2. Approve/decline lives only in Guardian Mission Control. Brain can cancel a pending approval via `revocation:write`.
3. Companion is browser-side read-only; deployed verification goes through a Caddy gateway holding the companion client cert.
4. Provider adapters are the only code allowed to call external tools; credentials are resolved from the Guardian environment.
5. All Guardian routes enforce scope first, then identity binding in identity mode.

---

## 8. Release readiness status

| Area | Status | Evidence / caveat |
|---|---|---|
| Contract suite | Verified locally | `node scripts/test-all.mjs` passed all 14 steps on 2026-12-01 |
| Guardian | 80 unittest tests OK | Includes identity, companion, no-mock guard and SSRF hardening tests |
| Extension | 25 tests + manifest gates | Unpacked/temporary loading only |
| CLI | 11 tests | Redacted validation only; no cloud provisioning |
| TrustBench | 10/10 blocked; all five metrics pass | Local harness; no live provider calls |
| Docker | Build + runtime env verified | Locally built, not pushed or deployed |
| Compose | Both configs validated | Local validation only |
| Live deployment | **Not performed** | No VPS, no public DNS, no real vendor credentials |
| Real chat | **Blocked locally** | Gateway required billing verification; test-only stub used |
| Audit | **Not performed** | No formal audit or immunity claim |

---

## 9. Traceability (selected)

| Requirement | Implementation | Test |
|---|---|---|
| FR-01/02/03 | `packages/*`, `apps/guardian/guardian/store.py` | `check-vectors.mjs`, `test_protocol.py`, `test_guardian.py` |
| FR-04/05/11 | `guardian/risk.py`, `policy.py`, `autonomy.py` | `test_phase2.py` |
| FR-08 | `guardian/service.py` revocation routes | `test_phase6_revocation.py` |
| FR-13 | `guardian/config.py`, `guardian/service.py`, `server.py` | `test_phase7_identity.py` |
| FR-14 | `guardian/config.py` scope map + CORS | `test_phase8_companion.py` |
| FR-15 | `apps/extension/src/**` | `check-extension-boundary.mjs`, `check-manifest.mjs` |
| FR-16 | `guardian/config.py`, `providers/__init__.py` | `test_prod_no_mock.py` |
| FR-17/18 | `infra/Dockerfile.brain`, `apps/cli/src/cli.mjs` | Docker env inspection, `cli.test.mjs` |

---

## 10. Explicit out-of-scope for this release

OIDC identity; browser mTLS; formal audit; public deployment; browser-store submission; live vendor revocation guarantees; independent external anchoring; cert revocation; short-lived OIDC; automatic monitoring/alerting; emitting the three currently unused TrustBench metrics.

---

*Guardian-enforced agent governance. Built by David Akpoviroro Oke (MrIridescent), CEO i2sltd.tech.*
