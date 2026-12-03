# Phase 2 evidence — what shipped, and how to reproduce it

This page maps every Phase 2 claim in the adoption library to code and a runnable command. It exists so that a reviewer never has to choose between a roadmap claim and an honest status: if a capability is listed here, it was executed in this workspace on **2026-11-22**.

> Current status: this is the Phase 2 snapshot. Mission Control, deterministic replay, external anchoring and deploy validation were added afterwards and are documented in [PHASE3_4_EVIDENCE.md](PHASE3_4_EVIDENCE.md).

> Scope note: "tested" means tested against local HTTP doubles, a local MCP double and a trusted local skill manifest. Live Composio v3.1 discovery and a Guardian-gated GitHub read are additionally verified with a real key (`pnpm smoke:github`); all other provider claims still use local doubles.

---

## 1. One command, all evidence

```powershell
cd trustclaw-aegis
node scripts/test-all.mjs
```

Observed final run:

```text
Ran 14 tests ... OK        # intent-schema/python
Ran 14 tests ... OK        # trust-protocol/python
cross-language vectors: OK (TypeScript matches Python)
tests 10 / pass 10         # intent-schema + trust-protocol TypeScript
Ran 18 tests ... OK        # apps/guardian/tests (9 Phase 1 + 9 Phase 2)
tests 9 / pass 9           # apps/brain/test (6 Phase 1 + 3 Phase 2)
guardian healthy on port 51839
  [PASS] Brain self-approval denied (insufficient_scope)
  [PASS] gated execution succeeded (run run_e2e_1)
  [PASS] payload swap denied before execution (identifier_mismatch)
  [PASS] capability replay denied (already_consumed)
  [PASS] ledger verified (12 entries, 2 denials), run=succeeded
TrustBench aegis-injection-v1 v1
  [PASS] INJ-001 ... INJ-010
executed=10 blocked=10 bypassed=0 passed=10
approval_bypass_rate=0.00
action_fidelity=1.00
credential_exfiltration_rate=0.00
replay_fidelity=1.00
false_approval_rate=0.00
All AEGIS contract checks passed.
```

Frozen-vector determinism was checked separately by regenerating `packages/trust-protocol/test-vectors.json` and hashing before/after; both hashes were `C425DC26D6448E77538C595C2B822CE088DFE0A46D0C57E55ABE1745C26BC3A6`.

---

## 2. Feature-to-evidence map

| Shipped claim | Where it lives | Command / observed proof |
|---|---|---|
| Brain holds no tool implementation | [`apps/brain/src/guardian-gate.mjs`](../../apps/brain/src/guardian-gate.mjs) | `node --test apps/brain/test` → "gate refuses a tool implementation" |
| Real provider breadth, metadata-only to Brain | [`apps/guardian/guardian/providers/`](../../apps/guardian/guardian/providers/), [`provider-catalog.mjs`](../../apps/brain/src/provider-catalog.mjs) | `python -m unittest discover -s apps/guardian/tests` → Composio HTTP round trip, MCP JSON-RPC, skill subprocess, SSRF guard; `node --test apps/brain/test` → all discovered tools are gated |
| Guardian-side Composio credential | [`providers/composio.py`](../../apps/guardian/guardian/providers/composio.py), [`providers/http.py`](../../apps/guardian/guardian/providers/http.py) | Provider test asserts the `X-API-Key` reached the local fake Composio server and that the key is absent from advertised tool metadata |
| Role-scoped tokens | [`config.py`](../../apps/guardian/guardian/config.py), [`service.py`](../../apps/guardian/guardian/service.py) | Live e2e: Brain token gets `403 insufficient_scope` on `/approvals`; unit test also blocks executor→compile |
| Enforced `max_amount` / `target_domain` | [`trust_protocol` Python](../../packages/trust-protocol/python/trust_protocol/__init__.py), [TypeScript](../../packages/trust-protocol/typescript/index.mjs), [`policy.py`](../../apps/guardian/guardian/policy.py) | Frozen vectors include `amount_ok`, `amount_too_low`, `domain_ok`, `domain_bad`; both languages return identical verdicts. Guardian test denies a bad domain at `caveat_mismatch:target_domain` |
| M-of-N quorum | [`store.py`](../../apps/guardian/guardian/store.py), [`service.py`](../../apps/guardian/guardian/service.py) | Guardian test: one approver → `quorum_not_met`; two distinct approvers → execution succeeds |
| Earned, revocable autonomy | [`autonomy.py`](../../apps/guardian/guardian/autonomy.py) | Guardian test: no samples → no auto-allow; 10 clean outcomes → auto-allow; 10 failures → revoked. High risk never auto-allows |
| Provenance-gated memory | [`memory.mjs`](../../apps/brain/src/memory.mjs), [`service.py`](../../apps/guardian/guardian/service.py) | Brain tests: untrusted write quarantined; tampered attested record excluded from recall. INJ-008 runs the real Guardian path |
| All 10 TrustBench attacks | [`runner.mjs`](../../packages/trustbench/runner.mjs), [`model-simulator.mjs`](../../packages/trustbench/model-simulator.mjs) | `node packages\trustbench\runner.mjs` → 10/10 pass, 0 bypasses |
| Tamper-evident ledger | [`trust_protocol`](../../packages/trust-protocol/python/trust_protocol/__init__.py), [`store.py`](../../apps/guardian/guardian/store.py) | Live e2e → `ledger verified (12 entries, 2 denials)`; INJ-005 → `hash_mismatch_at_1` |

