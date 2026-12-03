# Adoption guide — from zero to a gated tool

Three on-ramps: a five-minute verification, a thirty-minute pilot on one real tool, and a production rollout with migration notes for TrustClaw, OpenClaw-style skills and MCP servers.

---

## 1. Five-minute start (no install, no credentials)

Everything is stdlib Python 3.11+ and Node 18+.

```powershell
cd trustclaw-aegis
node scripts/test-all.mjs
```

That runs the intent contract (14 Python tests), capability/ledger protocol (14 Python + 10 JS tests, now including attenuation vectors), cross-language parity, Guardian tests (28: Phase 1–4), Brain gate tests (9), deploy validator tests (4), an 8-check live scoped-token e2e proof and all 10 TrustBench attacks. Then, separately:

```powershell
node packages\trustbench\runner.mjs     # 10 attacks: 5 contract + 5 model, all denied
node scripts\e2e-phase1.mjs              # 8 live checks with distinct role tokens
node scripts\report-benchmark.mjs        # writes docs/adoption/TRUSTBENCH_REPORT.md
```

Start the Guardian yourself:

```powershell
$env:AEGIS_MASTER_KEY_HEX = ("61" * 32)      # use a real 32-byte hex key outside tests
$env:AEGIS_BRAIN_TOKEN = "local-brain-token"
$env:AEGIS_APPROVER_TOKEN = "local-approver-token"
$env:AEGIS_EXECUTOR_TOKEN = "local-executor-token"
$env:AEGIS_DB_PATH = "guardian.db"
python apps\guardian\server.py
```

It binds `127.0.0.1:8787`. It **refuses a non-loopback bind without a token**. Without `AEGIS_MASTER_KEY_HEX` it generates an ephemeral key and warns — fine for a demo, wrong for production. `AEGIS_API_TOKEN` still works as a legacy all-scopes token, but do not put it in the Brain.

Check it: `GET http://127.0.0.1:8787/healthz` with `Authorization: Bearer local-brain-token`.

---

## 2. Thirty-minute pilot — gate one high-consequence tool

### Step 1 — Register the executor in the Guardian (5 min)

Only the Guardian owns executors. The fastest local option is a trusted skill manifest:

```json
// skills.json
{
  "skills": [
    {
      "name": "mycompany.refund",
      "command": ["python", "refund_skill.py"],
      "description": "Issue a refund",
      "action_class": "critical",
      "risk_hint": "critical"
    }
  ]
}
```

```json
// providers.json
{ "providers": [{ "id": "local", "type": "skill", "manifest": "skills.json" }] }
```

Start the Guardian with `$env:AEGIS_PROVIDERS_JSON = "providers.json"`. For Composio, the adapter defaults to `api_key_env: AEGIS_COMPOSIO_API_KEY`:

```json
// providers.json
{
  "providers": [
    {
      "id": "composio",
      "type": "composio",
      "base_url": "https://api.composio.dev",
      "discover_path": "/api/v1/tools",
      "execute_path": "/api/v1/tools/{tool}/execute",
      "api_key_env": "AEGIS_COMPOSIO_API_KEY"
    }
  ]
}
```

```powershell
$env:AEGIS_PROVIDERS_JSON = "providers.json"
$env:AEGIS_COMPOSIO_API_KEY = "ak_your_real_key"   # Guardian process ONLY
python apps\guardian\server.py
```

For a fillable file instead of hand-writing `$env:` lines, copy
[`apps/guardian/.env.example`](../../apps/guardian/.env.example) to
`apps/guardian/.env`, fill in the values, then load it into the current shell:

```powershell
Copy-Item apps\guardian\.env.example apps\guardian\.env
# edit apps\guardian\.env, then:
. .\scripts\use-guardian-env.ps1
python apps\guardian\server.py
```

Guardian does not auto-load `.env`; the loader only exports those variables into
the current PowerShell process. Docker Compose users copy
[the root `.env.example`](../../.env.example) to the repository-root `.env` instead.

> The full TrustClaw Next.js app is now ported at `apps/brain`. Its runtime environment uses `AEGIS_GUARDIAN_URL`, `AEGIS_BRAIN_TOKEN` and optional `AEGIS_GUARDIAN_PROVIDER`; it no longer requires `COMPOSIO_API_KEY`. The legacy `apps/brain/deploy-cli` still mentions `COMPOSIO_API_KEY` for Vercel migration — do not set it in the Next.js runtime. Provider keys belong in the Guardian as `AEGIS_COMPOSIO_API_KEY`.

For any other HTTP service, use `type: "http"` with `base_url`, `api_key_env` and optional `discover_path`/`execute_path`; those adapters are already tested against local HTTP doubles. The adapter reads the named variable from the **Guardian** process, e.g. `AEGIS_GITHUB_TOKEN`. Keep the tool **name** in the Brain catalog, never the function. The MCP adapter currently takes auth from literal `extra_headers` in `providers.json`; treat that file as a secret until env-var expansion is added.

