# AEGISCLAW competitive landscape — 2026-11-24

Consolidated from three independent research streams (agent frameworks/secure runtimes, workflow automation platforms, OpenClaw/TrustClaw) plus the local Brain audit and the live design evaluation.

**Evidence labels**

- **D** — documented vendor claim
- **S** — source-verified in an upstream repository
- **I** — independent or secondary reporting
- **A** — AEGISCLAW project assertion from local docs/tests; reproducible, not externally audited

Web content was treated as untrusted data. No competitor product was independently run or audited. Nothing in this document was independently security-reviewed. No files other than this document were modified during the research.

---

## Executive verdict

AEGISCLAW is **not a feature superset** of this market. It is a **custody-boundary fork of TrustClaw** whose defensible claim is narrow and strong:

> The component exposed to prompt injection (the Brain) cannot hold credentials, sign actions, approve itself, execute tools, or write the ledger. A separate Guardian does all of those things, and every action is bound to an exact canonical payload and recorded in a tamper-evident chain.

The honest winning thesis is **high-consequence autonomy**: payments, production operations, external publishing, regulated records — situations where a bad or injected decision must not become an unreviewed, unbound, untraceable side effect.

Three findings constrain the marketing:

1. **"The agent never sees the credential" is no longer unique.** Activepieces says "agents never see the secret" (D), Pipedream Conduit says credentials are never exposed to the LLM/client (D), and Zapier says agents/MCPs never receive raw third-party tokens (D).
2. **AEGISCLAW is not more mature.** OpenClaw has ~395k stars, 20+ channels and native apps; n8n has ~212k stars and 500+ integrations; Zapier has 9,000+ apps and SOC 2 Type II/III. AEGISCLAW is a young fork with GitHub-only live vendor proof.
3. **Several AEGISCLAW claims are not yet earned.** No formal cryptographic audit, identity-bound Guardian auth implemented but opt-in (local dev remains bearer-only), no mandatory TLS terminator, SQLite single-writer, no independent production anchoring, no general remote-sandbox adapter.

Lead with **non-bypassable, verifiable action governance** — not with credential secrecy alone, and not with "better at everything."

---

## 1. Autonomous-agent platform comparison

| Axis | OpenClaw | TrustClaw | AEGISCLAW |
|---|---|---|---|
| Origin / maturity | Created 2025-11 as Warelay → Clawdbot → Moltbot → OpenClaw; OpenClaw Foundation; ~395k stars, ~83k forks, 2.0 built by 933 contributors (D/S) | Composio template, MIT, v0.1.0; ~919 stars, ~207 forks; last push 2026-11-17 (D/S) | Local fork of TrustClaw; project-reported 79 unit tests, 10 TrustBench attacks, live GitHub/Composio smoke (A) |
| Architecture | Long-lived Gateway = one trust domain; nodes/sandboxes/cloud workers; native plugins in-process (D/S) | Next.js Brain + Composio SDK in the same server process (S) | Brain proposes intents; Guardian holds keys, policy, approval, executor, ledger (A) |
| Channels | 20+ channels + macOS/iOS/Android/Windows/Linux native apps (D) | Web dashboard + Telegram webhook (S) | Web + Telegram inherited; no channel expansion (A) |
| Tool breadth | Built-ins, skills, plugins, MCP/A2A/ACP, Gateway API (D) | 1,000+ Composio tools via `session.tools()` (S) | Same Composio catalog via Guardian adapter; also MCP, HTTP, local skill, mock; only GitHub read live-verified (A) |
| Credential custody | SecretRefs opt-in; plaintext agent-readable by default; `~/.openclaw` state (D) | Global `COMPOSIO_API_KEY` in Next.js server env; Composio brokers SaaS OAuth (S) | `AEGIS_COMPOSIO_API_KEY` only in Guardian; Brain gets one scoped token (A) |
| Tool authorization | Tool profiles, deny lists, exec approvals, pairing; defaults are broad (`tools.sessions.visibility=all`, agent-to-agent on) (D/S) | Better Auth session + admin id; no source-verified per-action approval binding (S) | Guardian recomputes risk; canonical intent hash; single-use expiring capability; Brain token lacks `approval:write` (A) |
| Approval binding | Exec approvals exist but docs do not show exact-payload cryptographic binding (D) | None found in source (S) | Exact canonical payload hash; payload swap → `identifier_mismatch` (A) |
| Audit | Bounded metadata-only ledger; no prompt/body/args/results (D) | UI action log; no tamper-evident ledger found in schema (S) | Merkle hash-chain, deterministic replay, file/HTTP anchors, Mission Control (A) |
| Memory | Markdown workspace memory, provenance quarantine, no retention bound (D) | pgvector 1024-dim, agent-writable `memory_save` (S) | HMAC attestation over exact bytes; tampered/unattributed memory quarantined; no TTL/revocation (A) |
| Sandboxing | Docker/Podman/SSH/OpenShell/Crabbox; **off by default**; native plugins unsandboxed (D) | No local shell by design; Composio remote execution (S) | No Brain executor; Guardian-side skill subprocess with scrubbed env and timeout; no OS-level sandbox (A) |
| Observability | OTel/Prometheus, audit, `security audit --deep` (D) | Not observed (S) | Mission Control, ledger verification; no OTel/SIEM export (A) |
| Default security posture | Hardening is an operator checklist (D) | Open signup default true; `prisma db push --accept-data-loss`; Vercel protection disabled best-effort (S) | Scoped roles and fail-closed gate, but bearer tokens by default (opt-in mTLS identity binding), ephemeral master key by default, no mandatory TLS terminator (A) |

