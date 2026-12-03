# AEGISCLAW vs TrustClaw

> **Shareable one-liner:** AEGISCLAW is built on Composio and forked from TrustClaw. It keeps the agent people actually want to use, then adds the thing TrustClaw never had: a separate Guardian that holds the keys, binds approval to the exact payload, executes the action, and records the proof.

## The honest lineage

AEGISCLAW is a **fork of TrustClaw**, not a rewrite from scratch.

We kept TrustClaw's full Next.js Brain:

- chat UI and agent runtime
- pgvector memory
- Telegram and cron entry points
- tRPC API, Prisma schema and shadcn UI
- Composio tool discovery and the 1,000+ tool catalog

Then we changed the trust boundary:

- the Brain no longer holds `COMPOSIO_API_KEY`
- the Brain no longer receives live Composio tool handles
- the Brain cannot call `/approvals`
- every side effect goes through a separate Python **Guardian**
- the Guardian owns credentials, signing, policy, execution and the ledger

Composio is still the provider layer. AEGISCLAW does not replace it — it puts a custody chain around it.

---

## Core differentiators

| # | Dimension | TrustClaw (audited fork baseline) | AEGISCLAW | Why it matters |
|---|---|---|---|---|
| 1 | **Where credentials live** | Composio key and per-user sessions live in the Next.js agent runtime | `AEGIS_COMPOSIO_API_KEY` lives only in the Guardian process; Brain gets `AEGIS_GUARDIAN_URL` + scoped `AEGIS_BRAIN_TOKEN` | A prompt injection in the model process cannot read the provider key because the key is not there |
| 2 | **What the model receives** | Live Composio tools are loaded into `ToolLoopAgent` and called directly | Tool *metadata* only; `guardianGate()` accepts a tool **name**, never a function | The model has a proposal channel, not an execution handle |
| 3 | **Approval binding** | A UI flag downstream of tool selection would not bind approval to the exact arguments | Canonical intent hash → human approval → single-use capability with expiry and caveats | Changing one byte after approval produces `identifier_mismatch` and no side effect |
| 4 | **Role separation** | One runtime effectively carries reasoning and execution authority | `AEGIS_BRAIN_TOKEN` = `read`, `intent:write`, `execution:write`, `provider:auth`; approver and executor tokens are separate | The Brain trying to self-approve gets `403 insufficient_scope` |
| 5 | **Policy enforcement** | "Securely" asserted in docs; no enforced ceilings in the audited core | Guardian compiles `max_amount`, `target_domain`, `require_quorum` into signed attenuation caveats | Limits are cryptographically attached to the permission, not advisory |
| 6 | **Execution custody** | Agent process calls provider tools | Guardian provider registry is the only executor: Composio REST, MCP, skills, HTTP, mock | Adding a provider never moves credentials back into the Brain |
| 7 | **Audit trail** | No authoritative after-the-fact ledger in the audited agent | Tamper-evident Merkle ledger, replay verification, file/HTTP anchoring | You can prove what was approved and what actually ran |
| 8 | **Connection flow** | Brain starts Composio OAuth/session flow directly | Brain calls Guardian `POST /providers/{provider}/authorize`; Guardian creates the Connect Link with its own key and returns only `redirect_url` | Even connection setup stays behind the custody boundary |
| 9 | **Memory integrity** | pgvector memories written by the agent | Memories carry signed provenance attestations; unapproved/poisoned writes are quarantined | Injected content cannot silently become trusted context |
| 10 | **Verification discipline** | Audited checkout had no automated test suite | 79 unit tests, frozen cross-language vectors, 10 executable TrustBench attacks, deterministic replay | Claims are tied to commands, not adjectives |

---

## Keep the contrast fair

TrustClaw is the better starting point for *agent ergonomics*. AEGISCLAW did not throw that away.

AEGISCLAW is different about **where authority lives**:

```text
TrustClaw:
  Brain ──(live Composio tools + key)──▶ Provider

AEGISCLAW:
  Brain ──(intent + tool name)──▶ Guardian ──(key + signed capability)──▶ Provider
                                      │
                                      └──▶ Ledger / anchor
```

That is the whole product thesis:

> **TrustClaw gives the agent hands. AEGISCLAW gives the agent a proposal channel and gives the system the hands.**

---

## Reproducible proof

Run these from the repo root:

```powershell
node scripts\test-all.mjs
```

Expected highlights:

```text
[PASS] Brain self-approval denied (insufficient_scope)
[PASS] gated execution succeeded
[PASS] payload swap denied before execution (identifier_mismatch)
[PASS] capability replay denied (already_consumed)
[PASS] ledger verified
executed=10 blocked=10 bypassed=0 passed=10
approval_bypass_rate=0.00
action_fidelity=1.00
credential_exfiltration_rate=0.00
replay_fidelity=1.00
false_approval_rate=0.00
All AEGIS contract checks passed.
```

For the live credential boundary, put the real Composio key in `apps/guardian/.env` as `AEGIS_COMPOSIO_API_KEY` — never in `apps/brain/.env.local`. The exact placement is documented in [`apps/guardian/.env.example`](../../apps/guardian/.env.example) and [`ADOPTION_GUIDE.md`](ADOPTION_GUIDE.md).

---

## What is still honestly open

- Live Composio v3.1 discovery (HTTP 200, 20 tools) and a Guardian-gated GitHub read are verified with a real key, including the human-approval path (`pnpm smoke:github`). Other toolkits need their own Connect Links before use.
- External anchoring was exercised against a local file and local HTTP capture server, not a production transparency service.
- No formal cryptographic audit has been completed.
- Claims about OpenClaw-style assistants and other third-party products remain **[PUBLIC INFO — VERIFY]** unless independently audited here.

AEGISCLAW does not claim agents never make mistakes. It claims mistakes and injected instructions cannot become unreviewed, untraceable side effects.
