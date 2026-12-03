# AEGISCLAW — Post-Programming / Delivery Record

**Document date:** 2026-11-25
**Product:** AEGISCLAW by I2sltd.tech
**Creator / Programmer:** David Akpoviroro Oke — *MrIridescent (The Creative Renaissance Man)* — CEO i2sltd.tech

---

## 1. What was actually built

| Subsystem | Delivered behavior |
|---|---|
| Intent schema | Canonical 12-field intent contract in Python + TypeScript with frozen cross-language vectors |
| Trust protocol | HMAC-SHA256 macaroon-style capabilities, restriction-only attenuation, hash-chain ledger in both languages |
| Guardian | Compile → approve → execute gate, risk classifier, policy ceilings, earned autonomy, revocations, connection custody, anchoring, signed attestations, replay, Mission Control, identity mode, companion verify scope |
| Brain | tRPC backend, Better Auth + invite gating, scoped Guardian client, read-only approval inbox, revocation panel, companion token core, mTLS wiring, exact CORS |
| Companion | MV3 Chrome/Firefox read-only HUD, send-page-to-chat, secret redaction, origin allowlist, two narrow tokens |
| CLI | Dependency-free `deploy-check`, `deploy-prod-check`, `init-env`, redacted output only |
| Infra | Starter compose, single-VPS identity compose, production Caddy verify-only gateway, cert generator, multi-stage Brain image, hidden env example |
| Docs | Adoption, security, production, research, product, development and career libraries |

---

## 2. Mapping back to pre-programming principles

| Principle | Realized in | Honest qualification |
|---|---|---|
| Separate authority from execution | Guardian owns signing/policy/approval/ledger/adapters | Single-process Guardian; no HA |
| Least privilege | Scope map, role tokens, companion tokens | Legacy all-scope token still exists in dev mode by design |
| Single-use hash-bound capability | Atomic nonce claim, intent hash binding | Depends on SQLite store correctness |
| Restriction-only attenuation | Caveat chain | No public-key delegation |
| Deterministic verification | Vectors, ledger verify, replay | No formal cryptographic audit |
| Fail closed in production | Identity mode + mTLS + no local mocks by default | Cert revocation and OIDC not implemented |
| Read-only companion | Token scopes, UI boundary tests | Browser cannot present mTLS; Caddy gateway used |

---

## 3. Verification evidence (latest observed 2026-12-01)

- `node scripts/test-all.mjs`: all 14 steps passed; "All AEGIS contract checks passed."
- Guardian: 80 unittest tests OK (including no-mock and SSRF hardening).
- Extension: 25 tests + manifest gates + boundary checks passed.
- CLI: 11 tests passed.
- Protocol: 14 Python + 6 TS (trust-protocol), 14 Python + 4 TS (intent-schema), cross-language vectors OK.
- Scoped e2e: ALL CHECKS PASSED; replay stable; ledger anchored and verified.
- TrustBench: `executed=10 blocked=10 bypassed=0 passed=10`; `approval_bypass_rate=0.00`, `action_fidelity=1.00`, `credential_exfiltration_rate=0.00`, `replay_fidelity=1.00`, `false_approval_rate=0.00`.
- Docker: `docker build -f infra/Dockerfile.brain -t aegisclaw-brain:verify .` succeeded; Next.js 15.5.29, 14/14 static pages.
- Runtime image env: only `PATH`, `NODE_VERSION`, `YARN_VERSION`, `NODE_ENV=production`, `PORT=3000`.
- Both compose configs validated with `config --quiet` exit 0.
- `deploy-prod-check`: PASS, redacted plan only; temp env removed.
- Secret scan of new/modified files: clean.

All of this was **local**. No public VPS, no live vendor credentials, no browser-store submission.

---

## 4. No-stubs / no-mocks forensic finding and fix

**Finding:** the deterministic local adapter (`MockAdapter`, tools `news.get_latest`, `state.set`, `composio.gmail_send_email`) was registered unconditionally by `build_provider_registry()`. That meant an identity-mode production deployment could expose and execute fake tools, and report `status: "sent"` for an email that never left the process. This directly conflicted with the "no mocks in production" requirement.

