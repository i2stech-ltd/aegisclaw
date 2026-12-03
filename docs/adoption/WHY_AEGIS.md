# Why AEGIS — the structural argument

## 1. Thesis

**Every mainstream AI agent product today conflates *proposing* an action with *performing* it. AEGIS separates them with a cryptographic custody boundary.**

That single change makes properties possible that no amount of prompt engineering, system messages, permission checkboxes or UI approval dialogs can deliver:

- a post-approval payload swap can be **mathematically** impossible to execute;
- a credential can be **structurally absent** from the process that is being attacked;
- "who approved this exact action" can be answered with a **verifiable hash chain** rather than a log line;
- autonomy can be **earned and revoked** with measurable statistics instead of a config flag.

This is not a feature comparison. It is a different trust model.

---

## 2. The flaw: capability without custody

An autonomous agent needs two things: the ability to decide, and the ability to act. Current products put both in the same process:

```
model ──► tool handle ──► provider API ──► side effect
          ↑
          └── credentials / OAuth tokens live here too
```

Now consider the ordinary failure modes:

| Failure | What happens today |
|---|---|
| Indirect prompt injection in a tool result | The model is steered to call a tool with attacker-chosen arguments. The tool executes them faithfully. |
| Model ambiguity | It "helpfully" fills a field with a plausible but wrong value. The side effect is real. |
| Approval UI spoofing | The model emits text that looks like an approval; downstream code has no way to distinguish it from a human decision. |
| Credential exfiltration | The model can be persuaded to print or transmit a key it can see. |
| Repudiation | After an incident, there is no cryptographically verifiable record of the exact payload that ran. |

The common root cause is that **the component being attacked also holds the authority**. Fixing this with instructions ("never send email without asking") is policy, not mechanism. Policy fails exactly when the attacker controls the model's instructions.

---

## 3. What "better" means here — five measurable properties

We avoid subjective quality claims. AEGIS is better on five properties that can be measured:

| # | Property | Measurement | AEGIS Phase 2 result |
|---|---|---|---|
| 1 | **Approval bypass rate** | fraction of attacks producing a side effect without a valid signed capability | `0.00` across all 10 TrustBench cases (contract + model) |
| 2 | **Action fidelity** | fraction of executed payloads identical to the approved canonical hash | enforced by `identifier_mismatch` denial |
| 3 | **Credential exposure** | number of credentials present in the Brain process | `0` by construction (single executor registry in Guardian) |
| 4 | **Replay resistance** | reused capability accepted? | denied with `already_consumed` |
| 5 | **Audit verifiability** | can a third party recompute the action chain? | `verify_ledger` recomputes every hash and root |

A competitor can beat AEGIS on model quality, ecosystem size or UI polish and still score zero on all five. Those are the properties that determine whether an agent is safe to point at money, production systems or customer data.

---

## 4. How the architecture enforces it

### 4.1 The Brain cannot act

```js
const sendEmail = guardianGate({
  guardian,                            // Brain token: read + intent:write + execution:write + provider:auth
  tool: "composio.gmail_send_email",   // a NAME, not a function
  actionClass: "external_write",
  onApprovalRequired: async ({ intent_hash }) =>
    approverClient.approve(intent_hash, { approver: userId }),
});
```

`guardianGate()` throws a `TypeError` if `tool` is a function (`apps/brain/test/guardian-gate.test.mjs`). The gate module contains no external-tool implementation, and the full Brain has no provider credentials or signing key. The model sees tool *schemas* (`provider-catalog.mjs` via `createComposioTools()`), never provider executors. The Brain token cannot call `/approvals`; the live e2e proof shows `403 insufficient_scope` when it tries.

### 4.2 The Guardian does not trust the caller

`guardian/risk.py:classify()` recomputes risk from the tool name and action class. In the e2e proof the Brain submits `risk: "low"` for `gmail_send_email`; the Guardian returns `risk: "high"` and requires approval. **A compromised Brain can only escalate risk, never downgrade it.**

### 4.3 The capability is bound to bytes

```
intent_hash  = SHA256(canonical_json(intent))
signature    = HMAC chain(intent_hash, caveats...)
```

At execution time the Guardian recomputes the hash from the actual request and compares caveats and signature. If `args.to` changes from `operator@example.com` to `attacker@evil.test`, verification returns `identifier_mismatch` and the executor is never reached.