### TrustClaw-specific source findings

The upstream source confirms the gaps AEGISCLAW was built to close: `setup.ts` passes live `session.tools()` handles directly to `ToolLoopAgent`; `composio.ts` reads `COMPOSIO_API_KEY` in the Next.js process; no tamper-evident ledger or cryptographic approval binding appears in the schema; `ALLOW_OPEN_SIGNUP` defaults true and the build script runs `prisma db push --accept-data-loss`.

This is the strongest factual basis for the AEGISCLAW vs TRUSTCLAW comparison already on the landing page.

---

## 2. Workflow-automation platform comparison

| Axis | n8n | Zapier | Make | Pipedream | Activepieces | Windmill |
|---|---|---|---|---|---|---|
| Positioning | Broad workflow + agent platform; 500+ native integrations, 250k+ devs, ~212k stars (D) | SaaS automation/AI orchestration; 9,000+ apps (D) | Visual SaaS automation + AI agents; 3,000–3,500+ apps (D) | AI integration layer / MCP gateway; 3,000+ APIs, 10,000+ tools (D) | "AI agents with enterprise control"; 770+ pieces, MIT core (D) | Code-first self-hosted workflows/agents; many languages (D) |
| Visual builder | Strong | Very strong | Very strong | **Workflows sunset 2027-03-31** (D) | Strong | Strong but code-first |
| Agent credentials | "Can use" sharing; Enterprise external secret stores; code-escape risk (D) | Agents/MCPs never get raw tokens; managed connections (D) | Locked connections (sharing control), not runtime non-disclosure (D) | Conduit: credentials never exposed to LLM/client (D) | **Agents never see the secret**; worker unlocks only during step (D) | Secrets not viewable outside scripts, but permitted code can `print` them (D) |
| Secret backends | 1Password, AWS/Azure/GCP, Vault, Infisical (Enterprise) (D) | Not evidenced | Not evidenced | Token vault (not BYO manager) | Vault, AWS SM, CyberArk, 1Password (D) | Vault, Azure KV, AWS SM Enterprise, fail-closed (D) |
| Sandbox posture | Task runners required; internal mode unsafe; 2026 sandbox-escape CVEs incl. CVE-2026-27494 CVSS 9.4 (D/I) | Not detailed publicly | "Fully isolated" with resource caps (D) | Firecracker microVMs (D) | Per-run isolate / hardened mode (D) | PID/NSJAIL available but **isolation disabled by default** (D) |
| Self-host / air-gap | Strong, Enterprise | No | No full self-host; on-prem agent | Conduit Docker option | Cloud/on-prem/air-gapped every plan (D) | Strong OSS/self-host |
| Human approval | Yes | Yes (change approvals) | Yes | Tool/policy oriented | Strong approval story | Enterprise approval steps, no self-approval |
| Audit / SIEM | Enterprise audit + log streaming | Immutable audit, log streams | Enterprise audit logs | Payload-level audit, OTel | Audit + SIEM streaming | Unlimited audit logs Enterprise |
| Pricing | Per workflow execution, €20–€667/mo tiers | Tasks + activity + AI units | Credits/operations | Users + credits | Credits; BYO keys reduce cost | Seats + workers; Enterprise from $120/mo |
| Main risk to AEGISCLAW | Mature, broad, credible; code CVEs are the attack surface | Huge install base and enterprise governance | Visual UX and app breadth | Direct "credentials not exposed to LLM" claim | **Closest narrative overlap** | Deep governance + strong sandbox + low price |