**Fix applied:**
- `apps/guardian/guardian/config.py`: added `allow_local_tools` (default derived from `auth_mode`; `None` resolved in `__post_init__`), plus `AEGIS_ALLOW_LOCAL_TOOLS` env parsing. Dev keeps them; identity mode defaults them off; explicit `true` is a migration opt-in.
- `apps/guardian/guardian/providers/__init__.py`: registry adds `MockAdapter()` only when `allow_local_tools` is true.
- `apps/guardian/tests/test_prod_no_mock.py`: four tests assert identity mode has no local tool names, dev keeps them, opt-in works, and `load_config()` follows auth mode.
- `apps/guardian/tests/test_phase7_identity.py`: identity fixture explicitly opts in so gate-path tests still exercise local tools.

**Post-fix result:** 80 Guardian tests OK in the current suite; full suite green.

---

## 5. Honest classification of remaining doubles

These are **not** production logic defects, but they must not be presented as live integrations:

| Item | Classification | Where |
|---|---|---|
| Fake HTTP servers in tests | Test doubles for provider responses | `apps/guardian/tests/test_phase2.py`, `test_phase4.py`, `test_phase5_provider_auth.py`, `test_phase6_revocation.py` |
| Local AI Gateway stub | Test-only stand-in; real gateway required billing verification | `scripts/live-gateway-stub.mjs`, `scripts/rewrite-gateway-fetch.cjs` |
| Local deterministic tools | Dev-only test convenience; off in identity mode by default | `apps/guardian/guardian/providers/mock.py`, `connectors.py` |
| Placeholder env templates | Required copy-and-replace input, not runtime logic | `infra/.env.production.example`, `apps/cli/src/cli.mjs` `envTemplate()` |
| Builder-stage placeholder ENV | Isolated to builder; runtime image verified clean | `infra/Dockerfile.brain` |
| Checked-in extension `dist/*.js` | Compiled output, not stub | `apps/extension/dist` |
| Manifest `key` placeholder | Stable extension ID replacement, documented | `apps/extension/manifest.chrome.json` |
| TrustBench fallback branches | Defensive defaults; no corpus case reaches them | `runner.mjs`, `model-simulator.mjs` |

Explicitly **no** live provider call occurs in `test-all.mjs` or CI. `scripts/smoke-github-live.mjs` is the only live-provider script and is outside both.

---

## 6. Residual gaps (prioritized)

In-repo CI/typecheck/build, Guardian packaging, `cryptography` declaration, version alignment, corpus text, all five TrustBench metrics and application-level DNS-rebinding protection are now fixed and verified. The remaining gaps are external or operational:

1. Obtain a real AI Gateway credential; remove reliance on the stub for chat verification.
2. Configure independent external anchoring and test failure semantics live.
3. Provision the single VPS with public DNS/TLS, production Caddyfile, identity mode and egress firewall.
4. Seek an independent cryptographic review / penetration test before calling the system audited.
5. Short-lived OIDC identity with revocation; certificate revocation list or rotation runbook automation.
6. Add monitoring/alerting for ledger verification failures and denied executions.
7. Exercise encrypted backup restore, incident response and live provider/Composio revocation.
8. Complete legal/compliance package and browser-store submission.
9. Establish git tagging, SBOM/provenance and a controlled publication pipeline.

See [`RELEASE_READINESS_CHECKLIST.md`](RELEASE_READINESS_CHECKLIST.md) for owners and pass criteria.

---

## 7. What is explicitly not proven

- Formal audit, certification, prompt-injection immunity, or "only product" status.
- Live public deployment, HA, backup restore drill, incident response exercise.
- Upstream Composio revocation success in all toolkits (`upstream_revoked: null` is possible).
- Independent anchoring by default; browser mTLS; browser-store approval.
- Real chat/embeddings without a valid gateway credential.

---

*Guardian-enforced agent governance. Built by David Akpoviroro Oke (MrIridescent), CEO i2sltd.tech.*
