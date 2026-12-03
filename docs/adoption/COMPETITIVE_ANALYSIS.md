# Competitive analysis — scored, sourced, and honest

## 0. Methodology

### What we actually audited

- **TrustClaw** — full read-only source audit of the original TrustClaw checkout, now ported into `apps/brain`. Every TrustClaw claim below cites the original path for traceability.
- **AEGIS** — the code in `trustclaw-aegis/`, verified by 79 unit tests, cross-language parity, an 8-check scoped-token live proof and 10 executable attacks.
- **Everything else** — scored from publicly described positioning and general architecture. These cells are marked **[P]**. We did not run, exploit, or inspect those products, and we make **no claims about their specific defects**.

### Rubric

Each criterion is scored 0–2:

| Score | Meaning |
|---|---|
| 0 | absent |
| 1 | partial, procedural, UI-level or configurable |
| 2 | enforced in architecture, cryptographically or structurally |

Rubric dimensions are chosen for **accountability of autonomous actions**, not general product quality. A product can score 0 here and still be an excellent chat assistant or automation tool.

---

## 1. Scorecard

| # | Criterion | AEGIS (Phase 4) | TrustClaw (audited) | OpenClaw-style [P] | MCP / orchestration libs [P] | No-code / RPA [P] |
|---|---|---:|---:|---:|---:|---:|
| 1 | Credentials absent from model process | **2** | 0 | 1 | 0 | 1 |
| 2 | Executors absent from model process | **2** | 0 | 1 | 0 | 2 |
| 3 | Approval bound to exact payload hash | **2** | 0 | 0 | 0 | 0 |
| 4 | Single-use + expiry enforcement | **2** | 0 | 0 | 0 | 0 |
| 5 | Downgrade-resistant risk classification | **2** | 0 | 0 | 1 | 0 |
| 6 | Tamper-evident action ledger | **2** | 0 | 0 | 0 | 1 |
| 7 | Earned statistical autonomy | **2** *(Wilson bound, auto-revoking)* | 0 | 0 | 0 | 0 |
| 8 | M-of-N quorum for high risk | **2** *(distinct approvers)* | 0 | 0 | 0 | 1 |
| 9 | Real provider / skill breadth | **2** *(see note)* | **2** | **2** | **2** | **2** |
| 10 | Automated tests around the trust boundary | **2** | 0 | 1 | 1 | 1 |
| | **Accountability total (/20)** | **20** | **2** | **5** | **4** | **6** |
| | **Agentic reasoning fit** | ✅ | ✅ | ✅ | ✅ | ❌ |

**Note on criterion 9 (formerly the weakest cell).** It previously scored 0 because the only connectors were deterministic mocks. Phase 2 adds real transports: a Composio REST adapter that discovers tools dynamically from the same upstream catalog, an MCP JSON-RPC adapter, an OpenClaw-style local skill adapter (argv from a trusted manifest, stdin JSON, scrubbed env, timeout), and a generic HTTP adapter. Composio and MCP are exercised in CI against local HTTP doubles — real HTTP round trips through the real adapters. The skill adapter is exercised as a real subprocess from a trusted manifest. What is **not** present in this workspace is a live Composio API key, so the upstream catalog count has not been smoke-tested against the vendor. The architectural gap is closed: adding a provider no longer requires changes to the Brain or the trust protocol.

**Interpretation:** AEGIS no longer trades accountability for breadth. Provider integrations now plug into `ProviderRegistry` and inherit hash-bound approval, scoped tokens, single-use capabilities and ledgering automatically. Phase 3/4 did not change this rubric's ten criteria; it added the operational proof — replay, Mission Control state/UI, external anchors, approval notifications and a deploy validator — documented in [PHASE3_4_EVIDENCE.md](PHASE3_4_EVIDENCE.md).

---

## 2. TrustClaw — detailed findings (audited)

| Area | Finding | Source | AEGIS answer |
|---|---|---|---|
| Tool custody | Per-user Composio session created and tools loaded inside the agent setup; `ToolLoopAgent` runs them directly | `src/server/api/routers/trustclaw/agent/setup.ts:74-294` | `guardianGate()` accepts only a tool name; executors live in Guardian `ProviderRegistry` |
| Credential custody | Global `COMPOSIO_API_KEY` + per-user sessions; glen keys encrypted with `BETTER_AUTH_SECRET` | `src/server/clients/composio.ts`, `src/server/api/routers/trustclaw/saveGlenConnection.ts` | Vault and master key are process-local to Guardian; Brain has no key material |
| Credential rotation hazard | Rotating `BETTER_AUTH_SECRET` can make stored glen keys undecryptable | `saveGlenConnection.ts:48-58`, `clients/glen.ts` | Capabilities expire; key envelopes are a Guardian concern, not coupled to web auth |
| Approval binding | No hash-bound intent/approval mechanism found anywhere in tree | full-tree search | `intent_hash` + HMAC caveat chain + atomic nonce |
| Audit | Application logs; no Merkle/action ledger | `Message`/`CronJob` schema only | `ledger` table + `verify_ledger` |
| Cost containment | 100-step tool loop, Redis rate limits, no hard monthly cap; README recommends adding one | `README.md:125-140` | Per-action capability ceiling plus Phase 2 autonomy ceilings |
| Test coverage | No `*.test.*` / `*.spec.*` files found | full-tree search | 79 unit tests + 10 executable attacks + 8-check scoped live e2e |
| Deployment safety | `pnpm build` runs `prisma db push --accept-data-loss` | `package.json:25` | Guardian DB migrations are explicit; build does not mutate data |
| Cron auth | Bearer check skipped when `NODE_ENV=development` | `src/app/api/cron/trustclaw/route.ts:35-58` | Guardian refuses non-loopback bind without token |
| Chat auth path | `getAuthenticatedInstance()` throws `TRPCError`, making the `if (!authResult)` 401 branch effectively dead | `src/app/api/chat/route.ts:24-49` | Single auth check in HTTP handler before routing |
| Docs drift | `CLAUDE.md` claims minute cron, absent scripts, different Composio signature | `CLAUDE.md` vs `vercel.json` (daily) | Adoption docs cite runnable commands only |
| CLI hygiene | `cli/package.json` 0.4.0 vs `cli/src/index.ts` reports 0.1.0 | those files | Version is read from package metadata; dependency-free validator rejects unsafe config |
| Role separation | No per-route credential scopes; cron has a single bearer check | `src/app/api/cron/trustclaw/route.ts` | `read` / `intent:write` / `approval:write` / `execution:write` / `provider:auth` — the Brain token cannot approve |

