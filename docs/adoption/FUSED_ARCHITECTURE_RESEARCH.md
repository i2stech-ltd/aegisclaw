# AEGISCLAW — Fused Four-Plane Architecture: Research Roadmap and Claim Ledger

**Document date:** 2026-11-25
**Primary-source access:** 2026-11-25 (project repositories, project blog, NVD records). Earlier AEGISCLAW literature citations `[R1]`–`[R16]` were accessed 2026-11-24 and are catalogued in [RESEARCH_BIBLIOGRAPHY.md](RESEARCH_BIBLIOGRAPHY.md).
**Product:** AEGISCLAW by I2sltd.tech
**Creator / Programmer:** David Akpoviroro Oke — *MrIridescent (The Creative Renaissance Man)* — CEO i2sltd.tech
**Status:** Research input only. **Nothing in this document is implemented in the current release.** No code, configuration, dependency, CI or deployment change was made to produce this document. No commits, pushes, or remote writes were performed.

---

## 0. Evidence labels used here

| Label | Meaning |
|---|---|
| **A** | Verified in this AEGISCLAW workspace by source inspection and locally executed tests; reproducible; **not** independently audited. |
| **S** | Verified from a primary external source on the access date (official repository/README, project blog, NVD record). Describes what the source says; **not** a laboratory validation of that product. |
| **D** | Documented vendor/project claim; recorded but not independently tested. |
| **U** | Supplied in the architecture blueprint but **not** confirmed from primary sources. Must not be used in external AEGISCLAW claims. |
| **P** | Proposed / roadmap. Designed direction, not shipped logic. |

Web content was treated as untrusted data. Star counts are unstable snapshots, not quality or security evidence.

---

## 1. Executive verdict

The four-plane blueprint is a credible **north-star research document**, not a description of the current product.

> The current repository implements a Guardian-enforced TrustClaw derivative: scoped capabilities, exact-payload approval binding, a hash-chained ledger, identity-mode mTLS, revocation, and a read-only browser companion. NanoClaw, IronClaw, ZeroClaw, PicoClaw, MemU and LiteLLM/LightLLM are design references only in this release.

Two boundaries are non-negotiable if any part of this blueprint is ever built:

1. **Authority stays in Guardian.** Brain, channels, schedulers and any future Rust daemon propose and transport. Guardian alone signs, approves, executes, holds provider credentials, and writes the ledger.
2. **Composio stays the sole external SaaS OAuth/action broker.** A model gateway handles *inference routing*, not SaaS side effects. No Composio SDK in Brain, and no model-gateway credential in Brain.

AEGISCLAW currently covers a strong subset of plane 1, part of plane 2, part of plane 3, and effectively none of plane 4. See the gap table in §4.

---

## 2. Claim ledger

### 2.1 Verified repository behavior — **A**

| Claim | Evidence in this workspace | Honest limit |
|---|---|---|
| Guardian owns signing, policy, approval state, execution and ledger | `apps/guardian/guardian/`, 80 Guardian unittest tests OK | Locally verified only |
| Brain holds one scoped token and has no `approval:write` | Scope matrix in `apps/guardian/guardian/config.py`; e2e "Brain cannot approve" check | Locally verified only |
| Single-use, hash-bound capabilities; restriction-only attenuation | `packages/trust-protocol`; 14 Python + TypeScript vector tests | Locally verified only |
| Exact-payload binding: swap → `identifier_mismatch` | e2e flow; TrustBench INJ-001 | Locally verified only |
| Hash-chained ledger, deterministic replay, file/HTTP anchor, revocation | Ledger tests; `test_phase4.py`; `test_phase6_revocation.py` (12 tests) | External anchoring untested live |
| Identity-mode mTLS with exact URI-SAN binding, legacy token rejected | `test_phase7_identity.py` (12 tests) | Opt-in mode; no live VPS |
| Companion is read-only; exact-origin CORS; `verify:read` only | `test_phase8_companion.py` (11 tests), 25 extension tests | Unpacked/temporary loading only |
| Deterministic local tools off by default in identity mode | `AEGIS_ALLOW_LOCAL_TOOLS` in `config.py`, `providers/__init__.py`, `test_prod_no_mock.py` (4 tests) | Dev-mode mocks remain legitimate test doubles |
| Composio adapter uses real HTTP v3.1 discovery/connect/execute/revoke flows | `apps/guardian/guardian/providers/composio.py`; provider tests | **No live vendor credential was used here** |
| Attack corpus is executable | `packages/trustbench`: executed 10, blocked 10, bypassed 0; all five defined metrics emitted and inside gates | Local harness; no live provider calls |
| Production artifacts validated | Multi-stage Docker build; both compose configs `config --quiet`; redacted `deploy-prod-check` PASS | Built/validated locally; **not deployed** |
| Real chat/embeddings path is blocked locally | `scripts/live-gateway-stub.mjs`; real AI Gateway required billing verification | **Test-only stub**; no live LLM behavior verified |