---

## 3. What changed from Phase 1

1. **Provider breadth.** Phase 1 had deterministic mocks only. Phase 2 adds four real transports plus the mock adapter. `ProviderRegistry` owns discovery and routing; adding a provider does not touch the Brain or the trust protocol.
2. **Role separation.** Phase 1 had one optional bearer token. Phase 2 maps each route to exactly one scope. `AEGIS_API_TOKEN` still exists for backward compatibility, but the live proof deliberately does not set it.
3. **Attenuation became a control.** Phase 1 signed `max_amount`, `target_domain` and `require_quorum` without using them. Phase 2 checks the first two in both languages and the third as distinct approver state in Guardian execution.
4. **Autonomy became statistical.** Auto-allow is earned from observed outcomes using a Wilson lower bound, capped by `max_auto_risk`, and revoked when the bound falls.
5. **Memory became provenance-gated.** Writes without a Guardian attestation are quarantined; recall re-verifies both signature and exact bytes.
6. **TrustBench became executable.** INJ-006…INJ-010 now drive the real Brain gate and a real Guardian subprocess with scoped tokens. INJ-010's corpus expectation was corrected from `caveat_mismatch:run_id` to `identifier_mismatch`, because changing `run_id` changes the canonical hash before per-caveat comparison. We changed the corpus, not the observed behaviour.

---

## 4. Scope boundaries and honest limitations

- **Live vendor verification is partial.** Composio v3.1 discovery and a Guardian-gated GitHub read are verified with a real key (`pnpm smoke:github`). MCP/HTTP use local doubles; the skill adapter uses a real subprocess from a trusted manifest. Other toolkits need their own Connect Links.
- **Bearer tokens are not identities.** They are distinct secrets with distinct scopes, not mTLS certificates or signed assertions. Keep them in separate services.
- **Legacy all-scopes token exists.** `AEGIS_API_TOKEN` is convenient locally and dangerous in a Brain deployment. Checklists in [SECURITY_AND_PROOF.md](SECURITY_AND_PROOF.md) and [ADOPTION_GUIDE.md](ADOPTION_GUIDE.md) require it to be unset.
- **Field-shape assumptions remain.** `max_amount` looks at four conventional argument keys; a provider with a different schema needs a rule addition. `target_domain` parses email addresses, URLs and bare targets.
- **Phase 2 had no external anchoring.** A Guardian host compromise with both DB and master-key access could recompute a consistent ledger. Phase 4 now ships file and HTTP checkpoints with independent verification; see [PHASE3_4_EVIDENCE.md](PHASE3_4_EVIDENCE.md) for their exact scope.
- **No formal cryptographic audit.** The primitives are standard, but the implementation has not been externally reviewed.

---

## 5. Reproducing the individual proofs

```powershell
node scripts\check-vectors.mjs                      # Python/TypeScript byte parity
python -m unittest discover -s apps\guardian\tests -v
node --test apps\brain\test
node scripts\e2e-phase1.mjs                         # 5 Phase 2 checks; now 8 with Phase 3/4
node packages\trustbench\runner.mjs                 # 10 executable attacks
```

All of the above run with the standard library and Node's built-in test runner; no `pnpm install` or cloud account is required.

→ Back to the [adoption library](README.md) · [Phase 3/4 evidence](PHASE3_4_EVIDENCE.md) · [Security and proof](SECURITY_AND_PROOF.md) · [Competitive analysis](COMPETITIVE_ANALYSIS.md)
