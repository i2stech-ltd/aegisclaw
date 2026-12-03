# Why adopt TrustClaw AEGIS now — executive brief

## The problem in one paragraph

AI agents are being shipped with **tool access but no custody chain**. The model can send email, move money, publish content and change production systems; the "safety" is a system prompt, a documentation claim, or a permission checkbox. When a tool result contains injected instructions, when a model misreads an argument, or when a user asks for something irreversible, there is no architectural barrier between *intention* and *side effect*. TrustClaw's own README says "Securely" — but in the audited source the model receives Composio tools directly inside `prepareAgentRun()`.

## What AEGIS changes

AEGIS splits the product into two processes with a hard boundary:

- **Brain** — reasoning, memory, chat, Telegram, cron. Holds **no credentials, no signing key, and no tool implementation**.
- **Guardian** — owns the vault, the master signing key, the connector registry, the risk classifier, the approval state machine and the tamper-evident ledger.

The model can only submit a **canonical intent** and a **tool name**. Nothing executes unless the Guardian issues a short-lived, single-use capability bound by hash to the exact approved payload. **A byte-level change to an argument after approval denies the action before any side effect.**

## Three proof points (all runnable locally)

| Claim | Evidence |
|---|---|
| Post-approval argument swap is impossible | `node scripts/e2e-phase1.mjs` → `payload swap denied (identifier_mismatch)` |
| A capability cannot be replayed | same proof → `capability replay denied (already_consumed)` |
| The Brain cannot approve its own action | same proof → `Brain self-approval denied (insufficient_scope)` |
| The audit trail is verifiable | same proof → `ledger verified (12 entries, 2 denials)` |
| The attacks are executable, not aspirational | `node packages\trustbench\runner.mjs` → `executed=10 blocked=10 bypassed=0 passed=10` with all five metrics passing; 80 Guardian, 36 Brain, 25 extension and 11 CLI unit tests |

## Why not just wait for TrustClaw / OpenClaw to add approvals?

Because their architecture makes the fix superficial. If the model holds live tool handles, an "approval prompt" is a UI convention — the model can still be steered to call a different argument set, a different tool, or a different target. To make approvals real you must move **custody of credentials and execution** out of the model's process. That is a boundary change, not a feature. It is far cheaper to adopt at the tool boundary now than to retrofit after tool call sites have multiplied across an agent codebase.

## Where to start

1. **Payments, refunds, payouts** — dual control and a provable action record.
2. **External publishing** — brand accounts, social posts, customer email.
3. **Production operations** — deployments, config changes, access grants.
4. **Regulated data workflows** — healthcare, legal, financial records.

[USE_CASES.md](USE_CASES.md) gives ten worked flows with the exact capability caveats and ledger evidence for each.

## What we will not overclaim

Phase 2 ships real Composio/MCP/skill/HTTP adapters, role-scoped tokens, enforced policy ceilings and quorum, earned statistical autonomy, provenance-gated memory and all 10 executable attacks. Live Composio discovery and a GitHub read through Guardian (including the human-approval path) are verified; what remains are **additional toolkit Connect Links**, external ledger anchoring and formal review. AEGIS is a **verifiable autonomy architecture**, not a new foundation model, and not a claim that agents never make mistakes. It is a claim that mistakes and injections **cannot become unreviewed side effects**.

## The ask

Run one pilot on a single high-consequence tool. Measure: approval-bypass rate (target 0), action fidelity (target 100%), and the time to produce an auditable answer to "who approved this, and what exactly was executed?". Those three numbers are the product.