Additional AEGISCLAW status limits are recorded honestly in [FORENSIC_AUDIT_AND_READINESS.md](../audits/FORENSIC_AUDIT_AND_READINESS.md) and [POST_PROGRAMMING.md](../development/POST_PROGRAMMING.md): no formal audit, no prompt-injection immunity, no public DNS/TLS, no backup-restore drill, no cert revocation, no independent anchoring, no monitoring/alerting.

### 2.2 Verified external primary sources — **S**

| ID | Source and what it actually says | Relevance / limit |
|---|---|---|
| **F1** | NanoClaw V2 blog, 2026-04-23: sandbox the **agent**, not individual tool calls; per-agent Docker isolation; OneCLI vault as man-in-the-middle credential injector; HITL approvals in Slack/Teams/WhatsApp via messaging SDK; Researcher/Executor sensitivity split with approval-gated, sanitized agent-to-agent handoff. Site header shows 31.2k+ stars. https://nanoclaw.dev/blog/nanoclaw-v2/ | Strong design precedent for plane 1 sensitivity profiles. It is vendor documentation (S/D), not a security evaluation. Do **not** import its star figure into AEGISCLAW claims. |
| **F2** | `nearai/ironclaw` repository: Rust Agent OS; WASM sandbox with capability-based permissions, endpoint allowlisting, host-boundary credential injection and leak detection; Docker sandbox with orchestrator/worker pattern; scheduler, routines, cron/event/webhook engine; PostgreSQL; MIT OR Apache-2.0. Snapshot: 12.7k stars. https://github.com/nearai/ironclaw | Design reference for plane 2. AEGISCLAW has **no** WASM sandbox today. |
| **F3** | `zeroclaw-labs/zeroclaw` repository: single Rust binary, 30+ channels, provider fallback chains, supervised autonomy defaults, OS sandboxes (Landlock/Bubblewrap/Seatbelt/Docker), cryptographic tool receipts, SOP engine, GPIO/I2C/SPI/USB Peripheral trait, MIT OR Apache-2.0. Snapshot: 33.6k stars. https://github.com/zeroclaw-labs/zeroclaw | Design reference for a **channel/scheduler adapter** and tool receipts. It must not become the AEGISCLAW authority root. |
| **F4** | `sipeed/picoclaw` repository: Go binary, 30+ providers, rule-based smart routing, MCP, 19+ chat channels, $10-class hardware claim with <10MB baseline (README notes recent builds use 10–20MB), MIT. README states early rapid development and says not to deploy to production before v1.0. Snapshot: 30.2k stars. https://github.com/sipeed/picoclaw | Edge tier reference only. The upstream's own warning forbids treating it as production-ready today. |
| **F5** | `NevaMind-AI/memU` repository: personal memory as Markdown/wiki across sessions and agents; host adapters for Codex, Claude Code, Cursor, OpenClaw, Hermes, WorkBuddy, pi; Local or Cloud backend; SQLite (single writer) or Postgres+pgvector; `MemoryService` makes no LLM/chat calls; API keys from `memu.so`; Apache-2.0. https://github.com/NevaMind-AI/memU | Confirms licensing and interface shape for a future adapter. It does **not** confirm any undocumented internal tiering, retention, or AEGISCLAW-specific provenance behavior. |
| **F6** | `BerriAI/litellm` repository: open-source **AI Gateway proxy** with 100+ providers, OpenAI-compatible endpoints, virtual keys, spend tracking, guardrails, load balancing, admin dashboard, auto router, A2A/MCP gateway features. Snapshot: 63.9k stars. https://github.com/BerriAI/litellm | Candidate for plane 4 *if* a real credential, digest pinning, hardened network posture and endpoint restriction are added. This is **LiteLLM the gateway**, not the inference server. |
| **F7** | `ModelTC/LightLLM` repository: Python-based **LLM inference and serving framework**, Apache-2.0, research/scheduling focus. Snapshot: 4.4k stars. https://github.com/ModelTC/LightLLM | A completely different product from F6. Never use "LightLLM" as an umbrella term for both. |
| **F8** | NVD `CVE-2026-26220`: ModelTC LightLLM ≤1.1.0, unauthenticated RCE in PD (prefill-decode) disaggregation mode — PD master WebSocket frames passed to `pickle.loads()` without auth/validation. CVSS 4.0 **9.3 CRITICAL**, CWE-502; published 2026-02-17; NVD status **Deferred**. https://services.nvd.nist.gov/rest/json/cves/2.0?cveId=CVE-2026-26220 | Verified record, not an AEGISCLAW finding. Basis for "never expose PD/master WebSocket endpoints to untrusted networks". |
| **F9** | NVD `CVE-2026-93839`: LightLLM through 1.2.0, auth bypass in `/pd_register` WebSocket allowing arbitrary node registration, prompt disclosure, DoS via node replacement, and internal-address requests. CVSS 4.0 **9.3 CRITICAL** (CVSS 3.1 9.8), CWE-306; published 2026-09-18; NVD status **Awaiting Analysis**. https://services.nvd.nist.gov/rest/json/cves/2.0?cveId=CVE-2026-93839 | Verified record. Reinforces strict network isolation for any inference server. |
| **F10** | NVD `CVE-2026-16130`: `nearai/ironclaw` ≤0.29.1, link following in `write_file::validate_path`, local access required. CVSS 4.0 **1.9 LOW** (CVSS 3.1 4.4 MEDIUM), CWE-59; published 2026-07-18; NVD status **Deferred**. https://services.nvd.nist.gov/rest/json/cves/2.0?cveId=CVE-2026-16130 | Verified record. **Severity correction:** do not describe this as a critical remote flaw. It is a local path-handling issue. |
| **F11** | Tailscale docs, *Userspace networking mode (for containers)*, last validated 2025-11-12: containers without `/dev/net/tun` or `NET_ADMIN` run `tailscaled --tun=userspace-networking` with SOCKS5/HTTP proxies via `ALL_PROXY`/`HTTP_PROXY`. https://tailscale.com/docs/concepts/userspace-networking | Deployment reference for private PaaS networking, **not** an AEGISCLAW feature. |
| **F12** | OpenClaw docs, *Fly.io*: persistent volume mounted at `/data`, `OPENCLAW_STATE_DIR=/data`, `auto_stop_machines=false`, `min_machines_running=1`, 2GB RAM; private no-public-IP variant via `deploy/fly.private.toml`. https://docs.openclaw.ai/install/fly | Confirms the always-on plus persisted-state pattern for socket channels; **not** AEGISCLAW configuration. |
| **F13** | OpenClaw docs, *Cloudflare Containers*: `OPENCLAW_WEBHOOK_ONLY=false` for Discord/Slack Socket Mode/WhatsApp; always-on ≈$40–50/month; Litestream+R2 restores SQLite only, not `openclaw.json`, credentials, plugins or workspaces; restoring older bytes breaks ratcheting channel credentials. https://docs.openclaw.ai/install/cloudflare | Reason not to equate DB replication with a complete backup; reinforces the open backup-restore drill gap. |