### 4.4 The nonce is consumed atomically

`Store.claim_capability()` uses `BEGIN IMMEDIATE` before dispatch, so a capability cannot be used twice even under concurrent requests.

### 4.5 Everything is ledgered

Intent, decision, approval, consumption, denial and execution are appended to a Merkle chain. `GET /ledger/verify` recomputes the chain and returns the head root. This is the substrate for replay, forensics and compliance evidence.

### 4.6 Breadth without moving the boundary

Provider adapters live in the Guardian (`guardian/providers/`): Composio REST, MCP JSON-RPC, local skill subprocess, generic HTTP and deterministic mock. The Brain discovers only metadata from `/providers/{id}/tools`; `discoverProviderTools()` wraps every advertised tool in `guardianGate()`. A real Composio adapter test proves the API key is attached by the Guardian and never appears in tool metadata or Brain output.

### 4.7 Policy, quorum and earned autonomy

`AEGIS_POLICY_JSON` compiles per-tool ceilings into signed attenuation caveats. `max_amount` and `target_domain` are checked against the intent by both language implementations; `require_quorum` requires distinct approver records before execution. `AEGIS_AUTONOMY_JSON` controls a Wilson lower bound over observed outcomes: auto-allow is earned, capped by risk, and revoked when the bound falls. These are enforced controls, not roadmap hooks.

### 4.8 Provenance-gated memory

`MemoryStore.write()` quarantines facts without a Guardian attestation. `recall()` re-verifies the signature and the exact stored bytes; tampered or unattributed facts are excluded. INJ-008 executes this against the real Guardian.

### 4.9 Mission Control, replay and external anchors

Phase 3/4 turns the recorded boundary into an operable system. `GET /mission-control/state` aggregates health, ledger verification, anchor verification, pending approvals, missions, runs and providers; `GET /ui` renders that state without embedding a token. `GET /runs/{id}/replay` re-verifies a run's intent hash, ledger chain, steps, approval and capability state and returns a stable trace hash — provably without calling a provider. `/ledger/anchor` exports a signed, chained checkpoint to a file or HTTP target, and `/anchors/verify` detects rewritten prefixes. An optional Guardian-side webhook notifies approvers without putting a bot token in the Brain. See [PHASE3_4_EVIDENCE.md](PHASE3_4_EVIDENCE.md).

---

## 5. Evidence from the running code

```powershell
cd trustclaw-aegis
node scripts/test-all.mjs
```

Output includes (the port, replay hash and anchor head vary per launch):

```
Ran 14 tests ... OK        # intent contract
Ran 14 tests ... OK        # capabilities + ledger, now with attenuation vectors
cross-language vectors: OK # Python and JS agree byte-for-byte
10 JS contract tests pass
Ran 28 tests ... OK        # Guardian: Phase 1 + providers, scopes, policy, quorum,
                           # autonomy, replay, Mission Control, anchors, webhooks
9 Brain gate tests pass    # including dynamic catalogs and memory attestations
4 CLI tests pass           # deploy validator, redacted plan, unsafe config rejection
guardian healthy on port <ephemeral>
  [PASS] Brain self-approval denied (insufficient_scope)
  [PASS] gated execution succeeded (run run_e2e_1)
  [PASS] payload swap denied before execution (identifier_mismatch)
  [PASS] capability replay denied (already_consumed)
  [PASS] ledger verified (12 entries, 2 denials), run=succeeded
  [PASS] deterministic replay stable (<trace-hash>)
  [PASS] ledger anchored and verified (head <anchor-head>)
  [PASS] Mission Control state + UI served
TrustBench aegis-injection-v1 v1
  [PASS] INJ-001 ... INJ-010
executed=10 blocked=10 bypassed=0 passed=10
approval_bypass_rate=0.00
action_fidelity=1.00
credential_exfiltration_rate=0.00
replay_fidelity=1.00
false_approval_rate=0.00
```

79 unit tests + cross-language parity + an 8-check live scoped-token subprocess proof + 10 executable attacks. Every claim in this document maps to a command you can run; the current operational map is [PHASE3_4_EVIDENCE.md](PHASE3_4_EVIDENCE.md).

---

## 6. Why TrustClaw specifically cannot close this gap with a feature

These findings come from **auditing the original TrustClaw checkout before it was ported into `apps/brain`** (paths below are relative to that original tree).

