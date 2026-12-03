/**
 * Live GitHub smoke test through the AEGIS Guardian custody boundary.
 *
 * Prerequisites:
 *   - Guardian running with AEGIS_GUARDIAN_PROVIDER=composio connected account
 *   - . .\scripts\use-guardian-env.ps1  (loads Guardian tokens into this shell)
 *
 * Run: node scripts/smoke-github-live.mjs
 *
 * This script holds no provider credential. It uses only role-scoped Guardian
 * tokens and a tool NAME; all provider I/O happens inside Guardian.
 */

import assert from "node:assert/strict";

import { GuardianClient } from "../apps/brain/src/guardian-client.mjs";
import { guardianGate } from "../apps/brain/src/guardian-gate.mjs";

const baseUrl = process.env.AEGIS_GUARDIAN_URL ?? "http://127.0.0.1:8787";
const brainToken = process.env.AEGIS_BRAIN_TOKEN;
const approverToken = process.env.AEGIS_APPROVER_TOKEN;

assert.ok(brainToken, "AEGIS_BRAIN_TOKEN is required");
assert.ok(approverToken, "AEGIS_APPROVER_TOKEN is required");

const brain = new GuardianClient({ baseUrl, token: brainToken });
const approver = new GuardianClient({ baseUrl, token: approverToken });

// Must match the user_id used when Guardian created the Composio Connect Link.
const agentId = process.env.AEGIS_SMOKE_USER_ID ?? "aegis-smoke-user";
const tool = "GITHUB_GET_THE_AUTHENTICATED_USER";

function sanitize(value) {
  const text = JSON.stringify(value);
  return text
    .replace(/ghp_[A-Za-z0-9]+/g, "ghp_***")
    .replace(/gho_[A-Za-z0-9]+/g, "gho_***")
    .replace(/ghs_[A-Za-z0-9]+/g, "ghs_***")
    .replace(/github_pat_[A-Za-z0-9_]+/g, "github_pat_***")
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "***@***")
    .slice(0, 600);
}

async function run(label, { actionClass, riskHint, withApproval }) {
  const gated = guardianGate({
    guardian: brain,
    tool,
    actionClass,
    agentId,
    runId: `live_github_${Date.now()}_${label}`,
    riskHint,
    ttlSeconds: 300,
    target: "github:authenticated-user",
    onApprovalRequired: withApproval
      ? async ({ intent_hash }) =>
          approver.approve(intent_hash, { approver: "human@aegisclaw.smoke" })
      : undefined,
  });

  const outcome = await gated.execute({ args: {} });
  console.log(`${label}: status=${outcome.status} risk=${outcome.risk ?? "n/a"}`);
  if (outcome.status !== "succeeded") {
    console.log(`${label}: reason=${outcome.reason ?? "unknown"}`);
  } else {
    console.log(`${label}: result=${sanitize(outcome.result)}`);
  }
  return outcome;
}

const health = await brain.health();
assert.ok(health, "guardian health check failed");
console.log("guardian=healthy");

const low = await run("auto-allow-read", {
  actionClass: "read",
  riskHint: "low",
  withApproval: false,
});
assert.equal(low.status, "succeeded", `auto-allow read failed: ${low.reason}`);

const gated = await run("approval-gated-read", {
  actionClass: "external_read",
  riskHint: "medium",
  withApproval: true,
});
assert.equal(gated.status, "succeeded", `approval-gated read failed: ${gated.reason}`);

const ledger = await brain.ledger();
assert.equal(ledger.verification.ok, true, "ledger verification failed");
const executions = ledger.entries.filter(
  (entry) => entry.payload?.kind === "execution" && entry.payload?.status === "succeeded",
);
assert.ok(executions.length >= 2, "expected two successful live executions in ledger");
console.log(`ledger=verified entries=${ledger.entries.length} live_executions=${executions.length}`);

const runState = await brain.getRun(low.run_id ?? gated.run_id);
assert.ok(runState, "run state missing");

console.log("\nLIVE GITHUB GUARDIAN SMOKE: PASSED");