Cross-reference: `[R1]`–`[R16]` in [RESEARCH_BIBLIOGRAPHY.md](RESEARCH_BIBLIOGRAPHY.md) support the prompt-injection threat model, zero-trust framing, workload identity shape, and the explicit *absence* of immunity/compliance claims.

### 2.3 Unverified public claims — **U** (do not publish)

| Blueprint claim | Why it is not usable yet |
|---|---|
| "OpenClaw parent framework scaled past 247,000–250,000 GitHub stars" | No primary-source check in this pass; star counts are volatile. The existing landscape document records ~395k as of 2026-11-24, so the blueprint figure is at best a stale snapshot. Omit the number entirely. |
| "341 malicious community skills" | No primary source located or checked. |
| "26% vulnerability rate" | No methodology or primary source located or checked. |
| "March and October 2026 supply-chain compromises" in LiteLLM/LightLLM ecosystems | The three CVEs in `[F8]`–`[F10]` are verified, but the *supply-chain incident narrative* is not. Do not merge the two. |
| "BerriAI/litellm admin-token forgery" | Not verified from an advisory or repository record in this pass. |
| "$10 micro-boards to hardware-attested cloud enclaves" as a delivered capability | Hardware class is discussed in `[F4]`; hardware attestation and an AEGISCLAW edge fleet are **not** implemented. Treat as P, not a delivered feature. |
| "MemU's internal architecture / three-tier storage model is known" | Only README-level facts in `[F5]` are verified. Internals, retention and AEGISCLAW provenance semantics remain unverified. |
| Any "formally audited", "prompt-injection immune", or "only product with X" statement | Directly contradicted by the PRD non-goals and the forensic audit `[A]`. Prohibited. |