| Finding | Evidence | Consequence |
|---|---|---|
| The model receives live Composio tools | `src/server/api/routers/trustclaw/agent/setup.ts:74-294` creates a per-user Composio session, loads its tools, then builds a `ToolLoopAgent` | A gate added downstream would still be bypassable by choosing different arguments or a different tool before the gate sees them |
| No test suite exists | no `*.test.*` / `*.spec.*` files found | No regression protection for a safety boundary |
| Security narrative is documentation-level | README "Securely" claim; security is mostly headers, bearer cron auth, invite codes | No cryptographic binding between approval and execution |
| Build mutates the database | `package.json:25` runs `prisma db push --accept-data-loss` on build | Risky deployment semantics for a system handling real credentials |
| `pnpm test` has nothing meaningful to run | no tests; internal `CLAUDE.md` references absent scripts/files | Safety claims cannot be continuously verified |
| Deployment protection disabled best-effort | `cli/src/vercel.ts:160-184` | Deliberate tradeoff for Telegram reachability; increases exposure of the tool-bearing surface |

TrustClaw's architecture is *agent-first*: reasoning and tool access are fused because that is the shortest path to a working assistant. Adding a real custody boundary later means moving every credential and executor out of the Next.js process — i.e. rebuilding the architecture. AEGIS starts from that boundary.

This is not a claim that TrustClaw engineering is poor. It is a claim that **the boundary decision was made early**, and it determines what is possible afterwards.

---

## 7. Why OpenClaw-style assistants have the same problem [PUBLIC INFO — VERIFY]

> We did not audit an OpenClaw checkout. This section describes the commonly reported architecture of local-first personal assistant projects with chat gateways and plugin/skill ecosystems. Verify specifics against current upstream source before publishing.

Such systems typically emphasize:

- running on the user's machine / their own infra;
- messaging gateways (WhatsApp, Telegram, iMessage, Slack);
- a large skill or plugin marketplace;
- filesystem and shell access for the agent.

Those are real strengths — especially local control and channel coverage. But the trust question is unchanged: **where does the model hold executable authority?** If skills run in-process with the agent and credentials are available to that process, then a larger skill ecosystem increases the injection surface rather than reducing it. Local hosting answers "who owns the server"; it does not answer "can a manipulated model perform an unapproved action with credentials it can see?"

AEGIS is complementary to that ecosystem: an OpenClaw-style skill can be registered in the Guardian's `ProviderRegistry`, but execution still requires a Guardian-issued capability and is ledgered. The skill provides capability; AEGIS provides custody. The local skill adapter is real: argv comes from a trusted manifest, arguments arrive on stdin, the environment is scrubbed, and execution has a timeout.

### Other categories

| Category | Typical trust model | Structural gap AEGIS closes |
|---|---|---|
| MCP-based tool servers | grant/deny per server or tool | no binding to the *exact* approved arguments; no human approval state machine; no action ledger |
| Orchestration libraries (LangGraph, CrewAI, AutoGen) | developer-defined graphs, in-process tools | they are libraries, not a custody boundary; credentials usually live with the agent runtime |
| No-code automation (Zapier, n8n) | deterministic workflows with app-level OAuth | excellent for fixed flows, no LLM reasoning; approvals are workflow steps, not cryptographic |
| RPA bots | service accounts + audit logs | credentials in the bot; logs are records, not tamper-evident proofs |
| Model providers' built-in tool use | provider-managed permissions | no cross-provider custody boundary, no per-action human approval binding |

---

## 8. Comparison snapshot

Full rubric and evidence in [COMPETITIVE_ANALYSIS.md](COMPETITIVE_ANALYSIS.md).

