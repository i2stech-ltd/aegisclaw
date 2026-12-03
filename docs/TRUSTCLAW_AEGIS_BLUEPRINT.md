# TrustClaw AEGIS — Merged Product Blueprint

> **One-line thesis:** *TrustClaw gives an AI agent 1,000+ hands; AEGIS gives it exactly one signed permission per move. The brain may propose anything — but it can only act with a capability that a local guardian has approved, hashed, and recorded.*

This document describes the AEGIS system in this workspace:

- **Brain** → `trustclaw-aegis/apps/brain` (Next.js 15 AI agent, pgvector memory, Telegram + cron, Vercel deploy CLI, UI).
- **Guardian** → `trustclaw-aegis/apps/guardian` (Python 3.11 enforcement service: policy, approval, credential custody, egress controls, provider registry and ledger).

They are two halves of one system with a hard trust boundary between them. Provider credentials stay in the Guardian; the Brain only holds a scoped token and tool names.

> **Implementation status (2026-11-22):** Phases 0–4 are shipped in `trustclaw-aegis/`. The shared contract, Guardian service, Brain gate, real provider adapters, role-scoped tokens, enforced attenuation/quorum, earned autonomy, provenance memory, deterministic replay, Mission Control state/UI, file/HTTP ledger anchoring, approval webhooks, deploy validation and all 10 TrustBench attacks are executable. See `trustclaw-aegis/docs/adoption/PHASE3_4_EVIDENCE.md` for the current feature-to-command map. Live Composio v3.1 discovery and a GitHub read through Guardian (auto-allow and human-approved) are verified with a real key; independent transparency-log operation and formal cryptographic audit remain external validation work.

---

## 0. Why this merge is novel (not just integration)

Earlier approaches did not solve the real problem of autonomous agents: **trust is currently asserted in marketing, not enforced in architecture.**

| Input | Strength | Gap AEGIS closes |
|---|---|---|
| TrustClaw-style agent runtime | Real agent runtime, memory, 1000+ tools, multi-channel | "Securely" was a promise; the LLM held tool access directly; no tests |
| Standalone guardrails tooling | Cryptographically bound approvals, credential vault, egress firewall, tests | No brain, no real integrations, orphaned UIs |

**AEGIS = Separation of Powers for AI agents.** The component that *thinks* (LLM) is structurally incapable of *acting* without the component that *governs* (Guardian) signing a short-lived capability. Prompt injection that fully compromises the model still cannot steal a credential or perform an unapproved action — because the model never possessed either.