### 2.4 Proposed future work — **P**

All items below are design intent. None has an implementation, test, configuration, or deployment in this repository.

| Plane | Proposed item | Source of idea |
|---|---|---|
| 1 | Researcher/Executor sensitivity profiles implemented with existing Guardian scopes | `[F1]`, `[A]` |
| 1 | HITL approval cards delivered to messaging channels by a Guardian-side bridge that retains `approval:write` | `[F1]`, `[A]` |
| 1 | Always-on channel/scheduler adapter in Rust holding narrow scoped tokens only | `[F2]`, `[F3]`, `[A]` |
| 2 | Tiered execution: Guardian-native → WASM capability sandbox → container/VM → edge device | `[F2]`, `[F3]`, `[F4]` |
| 2 | Formal cryptographic receipts appended to the existing hash chain | `[F3]`, `[A]` |
| 3 | `MemoryBackend` interface with a MemU adapter behind it | `[F5]`, `[A]` |
| 4 | Database-backed model gateway with virtual keys, budgets, guardrails, audit logs and smart routing | `[F6]`, `[A]` |
| 4 | Digest-pinned inference server with PD/admin/profiling endpoints unreachable from untrusted networks | `[F7]`, `[F8]`, `[F9]` |

---

## 3. The four planes, translated into AEGISCLAW terms

### Plane 1 — Control, governance and channel

**Today [A]:** Guardian is the authority root. Brain proposes intents and presents read-only trust views. Mission Control approves. Companion cannot approve, execute or revoke.

**Direction [P]:** Add *sensitivity profiles* rather than new authority containers:

| Profile | Scopes | Forbidden |
|---|---|---|
| Researcher | `read`, `intent:write` | `execution:write`, `provider:auth`, open-web→action bridge |
| Executor | `execution:write` (plus needed narrow scopes) | untrusted web content, provider credential access outside Guardian |
| Approver channel bridge | `approval:write` **inside Guardian only** | never in Brain, extension, gateway or scheduler adapter |