### Why a TrustClaw patch would not be equivalent

An approval dialog added to TrustClaw's UI would still leave the model holding live tool handles (finding 1) and credentials in the runtime (finding 2). The model could be steered to choose a different tool or different arguments before any UI step. AEGIS removes the handles entirely: there is no function in the Brain to call.

---

## 3. OpenClaw-style assistants [PUBLIC INFO — VERIFY]

Reported strengths worth acknowledging: local-first execution, broad messaging coverage, large skill/plugin ecosystems, strong community momentum. These are genuine advantages in reach and convenience.

The accountability question remains: **does the skill runtime share a process and credential store with the reasoning loop?** If yes, then:

- a larger skill marketplace increases the number of injection targets;
- "it ran on my machine" proves *ownership of infrastructure*, not *authorization of the action*;
- approval is typically a chat convention, not a signature bound to exact arguments.

AEGIS is not a competitor to the skill ecosystem — it is a governance layer that any skill can plug into. Register a skill in `ProviderRegistry`; it then inherits hash-bound approval, single-use capabilities and ledgering without rewriting the skill.

**Before publishing:** verify current upstream architecture for tool execution, credential storage and approval implementation, and update this section with citations.

---

## 4. Other categories [PUBLIC INFO — VERIFY]

### MCP tool servers
Strong standard for tool discovery and invocation. Typical authorization is per-server/per-tool grant. What is usually missing: binding approval to the *exact* argument payload, one-time use, and an action ledger. A prompt injection that changes `amount` after a generic "email tool allowed" grant still executes.

### Orchestration libraries
LangGraph, CrewAI, AutoGen and similar are developer frameworks. They give you graphs and agents, not a custody boundary. Credentials and tool handles commonly live in the same process as the model. Their strength is flexibility; their scope stops before enforcement.

### No-code automation
Zapier/n8n style tools have mature app OAuth and deterministic execution — genuinely good custody, poor agentic reasoning. They are the right answer when the workflow is fixed. They become the wrong answer when the agent must decide *what* action to take under ambiguity, because their approval model is a workflow step, not a payload-bound signature.

### RPA
Service accounts, audit logs, strong process automation. Credentials typically live with the bot, and logs are records rather than tamper-evident proofs. RPA is deterministic; it does not face LLM injection, but it also cannot reason.

---

## 5. Reproduce the audit findings yourself

TrustClaw findings are checkable in this workspace:

```powershell
cd trustclaw-main   # the sibling folder
Get-ChildItem -Recurse -Include *.test.*,*.spec.*     # no test suite
Select-String -Path package.json -Pattern 'db push'   # build mutates DB
Get-Content vercel.json                               # daily cron, not per-minute
Select-String -Recurse -Pattern 'ToolLoopAgent'       # live tools in agent runtime
```

AEGIS claims:

```powershell
cd trustclaw-aegis
node scripts/test-all.mjs
node scripts/e2e-phase1.mjs
node scripts/report-benchmark.mjs
```

If you can run these two commands and the evidence does not change your assessment, we do not deserve your adoption.

---

## 6. What would change our mind

We consider the following fair reasons to reject AEGIS:

- You need Connect Links for each toolkit you intend to use before trusting the Composio adapter end to end; GitHub discovery and a Guardian-gated read are already verified with a real key (`pnpm smoke:github`).
- Your agent only performs read-only actions — the custody boundary buys little.
- You already implemented an external policy engine with equivalent payload binding and ledgering (in which case: publish it, we would like to integrate).
- You need an independently operated transparency log before trusting ledger anchoring; file and HTTP checkpoints ship, but the HTTP mode has only been exercised against a local capture server.
- Your threat model trusts the model and the tool runtime completely.

---

## 7. Bottom line

TrustClaw is a more mature *agent product*. OpenClaw-style assistants have broader *channel and skill reach*. Conventional automation has better *integration breadth*. AEGIS is the only option here whose architecture makes an unreviewed, hash-mismatched side effect **impossible rather than merely discouraged**.

If your agent can touch money, production, customer data or public channels, that difference is the whole ballgame.