This is grounded in real SOTA directions (CaMeL's capability-based prompt-injection defense, Macaroon-style attenuated capabilities, Certificate-Transparency-style Merkle logs, conformal prediction for uncertainty), but assembled into a coherent product that does not yet exist.

---

## 1. The six first-class innovations

### 1.1 Separation of Powers (hard runtime boundary)
- **Brain** (Next.js): plans, reasons, remembers, talks to user. Holds **zero credentials**.
- **Guardian** (Python): owns the vault, policy engine, approval queue, egress firewall, and ledger. Holds **all credentials and the signing key**.
- Between them: one authenticated channel, canonical intent messages only.
- The LLM cannot call Composio directly. It can only ask the Guardian for a capability.

### 1.2 Cryptographically Bound Intents ("Macaroon Capabilities")
Every consequential action is compiled into a canonical intent:

```
intent_hash = SHA256(canonical_json({
  tool, args, target, risk_class, agent_run_id, policy_version, nonce, expiry
}))
```

The Guardian issues a **macaroon-style capability**: HMAC-chained caveats that can be *attenuated* (narrower target, shorter expiry, single-use) but never *escalated*. At execution time the Guardian recomputes `intent_hash` from the actual request and **refuses if it differs by one byte**. This makes payload-swapping prompt injection mathematically impossible.

AEGIS implements this approval-hash binding directly and generalizes it to every tool call.

### 1.3 Earned, Statistical Autonomy
Autonomy is not a binary "human approval on/off" switch. For each `(user, tool, action_class)` tuple the Guardian maintains a **Beta-Binomial posterior** over clean-execution outcomes and uses a **conformal-style upper bound** on anomalous outcomes:

- Repeated clean, approved actions → posterior tightens → low-risk actions auto-approve under a ceiling.
- Any anomaly, decline, or ledger inconsistency → immediate decay, returned to human approval.
- High-risk classes (payments, external posts, deletions) are **permanently pinned** to human approval.
- Every autonomy decision is itself logged with the statistical inputs, so it is explainable.

This turns "trust" from a vibe into a measurable, auditable quantity — the literal meaning of **Trust**Claw.

**Shipped approximation (Phase 2):** `guardian/autonomy.py` uses a Wilson score **lower** bound over clean-execution outcomes rather than a full Beta-Binomial + conformal stack. It is conservative, explainable, revocable and configurable via `AEGIS_AUTONOMY_JSON`; the richer statistical model remains a hardening option, not a prerequisite for the boundary.

### 1.4 Tamper-Evident Trust Ledger + Replayable Runs
Append-only **Merkle hash chain** (Certificate Transparency pattern) of every intent, approval, capability issuance, tool call, result, and memory write. Each entry includes the previous root, so tampering is detectable. Periodic anchoring is shipped in file and HTTP modes; production still needs an independently operated target and separate anchor key.

Because every run is fully recorded, any mission can be **deterministically replayed** without side effects — a flight recorder for agent behavior. This is the debugging and dispute-resolution story no current agent product has.

### 1.5 Provenance-Bound Memory
TrustClaw's pgvector memories gain signed **attestations**: `{source_run_id, source_intent_hash, trust_score_at_write, policy_version}`. Retrieval filters by attestation validity, so a poisoned or injected memory cannot silently enter the agent's context. Memory writes produced by unapproved or anomalous runs are quarantined.

### 1.6 TrustBench — a trust evaluation harness
The earlier approaches were weak on evaluation (offline tests but no live-provider checks; no agent test suite at all). AEGIS ships a first-class eval suite:
- prompt-injection attack corpus (payload swap, tool confusion, approval bypass, memory poisoning)
- metrics: **approval-bypass rate**, **action fidelity**, **credential-exfiltration rate**, **replay fidelity**
- regression gate on every PR. This becomes the benchmark for the whole niche.

---

## 2. End-to-end flow

```
User mission (chat / Telegram / cron)
        │
        ▼
[ BRAIN ] Claude via Vercel AI Gateway, Composio tool schemas, pgvector memory
        │  proposes tool call
        ▼
  request_capability(intent)  ──► canonical JSON + intent_hash
        │
        ▼
[ GUARDIAN ]
  ├─ Risk classifier → auto-allow / require approval / deny
  ├─ Earned-autonomy check (Beta-Binomial + conformal bound)
  ├─ If approval: push human-readable payload diff to Mission Control / Telegram
  │      approver signs intent_hash (local key; optional M-of-N quorum for high risk)
  ├─ Issue short-lived, single-use macaroon capability
  ├─ Proxy execution via Composio with brokered OAuth + egress firewall
  ├─ Append intent, approval, result to Merkle ledger
  └─ Return result + signed memory attestation
        │
        ▼
[ BRAIN ] receives result, writes provenance-bound memory, continues reasoning
        │
        ▼
Mission Control: live DAG, approval queue, trust scores, ledger explorer, replay
```

**Invariant:** the Brain never sees a credential, a signing key, or the raw approval secret.

---

## 3. Target monorepo

```
trustclaw-aegis/
├─ apps/
│  ├─ brain/            # Next.js 15 (TrustClaw lineage): chat, Telegram, cron, UI
│  │   └─ src/server/api/routers/trustclaw/agent/   # prepareAgentRun + guardian gate
│  ├─ guardian/         # Python 3.11: policy, approval, vault, ledger, executor
│  │   ├─ automation.py        # DAG engine + approval state machine (hardened)
│  │   ├─ credential_vault.py  # AES-GCM vault, now owns ALL secrets
│  │   ├─ oauth_refresh.py
│  │   ├─ policy.py            # NEW: risk classifier + earned autonomy
│  │   ├─ capability.py        # NEW: macaroon issue/verify/attenuate
│  │   ├─ ledger.py            # NEW: Merkle hash chain + replay
│  │   └─ egress.py            # SSRF/TLS guards, promoted to service
│  └─ cli/              # dependency-free deploy validator (version bug fixed)
├─ packages/
│  ├─ intent-schema/    # canonical intent schema: JSON Schema → Zod + Pydantic
│  ├─ trust-protocol/   # shared hashing/macaroon/ledger verification library
│  ├─ connectors/       # Composio broker + local adapters
│  └─ trustbench/       # attack corpus + metrics + CI gate
├─ infra/               # docker-compose, Caddy, Postgres+pgvector, Redis, optional Ollama
└─ docs/
```

---

## 4. Data model additions (on top of TrustClaw's Prisma schema)

- `Capability` — hash, caveats, issued_at, expiry, nonce, consumed_at, approver_id, quorum_threshold.
- `Approval` — intent_hash, approver, decision, signed_at, rationale, quorum_signatures.
- `LedgerEntry` — seq, prev_root, entry_hash, kind, payload_ref, actor, timestamp.
- `TrustState` — user_id, tool, action_class, alpha, beta, last_anomaly_at, autonomy_ceiling.
- `MemoryAttestation` — memory_id, source_run_id, intent_hash, trust_score, policy_version, quarantined.
- `Mission` — durable cross-channel job with a DAG of steps (first-class in AEGIS).

Guardian keeps a local SQLite mirror for offline/laptop mode and Postgres for deployed mode; the ledger roots are identical in both.

---

## 5. New / changed API surface

**Guardian (Python):**
- `POST /intents/compile` → canonical intent + hash + risk class
- `POST /approvals` → approval record + signed capability (with optional quorum progress)
- `POST /capabilities/verify` → execution-time hash check
- `POST /execute` → gated provider/local action
- `GET /ledger`, `GET /ledger/verify`, `GET /runs/{id}`, `GET /runs/{id}/replay` → chain and side-effect-free replay
- `GET /providers`, `GET /providers/{id}/tools` → dynamic, metadata-only discovery
- `POST /providers/{id}/authorize` → Guardian-created provider Connect Link (`provider:auth` scope)
- `GET /autonomy/{agent}/{tool}` → Wilson bound and earned status
- `POST /attest`, `POST /attest/verify` → provenance-gated memory
- `GET /approvals`, `GET /mission-control/state`, `GET /ui` → operator surface
- `POST /ledger/anchor`, `GET /anchors`, `GET /anchors/verify` → external checkpoints
- Real adapters live behind `/execute`; approval notifications are a Guardian-side webhook adapter.

**Brain (Next.js, ported):**
- `createComposioTools()` discovers provider metadata from the Guardian; every AI SDK tool is wrapped by `guardianGate()`. Raw Composio tools are never exposed to the model.
- The dependency-free gate library and the ported Next app share the same `apps/brain` package; `~/` imports resolve from `apps/brain/tsconfig.json`.
- Guardian `/ui`, `/mission-control/state`, `/approvals`, and `/runs/{id}/replay` already provide the operator surface. Product-grade tRPC wrappers inside the Next dashboard remain follow-up work.

---

## 6. Threat model → countermeasure

| Threat | Countermeasure |
|---|---|
| Prompt injection swaps tool arguments | Hash binding at execution; mismatch = deny |
| Prompt injection disables approvals | Approvals live in Guardian, outside model reach |
| Credential exfiltration | Credentials never enter Brain process |
| Replay of a capability | Nonce + expiry + single-use consumption |
| Memory poisoning | Signed provenance attestations + quarantine |
| Malicious connector response | AEGIS egress firewall, body/time caps, sanitization |
| Compromised approver | M-of-N quorum for high risk; ledger non-repudiation |
| Insider tampering | Merkle chain + external anchoring |
| Runaway cost | Tool-step cap + per-user limits + TrustBench regression |

---

## 7. Roadmap

| Phase | Deliverable | Duration | Status |
|---|---|---|---|
| **0 — Foundation** | Monorepo, shared intent schema, Guardian API over hardened core, macaroon lib, ledger v1, CI with TrustBench skeleton | 2 weeks | ✅ shipped |
| **1 — Gated agent** | Brain tools route through Guardian; approval path; single-use capabilities; live e2e proof | 4 weeks | ✅ shipped (mock providers) |
| **2 — Earned trust** | Real provider adapters, role-scoped tokens, enforced policy/quorum, Wilson-bound autonomy, provenance memory, full 10-case TrustBench | 4 weeks | ✅ shipped in this workspace |
| **3 — Mission Control** | Live DAG status, pending approvals, trust/ledger state, deterministic replay, Docker/Caddy deployment | 3 weeks | ✅ shipped in workspace |
| **4 — Hardening** | External anchoring (file + HTTP), approval webhook adapter, deploy validator, benchmark report; live vendor smoke + formal review remain external | 3 weeks | 🟡 core shipped; external validation pending |

---

## 8. Honest caveats

- "SOTA/novel" here means a novel *architecture and product category*, not new foundational ML research. We combine established primitives (capabilities, Merkle logs, conformal prediction) in a way no shipped agent product currently does. Formal review is still pending, so treat this as a strong pilot architecture rather than a certified system.
- Composio still brokers OAuth; AEGIS makes its use auditable, not passwordless-magic.
- Earned autonomy must default to **deny/approve** until TrustBench demonstrates low bypass rates — never ship auto-allow on day one.
- The implementation discarded dead prototypes and orphaned UIs; only the tested AEGIS Guardian core and the TrustClaw Brain were carried forward.

---

## 9. Suggested first build order

1. `packages/intent-schema` + `packages/trust-protocol` (the contract both halves obey).
2. `apps/guardian/capability.py`, `ledger.py`, `policy.py` wrapping the existing `automation.py` state machine.
3. `apps/brain` `guardianGate()` middleware replacing direct Composio tool exposure.
4. TrustBench injection corpus + CI gate.
5. Mission Control UI last — it visualizes the invariants once they are real.