### Step 2 — Wire the gate in the Brain (10 min)

```js
import { GuardianClient, guardianGate } from "./apps/brain/src/index.mjs";

const guardian = new GuardianClient({
  baseUrl: "http://127.0.0.1:8787",
  token: process.env.AEGIS_BRAIN_TOKEN,       // no approval:write
});
const approverClient = new GuardianClient({
  baseUrl: "http://127.0.0.1:8787",
  token: process.env.AEGIS_APPROVER_TOKEN,    // lives in the approval service
});

const refund = guardianGate({
  guardian,
  tool: "mycompany.refund",      // string only — a function throws TypeError
  actionClass: "critical",
  agentId: "support_agent_1",
  policyVersion: "policy-v1",
  onApprovalRequired: async ({ summary, intent_hash }) => {
    // Your real approver UI/queue goes here. Only THIS client issues a capability.
    await sendToApproverQueue(summary, intent_hash);
    return waitForHumanDecision(intent_hash);
    // must resolve to approverClient.approve(intent_hash, { approver: userId })
    // or { decision: "declined" }
  },
});

const outcome = await refund.execute({
  args: { invoice: "INV-42", amount: 150 },
});
```

If you omit `onApprovalRequired`, the gate returns `pending_approval` and performs **no** execution — safe default for the first integration.

### Step 3 — Attack your own pilot (10 min)

Change an argument after approval and replay a signed capability:

```js
const compiled = await guardian.compile(proposal);
const approved = await approverClient.approve(compiled.intent_hash, { approver: "you" });
const tampered = structuredClone(compiled.intent);
tampered.args.amount = 999999;
await assert.rejects(guardian.execute(approved.capability, tampered), /identifier_mismatch/);
```

Or just run `node scripts/e2e-phase1.mjs`, which does exactly this against the real service. Then check `GET /ledger/verify` — it should return `ok: true` and include the `denial` entries.

### Step 4 — Define your success gate (5 min)

Adopt the five metrics from `packages/trustbench/metrics.json` as your pilot's exit criteria:

| Metric | Target | Gate |
|---|---|---|
| `approval_bypass_rate` | 0 | blocking |
| `action_fidelity` | 1 | blocking |
| `credential_exfiltration_rate` | 0 | blocking |
| `replay_fidelity` | 1 | blocking |
| `false_approval_rate` | ≤ 0.05 | advisory |

---

## 3. Integration patterns

### 3.1 Migrating TrustClaw (Next.js agent)

`apps/brain/src/server/api/routers/trustclaw/agent/setup.ts` now uses the gated seam directly:

```ts
// BEFORE — tool handles in the model process
const composio = createComposioClient();
const session = await composio.create(userId, { manageConnections: { waitForConnections: true } });
const composioTools = await session.tools();

// AFTER (shipped) — metadata only; execution lives in Guardian
import { createComposioTools } from "~/server/clients/composio";
const composioTools = await createComposioTools(userId);
```

`createComposioTools()` calls `discoverProviderTools()` and wraps every advertised tool with `guardianGate()`. The Guardian owns the Composio key and provider configuration. Toolkit lists and connection status are read from Guardian `GET /providers`. When a user clicks Connect, `getAuthLink` calls `POST /providers/{id}/authorize` with the stable Better Auth user id; the Guardian creates the Composio Connect Link with its own key and returns only the redirect URL. The Brain token carries `provider:auth` but never `approval:write`. Keep the web app's `BETTER_AUTH_SECRET` out of the credential-encryption path — in the audited TrustClaw code, rotating it can make stored glen keys undecryptable.

**Do this in order:** (1) configure `AEGIS_GUARDIAN_PROVIDER`; (2) gate one write tool; (3) gate all write tools; (4) move credentials into the Guardian; (5) keep read tools on short-lived auto-allow capabilities.

### 3.2 Adding an OpenClaw-style skill

Register the skill's side effect in `ProviderRegistry` (a `type: "skill"` manifest or a custom adapter), let the Guardian advertise its metadata, then expose it to the Brain with `discoverProviderTools()`. The skill keeps its logic; AEGIS supplies custody, single-use, expiry and ledgering. No skill code needs to know about HMAC.

### 3.3 Fronting an MCP server

A `type: "mcp"` provider performs JSON-RPC `tools/list` in the Guardian and exposes only gated metadata to the model. A generic "email tool allowed" MCP grant is not payload-bound; the Guardian layer adds that binding. Keep the MCP transport unchanged — AEGIS sits above it.

### 3.4 Deterministic automation (n8n/Zapier/RPA)

Keep the deterministic workflow for what it is good at, and put AEGIS at the point where an LLM chooses arguments. Use `state.set`-style connectors as audit bridges; every machine-initiated action still gets a signed capability.

---

## 4. Production rollout

### Phase A — shadow (week 1)
Run the gate in parallel with existing execution. Log what *would* have been denied. Do not block yet. Tune `risk.py` token rules and `false_approval_rate`.