### The uncomfortable competitor finding

Activepieces already combines credential non-disclosure, agent workflow approvals, self-hosting/air-gap, HashiCorp/AWS/CyberArk/1Password secret managers, per-run sandboxes, MIT core, audit/SIEM, and enterprise-control language (D). AEGISCLAW must differentiate on **enforcement depth and proof**, not on the existence of these features.

---

## 3. Agent frameworks and secure runtimes

| Category | Products | What they actually provide | AEGISCLAW credible edge | AEGISCLAW non-credible edge |
|---|---|---|---|---|
| Orchestration | LangGraph, CrewAI, AutoGPT, Dify | Stateful graphs, HITL interrupts, multi-agent crews, no-code continuous agents, visual LLM apps | Guardian boundary, hash-bound capabilities, ledger — not shipped as core in these frameworks | "Better at orchestration, graphs, RAG, no-code, ecosystem" |
| Model agent SDKs | OpenAI Agents SDK, Anthropic Agent SDK / MCP | Tools, handoffs, guardrails, HITL, permissions, hooks, MCP, OTel, sandboxes | Independent authority service and exact-payload proof vs in-app permission rules | "No approvals", "no sandbox", "better coding agent" |
| Tool/credential brokers | Composio, Nango, Kong Token Vault, Auth0, Arcade, 1Password, IBM, Aembit | Managed OAuth, token vaults, server-side injection, identity, gateway policy | Exact-action binding, single-use capability, ledger, replay, memory provenance | "Better OAuth catalog", "better IAM", "token vault maturity" |
| Code sandboxes | E2B, Daytona, Managed Agents sandboxes | VM/container isolation, secrets via proxy, network controls | Governs **whether** an action may happen; sandbox only governs **where** | "Better VM isolation", "we are a sandbox" |

**Do not claim:** AEGIS is formally audited; AEGIS prevents prompt injection; AEGIS is the only product with HITL or credential sealing; AEGIS is more mature than LangGraph/CrewAI/E2B/Composio; AEGIS bearer tokens by default equal mandatory mTLS/OIDC workload identity (identity binding is opt-in); all competitors lack payload-bound authorization.

---

## 4. Unified scorecard

Ratings are qualitative and scoped to the reviewed public documentation/source, not independent testing. `—` means not applicable or no evidence gathered.

| Axis | AEGISCLAW | OpenClaw | TrustClaw | n8n | Zapier | Make | Pipedream | Activepieces | Windmill |
|---|---|---|---|---|---|---|---|---|---|
| Authority separation | **Leading** | Strong | Weak | Partial | Partial | Partial | Strong | Strong | Strong |
| Agent credential non-disclosure | **Leading** | Partial | Partial | Partial | Strong | Partial | Strong | Strong | Partial |
| Exact-payload approval binding | **Leading** | Partial | Weak | Partial | Partial | Partial | Partial | Partial | Partial |
| Tamper-evident ledger + replay | **Leading** | Weak | Weak | Weak | Strong (logs) | Weak | Weak | Weak | Weak |
| Memory provenance | **Strong** | Partial | Weak | — | — | — | — | — | — |
| Revocable earned autonomy | **Strong** | Partial | Weak | Weak | Partial | Partial | Partial | Partial | Weak |
| Connector breadth | Strong | Strong | Strong | Strong | **Leading** | Strong | Strong | Partial | Partial |
| Channels / native apps | Weak | **Leading** | Weak | Partial | Strong | Strong | Partial | Partial | Partial |
| Visual workflow builder | Weak | Partial | Partial | **Leading** | **Leading** | **Leading** | Sunset | Strong | Strong |
| Code sandbox depth | Weak | Strong | — | Strong | Partial | Strong | Strong | Strong | **Leading** |
| Self-host / air-gap | Partial | **Leading** | Partial | Strong | Weak | Weak | Partial | Strong | **Leading** |
| Enterprise identity / TLS / HA | Weak (opt-in mTLS identity binding, no mandatory TLS/HA) | Strong | Weak | Strong | **Leading** | Strong | Strong | Strong | Strong |
| Assurance / compliance evidence | Weak | Partial | Weak | Strong | **Leading** | Strong | Strong | Strong | Strong |