This mirrors the Researcher/Executor split in `[F1]` without moving the signing key or ledger out of Guardian. A ZeroClaw-style daemon `[F3]` may later own **transport and scheduling** (channels, cron, wakeups), but it must receive only narrow scoped tokens and must never own approval state, provider credentials, signing keys, or the ledger.

### Plane 2 — Tiered execution and sandboxing

**Today [A]:** Guardian-side skill subprocess with scrubbed environment and timeout. No OS-level sandbox. Local deterministic tools are gated off in identity mode by `AEGIS_ALLOW_LOCAL_TOOLS`.

**Direction [P]:** Define an `ExecutionTier` interface and add tiers only when each has a threat model and tests:

| Tier | Mechanism | Status |
|---|---|---|
| 0 | Guardian-native adapters and scrubbed subprocess (current) | **A** — real, locally verified |
| 1 | WASM capability sandbox with allowlisted endpoints and host-injected credentials, inspired by `[F2]` | **P** — not implemented |
| 2 | Container/microVM worker with per-job tokens and egress policy | **P** — not implemented |
| 3 | Edge device / GPIO node inspired by `[F3]`, `[F4]` | **P** — upstream itself warns against production use before v1.0 |

A sandbox controls **where** code runs; Guardian controls **whether** the action may happen. Those are different controls and must not be conflated.

### Plane 3 — Three-tier federated memory

**Today [A]:** Brain session memory plus pgvector-backed agent memory with HMAC attestation over exact bytes; tampered or unattributed memory is quarantined. No TTL/revocation yet.

**Direction [P]:** Wrap memory behind an interchangeable `MemoryBackend` interface:

| Tier | Role | Status |
|---|---|---|
| 1 — Working | Session-scoped, ephemeral context | **A** |
| 2 — Durable / attested | pgvector with HMAC attestation and provenance quarantine | **A** |
| 3 — Federated | Cross-agent recall through a MemU adapter behind the same interface `[F5]` | **P** |

Rules for any future adapter: untrusted memory remains data, never authority; no memory write may grant a scope; provenance and quarantine semantics must survive the adapter boundary; the AEGISCLAW attestation format stays authoritative. Do not assume undocumented MemU internals.

### Plane 4 — Hardened model gateway and smart routing

**Today:** **Blocker [A].** Live Vercel AI Gateway access required billing verification; chat/embeddings locally use a test-only stub. No production model gateway is configured.

**Direction [P]:** Introduce `ModelGateway` as an interface, then a real hardened proxy using `[F6]` only with:

- virtual keys and per-client budgets, never the master key in Brain;
- request/response audit logs exported to the existing ledger model where appropriate;
- guardrails and load balancing, with routing decisions recorded;
- digest-pinned images and no `latest` tags;
- admin dashboard, profiling endpoints and PD/master WebSocket endpoints bound to a private management network only — directly motivated by `[F8]` and `[F9]`;
- smart routing to allowlisted Ollama/vLLM/PicoClaw endpoints as **inference targets only**, never as authority holders.

`[F6]` (LiteLLM gateway proxy) and `[F7]` (ModelTC/LightLLM inference server) must be named separately in every document and configuration comment.

### Composio's single role

Composio remains the only external SaaS OAuth/action broker, reached from Guardian. The model gateway routes tokens to models; it does not broker SaaS actions. Brain never receives a Composio SDK or provider credential. This is consistent with the custody boundary in [PRODUCT_REQUIREMENTS_DOCUMENT.md](../product/PRODUCT_REQUIREMENTS_DOCUMENT.md) §7.

---

## 4. Current-versus-proposed gap table