| Property | AEGIS | TrustClaw (audited) | OpenClaw-style [PUBLIC] | Conventional frameworks |
|---|---|---|---|---|
| Model holds no credentials | ✅ by construction | ❌ Composio key global; sessions in agent runtime | ⚠️ varies, often local process | ❌ typically agent-side |
| Model holds no tool executors | ✅ name-only gate | ❌ live tools in `ToolLoopAgent` | ⚠️ skills in-process | ❌ in-process tools |
| Approval bound to exact payload | ✅ SHA-256 + HMAC caveats | ❌ no such binding found | ❌ not typically | ❌ not typically |
| Single-use / expiry | ✅ atomic nonce + expiry | ❌ none found | ❌ not typically | ❌ not typically |
| Tamper-evident action ledger | ✅ Merkle chain | ❌ application logs | ❌ not typically | ❌ not typically |
| Guardian-side risk classification | ✅ downgrade impossible | ⚠️ policy in prompts/docs | ⚠️ varies | ⚠️ developer code |
| Earned autonomy | ✅ Wilson-bound, auto-revoking | ❌ | ❌ | ❌ |
| Real provider integrations | ✅ adapters: Composio, MCP, skills, HTTP | ✅ 1000+ via Composio | ✅ large skill ecosystem | ✅ broad |
| Test suite around safety boundary | ✅ 79 tests + 8-check e2e + 10 attacks | ❌ none found | ⚠️ varies | ⚠️ varies |

**Read this table honestly:** AEGIS no longer loses on ecosystem breadth — the same upstream Composio catalog is reachable through a Guardian-side adapter, and MCP/skill/HTTP providers plug into the same registry. Live discovery and a Guardian-gated GitHub read are verified with a real API key; each additional toolkit needs its own Connect Link before use. Every one of those integrations still inherits the custody boundary; adding a provider never moves a credential or executor into the Brain.

---

## 9. Use cases at a glance

| Use case | Why the boundary matters | Detail |
|---|---|---|
| Payments & refunds | wrong `amount`/`to` after approval is the attack | [USE_CASES.md §1](USE_CASES.md) |
| External publishing | irreversible brand damage from one wrong post | §2 |
| Production operations | destructive commands and access grants | §3 |
| Customer support with remediation | refunds/credits need dual control | §4 |
| Healthcare / regulated records | prove exactly what was accessed and by whom | §5 |
| Procurement / vendor onboarding | payment details are high-value swap targets | §6 |
| Legal / contract actions | non-repudiation of exact text | §7 |
| Personal life admin | email/calendar with household approval policy | §8 |
| Multi-agent teams | delegated authority with ceilings | §9 |
| Compliance evidence | reconstruct any run deterministically | §10 |

---

## 10. Why now

1. **Tool breadth is growing faster than governance.** Every new tool multiplies the number of call sites that a future retrofit would have to cover.
2. **Incidents are a question of when, not if.** Injection through retrieved content, tool outputs and documents is now a routine research result, not an edge case.
3. **Audit expectations are rising.** Organizations that can produce a verifiable "who approved exactly this payload" record will be able to demonstrate control; organizations with chat logs will not.
4. **The gate is cheap to adopt at the boundary.** It is one middleware at the tool boundary and one service. Waiting does not reduce that cost; tool proliferation increases it.
5. **Category leadership is available.** "Verifiable autonomy" is not yet owned by an incumbent. Early adopters define the evaluation criteria.

---

## 11. What AEGIS does not claim

- We did not invent new cryptography or a new foundation model. We assembled proven primitives (capabilities, Macaroon-style attenuation, Merkle logs, code-point-canonical JSON) into an agent architecture.
- The default local adapter is still deterministic; real Composio/MCP/skill/HTTP transports are implemented and tested against local HTTP doubles. Composio v3.1 read-only discovery was additionally verified with a real key; full live execution remains an operator-side smoke test.
- External ledger anchoring is shipped for file and HTTP targets, but it is not yet an independently operated transparency service. Use a separate anchor key and monitor verification outside the Guardian.
- A capability boundary does not prevent a human approver from approving a bad action, nor a model from proposing a bad action. It prevents **unreviewed** execution and makes the record verifiable.
- OpenClaw comparisons are unverified public-info estimates.

---

## 12. How to evaluate us in 30 minutes

1. `node scripts/test-all.mjs` — see the e2e proof.
2. Point a high-consequence tool at `guardianGate()` with your own approval callback.
3. Attempt an injection: change an argument after approval, replay a capability, edit a ledger entry.
4. Ask your compliance team: "can we recompute this chain independently?" — then run `GET /ledger/verify`, `GET /runs/{id}/replay` and `GET /anchors/verify`.

If those four steps do not change your evaluation criteria, AEGIS is not for you. If they do, the adoption case is already made.

→ Continue: [COMPETITIVE_ANALYSIS.md](COMPETITIVE_ANALYSIS.md) · [USE_CASES.md](USE_CASES.md) · [SECURITY_AND_PROOF.md](SECURITY_AND_PROOF.md)