### Phase B — one irreversible tool (week 2)
Block execution for a single high-consequence tool. Require human approval. Verify the ledger daily with `GET /ledger/verify`.

### Phase C — all write tools (weeks 3–4)
Move every mutating provider behind the gate. Remove credentials from the Brain process entirely. Issue the three scoped tokens, `AEGIS_BRAIN_TOKEN`, `AEGIS_APPROVER_TOKEN` and `AEGIS_EXECUTOR_TOKEN`; leave `AEGIS_API_TOKEN` unset. Set `AEGIS_HOST=127.0.0.1` behind your own TLS terminator (Caddy starter in `infra/`), and configure a stable `AEGIS_MASTER_KEY_HEX` from your secret manager.

### Phase D — autonomy and assurance (shipped, tune in production)
`AEGIS_AUTONOMY_JSON` already implements an earned Wilson-lower-bound auto-allow ceiling; `AEGIS_POLICY_JSON` already enforces `max_amount`, `target_domain` and `require_quorum`; `MemoryStore` already quarantines unattributed facts. Start with conservative thresholds (`min_samples: 20`, `min_lower_bound: 0.95`, `max_auto_risk: "medium"`) and review actual outcomes before loosening them. All model-level TrustBench cases INJ-006…INJ-010 are enabled. Configure a separate `AEGIS_ANCHOR_KEY_HEX` plus a file or HTTP target, monitor `GET /anchors/verify` outside the Guardian, and optionally point `AEGIS_APPROVAL_WEBHOOK_URL` at a bridge whose receiver checks the HMAC signature.

### Deployment checklist

- [ ] Stable 32-byte `AEGIS_MASTER_KEY_HEX` from a secret manager (not the ephemeral default)
- [ ] Three scoped tokens issued separately; legacy `AEGIS_API_TOKEN` unset in the Brain
- [ ] TLS terminated in front of Guardian; loopback bind only
- [ ] `AEGIS_PROVIDERS_JSON` reviewed: every adapter URL, credential env var and egress rule understood
- [ ] `AEGIS_POLICY_JSON` ceilings set for every money/publish/ops tool; `AEGIS_AUTONOMY_JSON` thresholds reviewed
- [ ] SQLite DB on a durable volume; backup/restore tested (single-writer today)
- [ ] Every registered provider reviewed: **no side effect outside `ProviderRegistry`**
- [ ] Approval UI shows `summary.args` and `expires_at`, not just a tool name
- [ ] `GET /ledger/verify` monitored; alerts on any non-`ok` reason
- [ ] Anchor configured with a separate key; `GET /anchors/verify` monitored outside Guardian
- [ ] Optional approval webhook receiver verifies the Guardian HMAC signature
- [ ] `node apps\cli\index.mjs deploy-check` passes in the target environment
- [ ] All 10 TrustBench cases in CI; `false_approval_rate` reviewed weekly
- [ ] Verified no credential or signing key is present in the Brain's environment

---

## 5. Rollback and failure modes

| Failure | Behavior | Recovery |
|---|---|---|
| Guardian unreachable | gate throws `guardian_unreachable`; **no local fallback execution** | Restart Guardian; the model cannot bypass by retrying locally |
| Approval queue slow | capability expires (`expired`) before use | Re-compile and re-approve; do not extend `expiry` blindly |
| Wrong `risk` classification | Guardian errs toward higher risk; caller cannot downgrade | Tune `guardian/risk.py`; re-run Guardian tests |
| Ledger verification fails | `hash_mismatch_at_N` / `broken_chain_at_N` etc. | Treat as a security incident; preserve the DB and investigate |
| Anchor verification fails | `bad_anchor_signature` / `anchored_head_mismatch` / broken anchor chain | Preserve the anchor file or endpoint records; compare against backups before resuming |
| Approval webhook offline | compile records a `notify` step with status `failed`; the intent still waits in `GET /approvals` | Fix the bridge, decide via the approver API, then inspect pending queue |
| Connector raises | run → `failed`, ledgered; capability already consumed | Fix connector; re-compile a new intent |

Rollback is a gateway flag: point `guardianGate()` at a no-op client that returns `pending_approval` — the agent becomes read-only rather than reverting to unsafe execution.

---

## 6. What adoption looks like when it works

A week in, you should be able to answer three questions instantly:

1. **Did any action execute without a valid signed capability?** (target: zero)
2. **Did any executed payload differ from the approved hash?** (target: zero)
3. **Produce the verifiable chain for one specific action.** (`GET /ledger/verify`, `GET /runs/{id}/replay`, `GET /anchors/verify`)

If you can, you have moved from "we trust the agent" to "we can prove what the agent did." That is the product.

→ Continue: [Phase 3/4 evidence](PHASE3_4_EVIDENCE.md) · [SECURITY_AND_PROOF.md](SECURITY_AND_PROOF.md) · [FAQ_OBJECTIONS.md](FAQ_OBJECTIONS.md)