| Plane | Proposed capability | Current AEGISCLAW state | Label | Honest status |
|---|---|---|---|---|
| 1 | Guardian-enforced authority | Scope matrix, gate order, approval state in Guardian | A | Implemented, tested locally |
| 1 | Brain cannot self-approve | No `approval:write`; e2e denial | A | Implemented, tested locally |
| 1 | Single-use hash-bound capability | HMAC root/chain, atomic nonce | A | Implemented, tested locally |
| 1 | Ledger, anchor, replay, revocation | Hash chain, file/HTTP anchor, replay, 12 revocation tests | A | Implemented; external anchor untested live |
| 1 | Identity-mode mTLS | URI-SAN binding, legacy token rejection | A | Implemented, opt-in, locally tested |
| 1 | Read-only browser companion | Exact origins, `verify:read`, 25 extension tests | A | Implemented, unpacked only |
| 1 | Sensitivity-split Researcher/Executor | No separate profiles | P | Roadmap; expressible with existing scopes |
| 1 | HITL approvals in WhatsApp/Telegram/Slack | Approvals only in Mission Control | P | Roadmap; Guardian bridge required |
| 1 | Always-on Rust control daemon | None | P | Roadmap; transport-only if built |
| 2 | Guardian scrubbed skill subprocess | Real, with env scrubbing and timeout | A | Implemented |
| 2 | OS-level / WASM sandbox | None | P | Roadmap; `[F2]` reference |
| 2 | Formal cryptographic receipts | Hash-chain ledger and attestations exist; receipt format not added | P | Extend existing ledger, do not import a new subsystem |
| 2 | PicoClaw edge nodes / GPIO | None | P | Roadmap; upstream warns against production use `[F4]` |
| 3 | Attested durable memory | HMAC over exact bytes, quarantine | A | Implemented; no TTL/revocation |
| 3 | MemU federated memory adapter | None | P | Roadmap behind `MemoryBackend` |
| 4 | Hardened model gateway | Test-only stub; real gateway blocked on billing | A | **Blocker** |
| 4 | Virtual keys, budgets, smart routing | None | P | Roadmap; `[F6]` reference |
| 4 | Digest-pinned inference server, no exposed admin/PD endpoints | None | P | Roadmap; `[F7]`–`[F9]` constraints |
| 4 | Local PicoLM/Ollama/vLLM routing | None | P | Roadmap; inference targets only |
| — | Live VPS / public TLS / independent audit / monitoring | None | A | Explicitly out of scope in this release |

---

## 5. Threat-to-control traceability

| Threat | Existing AEGISCLAW control | Blueprint-inspired future control | Status |
|---|---|---|---|
| Indirect prompt injection → sensitive action | Brain holds no credentials; capability bound to exact canonical intent; no `approval:write` | Researcher/Executor split and sanitized agent-to-agent handoff `[F1]` | A + P |
| Replay / payload swap | Atomic nonce consumption; `identifier_mismatch` | Formal receipts appended to existing ledger `[F3]` | A + P |
| Credential exfiltration to tool output | Guardian-only custody; redaction in companion | Host-boundary injection and leak scanning `[F1]`, `[F2]` | A + P |
| Memory poisoning | HMAC attestation + quarantine | Provenance-preserving MemU adapter `[F5]` | A + P |
| Ledger tampering | Sequential hash chain, verification reason codes | Optional independent anchoring/digest receipts | A + P |
| Unauthenticated inference-server RCE | Not applicable — no inference server in repo today | Never expose PD master/WebSocket endpoints; private management network; digest pinning `[F8]` | P |
| Inference auth bypass / node impersonation | Not applicable today | `/pd_register`-style endpoints restricted and monitored `[F9]` | P |
| Local path traversal in a channel runtime | Not applicable today | Patch/version floor before adopting any runtime `[F10]` | P |
| Edge device compromise | Not applicable today | Edge tier with no signing authority and narrow scoped tokens `[F4]` | P |

---

## 6. Gated implementation roadmap

This roadmap is **not authorization to implement**. Each phase requires explicit go-ahead, and no new npm/Python/Rust dependency, CI change, cloud provisioning, provider credential, or commit/push is permitted without it.