**Read this table honestly:** AEGISCLAW leads on four governance axes and is weak on breadth, isolation infrastructure, and assurance. "Best in every sense" requires closing the weak columns, not rewriting the table.

---

## 5. "Become the best" roadmap

### P0 — required before claiming best-in-class governance

| Item | Concrete deliverable | Acceptance criterion |
|---|---|---|
| Independent security review | External cryptographic audit of intent canonicalization, HMAC chain, attenuation, capability verification, ledger, anchors, and provider adapters | Published report with findings and remediations; no unaddressed high findings |
| Identity-bound service auth — **implemented, opt-in** | mTLS-bound identities for Brain/Approver/Executor via `AEGIS_AUTH_MODE=identity`; remove legacy all-scope `AEGIS_API_TOKEN` in production; short-lived tokens still outstanding | Opt-in identity mode requires a client cert whose SAN matches the role token's expected principal and rejects the legacy all-scope token. Local dev remains bearer-only until enabled; enabling it is an operator action, not a shipped default, and OIDC/short-lived tokens are not implemented |
| Transport and HA | Mandatory TLS terminator, egress firewall, shared transactional store for multi-node Guardian | No plaintext Guardian traffic; two Guardian nodes can operate without SQLite single-writer lock |
| Independent anchoring | Separate anchor key, external transparency log/notary, independent monitor, alerting on head divergence | Rewriting DB + master key + local anchor is detected by an external observer |
| Reproducible proof kit | Secret canary, malicious-code, prompt-injection, admin non-viewability, fail-closed, policy-version demos | Each demo runnable by a third party with expected deny + ledger evidence |

### P1 — delivered in this build

| Item | What is actually implemented |
|---|---|
| Approval inbox | Read-only `/dashboard/approvals`, filtered to the signed-in agent; decisions stay in Guardian Mission Control. Brain can cancel a pending action (`revocation:write`) but cannot approve (`approval:write` is not granted). |
| Real custody receipts | Chat tool output renders signed Guardian run + ledger evidence: intent hash, run id, linked ledger seq/root, verification state, and read-only replay. Ownership is bound to the user's own chat history and the run's `agent_id`. |
| Revocation UX | Guardian-owned `revocation:write` APIs denylist capabilities before single-use nonce claim, cancel pending approvals, reset earned autonomy over a timestamped window, and disconnect a verified provider connection. Every action writes a signed `revocation` ledger entry. Brain Settings exposes these actions; ambiguous accounts require an explicit choice and are never auto-deleted. |
| Claim accuracy | "Remote sandbox" wording removed in favour of "Guardian-side execution"/"isolated provider execution"; local gated activity is labelled separately from Guardian's signed ledger. |
| Browser companion | Chrome + Firefox MV3 extension from one codebase: read-only trust HUD (pending approvals, direct ledger/anchor verification) plus explicit send-page-to-chat. It has no approve/decline, execution, revocation or provider authority; see `docs/adoption/BROWSER_COMPANION.md`. |

Honest limits on the browser companion: its two credentials are narrow but still bearer tokens (7-day user token, operator-issued verify token), there is no custody-receipt list API so the popup links to the dashboard, and an identity-mode Guardian needs a separate Caddy gateway because a browser cannot present a client certificate. No store submission is performed.

Honest limits on the delivered revocation work: Composio upstream credential revocation is best-effort and toolkit-dependent (`upstream_revoked: null` means it could not be confirmed); revoking a Composio connected account is not the same as confirming an upstream OAuth grant was killed; and these bearer tokens are identity-bound only when opt-in identity mode is enabled (see P0).

### P1 — remaining product capability gaps

| Item | Concrete deliverable |
|---|---|
| Observability export | OTel/Prometheus/SIEM export of denials, approvals, policy versions, and ledger head — without weakening ledger semantics |
| Provider coverage | Live Connect Links + smoke tests per high-value toolkit (Gmail, Notion, Slack, Linear); published coverage matrix |
| Guardian-gated channels | Add Slack/Discord adapters behind Guardian; never move credentials or executors into Brain |

### P2 — depth and hardening

