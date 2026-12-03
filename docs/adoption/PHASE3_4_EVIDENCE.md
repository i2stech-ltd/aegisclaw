# Phase 3/4 evidence — Mission Control, replay, anchoring and deployment

This page is the current companion to [PHASE2_EVIDENCE.md](PHASE2_EVIDENCE.md). Phase 2 established the custody boundary; Phase 3/4 adds the operational surface that makes it usable: a live state view, deterministic replay, external ledger checkpoints, approval notifications, deployment validation and a reproducible benchmark report.

> Scope note: all claims below were executed in this workspace on **2026-11-22** with Python's standard library and Node's built-in test runner. The offline contract claims below used no vendor key or cloud account; live Composio discovery and a Guardian-gated GitHub read are documented separately in [SECURITY_AND_PROOF.md](SECURITY_AND_PROOF.md). External anchoring was exercised with a local file and a local HTTP capture server — not a production transparency service. The full TrustClaw Next.js app is now present in `apps/brain`; its provider-tool seam is gated, but building it requires `pnpm install` and is documented separately in [FULL_BRAIN_MERGE.md](FULL_BRAIN_MERGE.md).

---

## 1. One command, all evidence

```powershell
cd trustclaw-aegis
node scripts/test-all.mjs
```

Representative observed run (the e2e port, replay hash and anchor head vary per launch; the replay hash is identical on both calls within a run):

```text
$ python -m unittest discover -s packages/intent-schema/python/tests -v
Ran 14 tests ... OK

$ python -m unittest discover -s packages/trust-protocol/python/tests -v
Ran 14 tests ... OK

$ node scripts/check-vectors.mjs
cross-language vectors: OK (TypeScript matches Python)

$ node --test packages/intent-schema/typescript/test packages/trust-protocol/typescript/test
tests 10 / pass 10

$ python -m unittest discover -s apps/guardian/tests -v
Ran 28 tests in 10.891s
OK

$ node --test apps/brain/test
tests 9 / pass 9

$ node --test apps/cli/test
tests 4 / pass 4

$ node scripts/e2e-phase1.mjs
guardian healthy on port <ephemeral>
  [PASS] Brain self-approval denied (insufficient_scope)
  [PASS] gated execution succeeded (run run_e2e_1)
  [PASS] payload swap denied before execution (identifier_mismatch)
  [PASS] capability replay denied (already_consumed)
  [PASS] ledger verified (12 entries, 2 denials), run=succeeded
  [PASS] deterministic replay stable (<trace-hash>)
  [PASS] ledger anchored and verified (head <anchor-head>)
  [PASS] Mission Control state + UI served

Scoped end-to-end: ALL CHECKS PASSED

$ node packages/trustbench/runner.mjs
executed=10 blocked=10 bypassed=0 passed=10
approval_bypass_rate=0.00
action_fidelity=1.00
credential_exfiltration_rate=0.00
replay_fidelity=1.00
false_approval_rate=0.00

All AEGIS contract checks passed.
```

**Total: 79 unit tests + cross-language parity + 8 live e2e checks + 10 executable attacks.** Counts: 14 intent-schema Python, 14 trust-protocol Python, 10 TypeScript contract, 28 Guardian (9 Phase 1 + 9 Phase 2 + 5 Phase 3 + 5 Phase 4), 9 Brain, 4 CLI.

---

## 2. Feature-to-evidence map

| Shipped claim | Where it lives | Command / observed proof |
|---|---|---|
| Deterministic, side-effect-free replay | [`replay.py`](../../apps/guardian/guardian/replay.py), [`service.py`](../../apps/guardian/guardian/service.py) | `python -m unittest discover -s apps/guardian/tests -v` → stable `trace_hash`, unknown run, tampered ledger; live e2e → two identical replay hashes and `executed=false` |
| Mission DAG node → run linkage | [`store.py`](../../apps/guardian/guardian/store.py), [`service.py`](../../apps/guardian/guardian/service.py) | Guardian test → linked node shows its run and status; unknown node rejected at compile |
| Pending approvals and aggregated state | [`store.py`](../../apps/guardian/guardian/store.py), [`service.py`](../../apps/guardian/guardian/service.py) | `GET /approvals` and `GET /mission-control/state`; Guardian test → queued intent appears, then disappears after decision |
| Dependency-free Mission Control UI | [`ui.py`](../../apps/guardian/guardian/ui.py) | `GET /ui` served by Guardian; live e2e asserts HTML content-type and title. The page holds no token; the operator pastes a scoped bearer token at runtime |
| External anchoring, file and HTTP modes | [`anchoring.py`](../../apps/guardian/guardian/anchoring.py), [`store.py`](../../apps/guardian/guardian/store.py) | Guardian tests → file anchor survives appends and detects rewritten prefix; HTTP capture server receives the signed checkpoint; bad signature and disabled mode are rejected. Live e2e → `head_is_current=true` |
| Anchor chain verification | [`anchoring.py`](../../apps/guardian/guardian/anchoring.py) | `GET /anchors`, `GET /anchors/verify` → sequence, link and HMAC checks plus anchored-prefix comparison against current ledger |
| Guardian-side approval webhook | [`notifications.py`](../../apps/guardian/guardian/notifications.py), [`service.py`](../../apps/guardian/guardian/service.py) | Guardian test → local capture server receives `approval_required` with HMAC signature; `notify` step recorded; pending queue drains after approval |
| Role-scoped non-loopback guard | [`server.py`](../../apps/guardian/server.py) | Non-loopback bind refuses to start unless a scoped token is configured; no all-scopes token required |
| Deployment validator | [`cli.mjs`](../../apps/cli/src/cli.mjs), [`index.mjs`](../../apps/cli/index.mjs) | `node --test apps/cli/test` → 4 tests; `node apps/cli/index.mjs init-env`; `deploy-check` rejects legacy tokens, duplicate secrets, unsafe URLs, dual anchor modes and short keys; plan output is redacted |
| Container and reverse-proxy scaffolding | [`docker-compose.yml`](../../infra/docker-compose.yml), [`Caddyfile`](../../infra/Caddyfile) | Reviewed starter stack: Guardian internal-only, durable SQLite and anchor volumes, Caddy TLS termination; no fabricated Next.js container |
| Reproducible benchmark report | [`report-benchmark.mjs`](../../scripts/report-benchmark.mjs) | `node scripts/report-benchmark.mjs` runs the same TrustBench runner as CI and writes [`TRUSTBENCH_REPORT.md`](TRUSTBENCH_REPORT.md) |