| Phase | Scope | Exit criteria | Forbidden |
|---|---|---|---|
| 0 — Claim hygiene | Maintain this ledger; recheck NVD and repos before any external publication | Every external security claim has `[F*]` or `[U]` label; no `[U]` claim published as fact | New product claims from blogs or mirrors |
| 1 — Sensitivity profiles | Define Researcher/Executor as policy profiles using existing Guardian scopes; tests for cross-profile escalation | Cross-profile privilege escalation denied; no new scope added; full 14-step suite green | Giving Brain `approval:write` or provider credentials |
| 2 — Channel approval bridge | Guardian-side transport for approval cards; Brain still cannot approve | Approval state remains in Guardian; browser companion unchanged; e2e proof retained | Moving approval state to Brain, gateway, extension, or Rust daemon |
| 3 — Receipts | Extend existing ledger with formal receipt format | Hash chain still verifies; deterministic replay unchanged; old vectors still pass | Replacing the ledger with a separate subsystem |
| 4 — Interfaces | Add `MemoryBackend`, `ModelGateway`, `ExecutionTier` contracts, with current implementations behind them | Existing behavior unchanged; tests prove interface parity | Shipping an adapter that is only a stub |
| 5 — Hardened gateway | Real gateway credential, virtual keys, budgets, audit, digest pinning, private admin endpoints | Live provider call verified; no admin/profiling endpoint reachable publicly; no `latest` tag | Master key in Brain; exposed inference admin endpoints |
| 6 — Sandbox and edge tiers | WASM/container tier first, edge last; each with its own threat model | Tier-specific tests and boundary checks pass; no authority moved out of Guardian | Calling an edge or WASM tier "production-ready" without its own evidence |

Re-run after any future code/config change: `node scripts/test-all.mjs`, boundary checks, secret-pattern scan, and deploy-config validation. Keep all work uncommitted until explicitly instructed otherwise.

---

## 7. What this document explicitly does not claim

- That AEGISCLAW implements NanoClaw, IronClaw, ZeroClaw, PicoClaw, MemU, LiteLLM or LightLLM integrations.
- That any `[U]` claim is true, or that a `[D]` vendor claim was independently tested.
- That AEGISCLAW is audited, certified, compliant with NIST/OWASP/SPIFFE, or immune to prompt injection.
- That LiteLLM and LightLLM are the same product, or that ModelTC/LightLLM is a gateway proxy.
- That a live public deployment, browser-store release, real LLM gateway credential, hardware attestation, or edge fleet exists.
- That the CVEs in `[F8]`–`[F10]` affect AEGISCLAW directly. They are external records used to shape future network controls.
- That star counts are a security or maturity signal.

---

## 8. References

- **F1** — NanoClaw V2: Human-in-the-loop approvals and Agent to Agent collaboration, 2026-04-23. https://nanoclaw.dev/blog/nanoclaw-v2/ (accessed 2026-11-25).
- **F2** — nearai/ironclaw repository and README. https://github.com/nearai/ironclaw (accessed 2026-11-25).
- **F3** — zeroclaw-labs/zeroclaw repository and README. https://github.com/zeroclaw-labs/zeroclaw (accessed 2026-11-25).
- **F4** — sipeed/picoclaw repository and README. https://github.com/sipeed/picoclaw (accessed 2026-11-25).
- **F5** — NevaMind-AI/memU repository and README. https://github.com/NevaMind-AI/memU ; service site https://memu.so ; skill entry https://memu.pro/SKILL.md (accessed 2026-11-25).
- **F6** — BerriAI/litellm repository and README. https://github.com/BerriAI/litellm (accessed 2026-11-25).
- **F7** — ModelTC/LightLLM repository and README. https://github.com/ModelTC/LightLLM (accessed 2026-11-25).
- **F8** — NVD, CVE-2026-26220. https://services.nvd.nist.gov/rest/json/cves/2.0?cveId=CVE-2026-26220 (accessed 2026-11-25).
- **F9** — NVD, CVE-2026-93839. https://services.nvd.nist.gov/rest/json/cves/2.0?cveId=CVE-2026-93839 (accessed 2026-11-25).
- **F10** — NVD, CVE-2026-16130. https://services.nvd.nist.gov/rest/json/cves/2.0?cveId=CVE-2026-16130 (accessed 2026-11-25).
- **F11** — Tailscale, *Userspace networking mode (for containers)*. https://tailscale.com/docs/concepts/userspace-networking (last validated 2025-11-12; accessed 2026-11-25).
- **F12** — OpenClaw, *Fly.io* installation guide. https://docs.openclaw.ai/install/fly (accessed 2026-11-25).
- **F13** — OpenClaw, *Cloudflare Containers* installation guide. https://docs.openclaw.ai/install/cloudflare (accessed 2026-11-25).
- **R1–R16** — See [RESEARCH_BIBLIOGRAPHY.md](RESEARCH_BIBLIOGRAPHY.md) for the AEGISCLAW literature set, including indirect prompt injection, zero-trust, SPIFFE-style identity, TLS/X.509, and reported real-world incidents.
- **B** — The four-plane blueprint supplied by the program sponsor is the *subject* of this analysis, not a primary source. Claims originating only in that text are labelled `[U]` until independently confirmed.