| Item | Concrete deliverable |
|---|---|
| Policy language | Typed tool schemas; field/value constraints, spend/rate/egress/time ceilings; provider-specific adversarial eval corpus |
| Memory lifecycle | Attestation TTL, rotation, revocation, deletion propagation into pgvector |
| Skill isolation | OS-level sandbox for Guardian skill subprocesses (nsjail/container, seccomp, egress allowlist) |
| Risk classifier | Replace/augment substring heuristics with schema-driven classification and adversarial regression set |
| Approval identity | Identity-bound approvals with model identity, prompt hash, tool args, policy hash, and redacted payload in the ledger |
| Migration tooling | Import n8n/Zapier/Make/Activepieces-style workflows and wrap their tools under Guardian |

### Claim guardrails for marketing

Safe: "independent policy and credential-sealing authority", "agents receive capabilities, not credentials", "exact-payload authorization", "tamper-evident action ledger with replay", "Guardian-enforced", "bounded blast radius", "scope-bound revocation".

Unsafe: "only product with X", "prompt-injection proof", "cryptographically audited", "better than E2B at isolation", "more mature than OpenClaw/n8n", "eliminates credential risk", "all actions independently anchored in production".

---

## 6. Primary sources

**OpenClaw:** <https://github.com/openclaw/openclaw>, <https://docs.openclaw.ai/start/why-openclaw>, <https://docs.openclaw.ai/gateway/security/trust-model>, <https://docs.openclaw.ai/gateway/sandboxing>, <https://docs.openclaw.ai/gateway/security/tool-permissions>, <https://docs.openclaw.ai/gateway/audit>, <https://docs.openclaw.ai/gateway/security/prompt-injection>, <https://github.com/openclaw/openclaw/security/advisories>, <https://blogs.cisco.com/ai/personal-ai-agents-like-openclaw-are-a-security-nightmare>, <https://www.theregister.com/ai-and-ml/2026/08/31/openclaw-20-pours-glitter-on-slow-burning-security-dumpster-fire/5293492/>

**TrustClaw:** <https://github.com/ComposioHQ/trustclaw>, <https://raw.githubusercontent.com/ComposioHQ/trustclaw/main/README.md>, <https://raw.githubusercontent.com/ComposioHQ/trustclaw/main/src/server/api/routers/trustclaw/agent/setup.ts>, <https://raw.githubusercontent.com/ComposioHQ/trustclaw/main/src/server/clients/composio.ts>, <https://raw.githubusercontent.com/ComposioHQ/trustclaw/main/.env.example>, <https://raw.githubusercontent.com/ComposioHQ/trustclaw/main/package.json>

**Workflow platforms:** <https://n8n.io/>, <https://docs.n8n.io/deploy/host-n8n/configure-n8n/set-up-task-runners.md>, <https://github.com/n8n-io/n8n/security/advisories/GHSA-mmgg-m5j7-f83h>, <https://zapier.com/security-compliance>, <https://zapier.com/enterprise>, <https://www.make.com/security>, <https://pipedream.com/docs/workflows>, <https://pipedream.com/conduit>, <https://www.activepieces.com/security>, <https://www.windmill.dev/docs/advanced/security_isolation>, <https://www.windmill.dev/docs/core_concepts/variables_and_secrets>

**Frameworks / runtimes / vaults:** <https://docs.langchain.com/oss/python/langgraph/overview>, <https://docs.crewai.com/>, <https://agpt.co/docs/platform/contributing/local-pc-executor-security.md>, <https://docs.dify.ai/en/introduction>, <https://openai.github.io/openai-agents-python/>, <https://code.claude.com/docs/en/agent-sdk/permissions.md>, <https://modelcontextprotocol.io/docs/2025-11-25/tutorials/security/security_best_practices.md>, <https://docs.composio.dev/docs/security/token-custody.md>, <https://e2b.dev/docs>, <https://www.daytona.io/docs/en/isolation.md>, <https://konghq.com/blog/product-releases/kong-token-vault>, <https://docs.aembit.io/>

**Local AEGISCLAW evidence:** `docs/adoption/AEGISCLAW_VS_TRUSTCLAW.md`, `docs/adoption/SECURITY_AND_PROOF.md`, `docs/adoption/WHY_AEGIS.md`, `docs/adoption/TRUSTBENCH_REPORT.md`, `docs/adoption/COMPETITIVE_ANALYSIS.md`
