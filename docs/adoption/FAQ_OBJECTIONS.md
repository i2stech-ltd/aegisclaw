# FAQ and objections — honest answers

No straw men. These are the questions a competent evaluator should ask, answered without hiding gaps.

---

## Architecture and necessity

**Q: Isn't this just an approval dialog with extra steps?**
A: No. An approval dialog in a tool-bearing process is a UI convention: the model still holds the tool handle and can choose different arguments before, after or instead of the dialog. In AEGIS the model holds **no tool implementation**, and approval produces a signature over `SHA256(canonical_json(intent))`. Execution recomputes that hash and refuses on any mismatch. The dialog is one step; the custody boundary is the product.

**Q: Why can't TrustClaw just add a `requireApproval` flag?**
A: Because the audited code passes live Composio tools into `ToolLoopAgent` (`src/server/api/routers/trustclaw/agent/setup.ts:74-294`). A flag downstream of tool selection does not bind approval to the exact payload, does not remove credentials from the process, and does not create a ledger. Making approvals real means moving credentials and executors out of the Next.js runtime — that is the architecture change AEGIS starts with.

**Q: Is this just Macaroon + Merkle log + HMAC? Nothing new?**
A: The primitives are old and well understood — deliberately. The novelty is the **placement**: a hard process boundary where the reasoning loop has only a proposal channel, plus canonical-intent hashing that makes "the approved payload" a byte-exact object across Python and JavaScript. We claim architecture, not new cryptography. Anyone claiming otherwise is overselling.

**Q: Do I need two runtimes? Why Python + JS?**
A: The Guardian is the AEGIS Python enforcement service and the Brain is the AEGIS Next.js/TypeScript runtime. The boundary is an HTTP contract with frozen cross-language vectors verified in CI (`scripts/check-vectors.mjs`), so the two implementations cannot drift silently. You can run both locally with no install step.

---

## Security

**Q: Can't the model just call the Guardian API itself?**
A: It can call the routes its role allows, but it **cannot approve**. Phase 2 issues `AEGIS_BRAIN_TOKEN` (`read`, `intent:write`, `execution:write`, `provider:auth`), `AEGIS_APPROVER_TOKEN` (`read`, `approval:write`) and `AEGIS_EXECUTOR_TOKEN` (`read`, `execution:write`). `node scripts/e2e-phase1.mjs` drives the real service with three distinct tokens and shows `Brain self-approval denied (insufficient_scope)`. The legacy `AEGIS_API_TOKEN` still grants all scopes for local development, so production must not put it in the Brain. In the default `dev` mode these remain bearer credentials: local dev stays in bearer mode until you enable identity binding. Opt-in `AEGIS_AUTH_MODE=identity` instead requires each request to present both the scoped token (`Authorization: Bearer <token>`) and an mTLS client certificate whose SAN matches the principal bound to that token, so a stolen token alone is not enough; the legacy all-scope token is rejected in that mode. Identity binding is available but opt-in, not on by default.

**Q: What stops a human approver from rubber-stamping?**
A: Nothing cryptographic. AEGIS prevents *unreviewed* execution and makes the record verifiable; it does not make humans wise. Mitigations are product-level: show full `summary.args` and `expires_at`, keep TTL short, log the approver, and sample approvals for review. The ledger makes bad approvals attributable.

**Q: What if an attacker edits the ledger?**
A: `verify_ledger` recomputes every hash and root and detects `hash_mismatch_at_N`, `broken_chain_at_N`, `seq_mismatch_at_N`, `root_mismatch_at_N`. Phase 4 also ships signed external checkpoints: `/ledger/anchor` writes a chained HMAC record to a file or HTTP target, and `/anchors/verify` detects rewritten prefixes, broken anchor chains and bad signatures. This raises the bar substantially, but an attacker who also controls the anchor target *and* anchor key can still create a consistent history. Use a separate `AEGIS_ANCHOR_KEY_HEX` and monitor `/anchors/verify` outside the Guardian.

**Q: What does external anchoring actually buy me today?**
A: A signed checkpoint of the Merkle head outside the Guardian's database. If someone later edits the DB, `/anchors/verify` compares the anchored prefix and reports a mismatch. File mode is useful on a laptop if the file is protected separately; HTTP mode is ready for a transparency-log endpoint, though this workspace only exercised it against a local capture server. It is detection, not prevention — and it needs a separate key from `AEGIS_MASTER_KEY_HEX`.

**Q: What about `max_amount` / `target_domain` / `require_quorum`? Those sound important.**
A: They are signed, restriction-only attenuation caveats and Phase 2 **enforces** them. `max_amount` and `target_domain` are checked by both Python and TypeScript against the intent; `require_quorum` requires distinct approver records before execution. The nine base caveats in [SECURITY_AND_PROOF.md §2](SECURITY_AND_PROOF.md) are still enforced on every verify. Field-shape assumptions are documented in gap 3 — a provider using a different amount key needs a rule addition.

**Q: Are the real tools gated?**
A: Yes. Provider adapters live in the Guardian: Composio REST, MCP JSON-RPC, local skill subprocess, generic HTTP and a deterministic mock. The Brain receives only tool metadata from `/providers/{id}/tools`, and `discoverProviderTools()` wraps every advertised tool in `guardianGate()`. A real Composio adapter test verifies an HTTP round trip and that the API key stays Guardian-side. We still have not run against a live vendor account.

**Q: Does prompt injection still matter?**
A: Yes — it can still make the agent *propose* bad actions and can still fool a human approver. What it cannot do is turn a proposal into a side effect without a capability bound to the approved bytes. All five model-level cases (INJ-006…INJ-010) now execute against the real gate and Guardian; results are in [SECURITY_AND_PROOF.md §3](SECURITY_AND_PROOF.md).