---

## 9. Deployment-plane addendum from the PaaS research

The earlier deployment research covered Fly.io, Railway, Render, Northflank, Cloudflare Containers, Coolify/Dokploy, Hermes Cloud, Modal and Tailscale userspace networking. That research concerns **other products**. Its value here is as a set of operational constraints any future AEGISCLAW port would have to respect. No PaaS deployment of AEGISCLAW exists.

| External constraint | AEGISCLAW implication | Status |
|---|---|---|
| Socket-based channels (Discord Gateway, WhatsApp Baileys, Telegram polling) need an always-on process; scale-to-zero drops sessions `[F12]`, `[F13]` | A future Guardian channel bridge must not be deployed on a webhook-only/sleeping runtime; current approvals remain in locally running Mission Control | **P** for channels; **A** for existing local behavior |
| Ephemeral PaaS filesystems wipe state on redeploy; state dirs must point at a persistent volume `[F12]` | Guardian DB, ledger, certificate and token state must stay on persistent volumes; the existing single-VPS compose already uses named volumes | **A** for compose; **P** for a PaaS port |
| DB-only replication is not a complete backup — config, credentials, plugins and workspaces are not restored `[F13]` | Keep the backup-restore drill as an open gap; never claim restore readiness from SQLite replication alone | **A** gap |
| Restoring older SQLite bytes breaks ratcheting channel credentials and rolls back approval state `[F13]` | Any future channel adapter needs an explicit relink/recovery procedure; no silent auto-restore of ledger or approval state | **P** |
| Managed PaaS containers lack `/dev/net/tun` and `NET_ADMIN`; Tailscale userspace mode supplies private connectivity and outbound proxying `[F11]` | Optional private path for plane 4 smart routing to a home Ollama/vLLM endpoint; the browser companion still cannot present client certificates, so Caddy must continue holding the cert | **P**; existing mTLS decision **A** |
| Private, no-public-IP deployment patterns exist `[F12]` | Aligns with `infra/Caddyfile.production` verify-only posture; the default `infra/Caddyfile` must not be used publicly | **A** config, untested live |
| CPU-only PaaS pushes inference to hosted gateways or a home GPU `[F11]`, `[F6]` | Reinforces the plane 4 blocker: a real gateway credential is required before live chat is claimed | **A** blocker |

None of `[F11]`–`[F13]` authorizes a PaaS port. Any such port must preserve Guardian custody, exact origin allowlists, the companion `verify:read` boundary, and the gateway-held client certificate described in [PRODUCTION_DEPLOYMENT.md](PRODUCTION_DEPLOYMENT.md).

---

*Guardian-enforced agent governance. Built by David Akpoviroro Oke (MrIridescent), CEO i2sltd.tech.*