---

## 3. What changed from Phase 2

1. **Runs became replayable.** Replay verifies the intent hash, ledger chain, run/step sequence, approval record and capability state, then returns a stable trace hash. It is a verifier only: no provider call, no nonce mutation, no ledger append.
2. **Missions became observable.** A compile may carry `mission_id` and `node_id`; the Guardian validates both against the DAG, links the resulting run to the node, and exposes a per-mission view plus an aggregated dashboard state.
3. **Approvals became queueable and notifiable.** `GET /approvals` lists undecided high-risk intents; an optional Guardian-side webhook sends a signed payload that a Telegram bridge can translate. No bot token is placed in the Brain.
4. **The ledger gained external checkpoints.** File and HTTP modes deliver a signed, chained checkpoint of the Merkle head. Verification rejects broken chains, bad signatures, truncated ledgers and anchored-head mismatches. Appends after a checkpoint remain legal.
5. **Deployment became checkable.** The placeholder CLI is now a dependency-free validator that reads the actual package version, refuses `AEGIS_API_TOKEN`, and warns about derived anchor keys or missing anchors.
6. **Benchmark results became a report.** The TrustBench runner output is transformed into a dated evidence file with explicit scope limits.

---

## 4. Scope boundaries and honest limitations

- **Live vendor verification is partial.** Composio v3.1 discovery and a GitHub read through Guardian are verified with a real key (`pnpm smoke:github`). MCP/HTTP remain tested against local doubles, and other toolkits need their own Connect Links.
- **No formal cryptographic audit.** The implementation uses standard primitives but has not been externally reviewed.
- **Anchoring is not a transparency service by itself.** The file mode protects against database rewriting on the same host only if the file is moved or protected separately; the HTTP mode has been tested against a local capture server, not a third-party log. Use a separate 32-byte `AEGIS_ANCHOR_KEY_HEX` and an independent target in production.
- **Anchors detect retrospective rewriting; they do not prevent live misuse.** An attacker who controls the Guardian host, master key and anchor target can still create a consistent history. Monitor `/anchors/verify` outside the Guardian.
- **The UI is a thin operator view, not a product-grade Next.js app.** It reads authoritative Guardian JSON and never embeds a token; an approver must paste an `approval:write` token to decide queue items.
- **Bearer tokens remain bearer secrets.** Scopes are enforced, but they are not mTLS identities. Keep them in separate services.
- **SQLite remains single-writer.** The deployment scaffold is a controlled-pilot starter, not a multi-node HA design.

---

## 5. Reproducing the individual proofs

```powershell
node scripts\check-vectors.mjs                       # Python/TypeScript byte parity
python -m unittest discover -s apps\guardian\tests -v # now includes Phase 3/4 tests
node --test apps\brain\test
node --test apps\cli\test
node scripts\e2e-phase1.mjs                           # now 8 live checks
node packages\trustbench\runner.mjs                   # 10 executable attacks
node scripts\report-benchmark.mjs                     # writes the dated report
node apps\cli\index.mjs init-env
node apps\cli\index.mjs deploy-check                  # reads process environment
```

All commands run with standard-library Python 3.11+ and Node 18+; no `pnpm install` or cloud account is required.

→ Back to the [adoption library](README.md) · [Security and proof](SECURITY_AND_PROOF.md) · [Phase 2 evidence](PHASE2_EVIDENCE.md) · [TrustBench report](TRUSTBENCH_REPORT.md)