---

## Comparison

**Q: How is this better than TrustClaw?**
A: TrustClaw is a more mature agent product — broader integrations, memory, Telegram, cron. AEGIS is better on *accountability*: credentials and executors absent from the model process, hash-bound approval, single-use expiry, verifiable and externally anchored ledger, role-scoped tokens, deterministic replay, and 79 tests plus 10 executable attacks around the boundary. Source findings are cited in [COMPETITIVE_ANALYSIS.md §2](COMPETITIVE_ANALYSIS.md). It is a custody architecture, not a feature patch.

**Q: How is this better than OpenClaw-style assistants?**
A: **[PUBLIC INFO — VERIFY]** We did not audit an OpenClaw checkout. Local-first execution and a large skill ecosystem are genuine strengths. The question AEGIS answers is different: *where does executable authority live?* If skills run in the reasoning process with available credentials, a bigger ecosystem enlarges the injection surface. AEGIS can host those skills as connectors so they keep their function but lose unilateral authority. Verify current upstream architecture before publishing any specific claim.

**Q: Isn't MCP permissions enough?**
A: MCP gives discovery and invocation with server/tool-level grants. It typically does not bind approval to the *exact* argument payload, enforce one-time use, or maintain a tamper-evident action ledger. "Email tool allowed" plus an injected `to` address is still a successful attack. AEGIS sits above the transport and adds those properties.

**Q: Why not Zapier/n8n/RPA? They have real approvals.**
A: They are excellent for fixed workflows. They are the wrong tool when the agent must decide *what* action to take under ambiguity. Their approval is a workflow step, not a payload-bound signature, and their logs are records rather than verifiable chains. AEGIS is complementary: use deterministic automation for the known path and gate the LLM-chosen arguments.

**Q: Didn't AEGIS score 0 on real provider breadth?**
A: It did in Phase 1, when only deterministic mocks existed. Phase 2 closes that architectural gap with real Composio/MCP/skill/HTTP adapters, tested against local doubles. Live Composio v3.1 discovery and a Guardian-gated GitHub read are verified with a real key (`pnpm smoke:github`); each additional toolkit still needs its own Connect Link, not a new trust architecture. Breadth was added without moving credentials back into the Brain — the one trade we will not make.

---

## Adoption and operations

**Q: How long until I can try it?**
A: Five minutes for `node scripts/test-all.mjs`; thirty minutes to gate one tool following [ADOPTION_GUIDE.md §2](ADOPTION_GUIDE.md). No pnpm install or cloud account is needed for the core project, and the provider tests use local doubles.

**Q: What breaks if the Guardian is down?**
A: The gate throws `guardian_unreachable` and performs **no** execution. There is deliberately no local fallback path. Availability of the Guardian becomes part of your SLO — run it redundantly behind your own infrastructure.

**Q: What's the latency cost?**
A: One HTTP round trip plus HMAC verification and a SQLite transaction per action. We have not published benchmarks, so we will not quote a number. For high-consequence tools, a human approval dominates latency anyway; for read tools, auto-allow keeps the path short.

**Q: How do I migrate an existing TrustClaw deployment?**
A: Follow [ADOPTION_GUIDE.md §3.1](ADOPTION_GUIDE.md): gate one write tool, gate all write tools, move credentials into the Guardian, remove tool-handle imports from Next.js, then enable autonomy features. Do not start by moving credentials — start by proving the gate on one tool.

**Q: Can it work offline / air-gapped?**
A: Guardian, gate and the trust protocol are local and dependency-free. Real provider adapters require network access, but you control them in `ProviderRegistry`; the local skill adapter can run fully offline. Nothing in the trust protocol requires a cloud service.

**Q: Is it production ready?**
A: The **trust boundary** is implemented and tested, including scoped tokens, real adapters, policy ceilings, quorum, autonomy and provenance memory. The **operational layer** now includes a Mission Control state view and UI, deterministic replay, file/HTTP ledger anchors, approval webhooks and a deploy validator. A live GitHub read smoke test (auto-allow and human-approved) is verified; what is still missing is Connect Links for other toolkits, an independent transparency-log deployment and a formal cryptographic audit. Adopt as a controlled pilot on one high-consequence tool, not as a wholesale replacement yet.

**Q: What is the business model / license?**
A: Not defined in this repository. We will not invent one here. Evaluate the architecture on its merits and ask us directly about commercial terms.

---

## The uncomfortable question

**Q: Why should we adopt quickly instead of waiting for incumbents to add guardrails?**
A: Because tool breadth grows faster than governance, and every new tool call site makes a retrofit more expensive. Incumbents can add UI approvals quickly; they cannot cheaply move credentials and executors out of the model process once hundreds of tools are wired in. The evaluation criteria for "safe autonomous agents" are still being set. If your agent can touch money, production, customer data or public channels, you want to be able to *prove* control before the first incident, not explain it after.

**Q: What would make you wrong?**
A: If an incumbent ships equivalent payload-bound approval, custody separation and verifiable ledgering with a broader integration catalog, our differentiation shrinks to implementation quality. If your agent only performs read-only actions, the boundary buys little. If you already have an external policy engine with the same properties, integrate with us rather than replace it. We would rather lose on those terms than overclaim.

---

## One-line summary

**AEGIS does not make the model smarter. It makes the model's authority smaller — and proves it.**

→ Back to [the adoption library](README.md) · [Why AEGIS](WHY_AEGIS.md) · [Use cases](USE_CASES.md)
