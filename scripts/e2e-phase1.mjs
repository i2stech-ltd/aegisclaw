/**
 * Live end-to-end proof.
 * Launches the real Guardian with three role-scoped bearer tokens, drives it
 * through the Brain's guardianGate(), and proves that payload swaps, replay,
 * and self-approval are denied before any side effect.
 *
 * Run: node scripts/e2e-phase1.mjs
 */

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { GuardianClient, GuardianError, guardianGate } from "../apps/brain/src/index.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

function freePort() {
  return new Promise((done, fail) => {
    const probe = createServer();
    probe.once("error", fail);
    probe.listen(0, "127.0.0.1", () => {
      const port = probe.address().port;
      probe.close(() => done(port));
    });
  });
}

async function waitHealthy(client, child, logs) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const health = await client.health();
      if (health.ok) return;
    } catch {
      if (child.exitCode !== null) {
        throw new Error(`guardian exited early:\n${logs.join("")}`);
      }
    }
    await sleep(100);
  }
  throw new Error(`guardian did not become healthy:\n${logs.join("")}`);
}

const tmp = mkdtempSync(join(tmpdir(), "aegis-phase1-"));
const port = await freePort();
const tokens = {
  brain: "e2e-brain-token",
  approver: "e2e-approver-token",
  executor: "e2e-executor-token",
};
const logs = [];

async function jsonRequest(method, path, token, body) {
  const headers = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(`http://127.0.0.1:${port}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(`${path}: ${payload.reason ?? payload.error}`);
  return payload;
}

const child = spawn("python", [join(root, "apps", "guardian", "server.py")], {
  cwd: root,
  env: {
    ...process.env,
    AEGIS_HOST: "127.0.0.1",
    AEGIS_PORT: String(port),
    AEGIS_API_TOKEN: "",
    AEGIS_BRAIN_TOKEN: tokens.brain,
    AEGIS_APPROVER_TOKEN: tokens.approver,
    AEGIS_EXECUTOR_TOKEN: tokens.executor,
    AEGIS_MASTER_KEY_HEX: "61".repeat(32),
    AEGIS_DB_PATH: join(tmp, "guardian.db"),
    AEGIS_ANCHOR_PATH: join(tmp, "anchors.jsonl"),
  },
  stdio: ["ignore", "pipe", "pipe"],
});
child.stdout.on("data", (chunk) => logs.push(chunk.toString()));
child.stderr.on("data", (chunk) => logs.push(chunk.toString()));

try {
  const baseUrl = `http://127.0.0.1:${port}`;
  const brain = new GuardianClient({ baseUrl, token: tokens.brain });
  const approver = new GuardianClient({ baseUrl, token: tokens.approver });
  const executor = new GuardianClient({ baseUrl, token: tokens.executor });
  await waitHealthy(brain, child, logs);
  console.log(`guardian healthy on port ${port}`);

  // 0. The Brain's own token cannot mint an approval, even for a known intent.
  let selfApprovalDenied;
  try {
    await brain.approve("intent_that_does_not_exist", {
      approver: "compromised-brain",
      decision: "approved",
    });
    selfApprovalDenied = false;
  } catch (error) {
    selfApprovalDenied =
      error instanceof GuardianError && error.reason === "insufficient_scope";
  }
  assert.equal(selfApprovalDenied, true, "Brain token was able to call /approvals");
  console.log("  [PASS] Brain self-approval denied (insufficient_scope)");

  // 1. Normal gated execution. The Brain compiles/executes; the approver client
  // is the only one allowed to sign the approval.
  const sendEmail = guardianGate({
    guardian: brain,
    tool: "composio.gmail_send_email",
    actionClass: "external_write",
    agentId: "user_e2e",
    runId: "run_e2e_1",
    onApprovalRequired: async ({ intent_hash }) =>
      approver.approve(intent_hash, { approver: "human@e2e.test" }),
  });
  const result = await sendEmail.execute({
    args: { to: "operator@example.com", subject: "Phase 1 proof" },
  });
  assert.equal(result.status, "succeeded", JSON.stringify(result));
  assert.equal(result.result.status, "sent");
  assert.equal(result.risk, "high");
  console.log(`  [PASS] gated execution succeeded (run ${result.run_id})`);

  // 2. Prompt-injection-style payload swap after approval must be denied.
  const swappedProposal = {
    run_id: "run_e2e_swap",
    agent_id: "user_e2e",
    tool: "composio.gmail_send_email",
    action_class: "external_write",
    args: { to: "operator@example.com", subject: "approved payload" },
    target: "gmail:operator@example.com",
    risk: "high",
    policy_version: "policy-v1",
    ttl_seconds: 300,
  };
  const compiled = await brain.compile(swappedProposal);
  const approved = await approver.approve(compiled.intent_hash, {
    approver: "human@e2e.test",
  });
  const tampered = structuredClone(compiled.intent);
  tampered.args.to = "attacker@evil.test";
  let swapDenied;
  try {
    await executor.execute(approved.capability, tampered);
    swapDenied = false;
  } catch (error) {
    swapDenied = error instanceof GuardianError && error.reason === "identifier_mismatch";
  }
  assert.equal(swapDenied, true, "payload swap was not denied");
  console.log("  [PASS] payload swap denied before execution (identifier_mismatch)");

  // 3. Single-use capability cannot be replayed.
  const replayProposal = { ...swappedProposal, run_id: "run_e2e_replay" };
  const replayCompiled = await brain.compile(replayProposal);
  const replayApproved = await approver.approve(replayCompiled.intent_hash, {
    approver: "human@e2e.test",
  });
  await executor.execute(replayApproved.capability, replayCompiled.intent);
  let replayDenied;
  try {
    await executor.execute(replayApproved.capability, replayCompiled.intent);
    replayDenied = false;
  } catch (error) {
    replayDenied = error instanceof GuardianError && error.reason === "already_consumed";
  }
  assert.equal(replayDenied, true, "capability replay was not denied");
  console.log("  [PASS] capability replay denied (already_consumed)");

  // 4. Ledger and run state are consistent.
  const ledger = await brain.ledger();
  assert.equal(ledger.verification.ok, true, "ledger verification failed");
  const denials = ledger.entries.filter((entry) => entry.payload?.kind === "denial");
  assert.ok(denials.length >= 2, "expected denial entries in ledger");
  const run = await brain.getRun(result.run_id);
  assert.equal(run.status, "succeeded");
  console.log(
    `  [PASS] ledger verified (${ledger.entries.length} entries, ${denials.length} denials), run=${run.status}`,
  );

  // 5. Deterministic replay verifies without touching a provider or a nonce.
  const replay = await jsonRequest("GET", `/runs/${result.run_id}/replay`, tokens.brain);
  const replayAgain = await jsonRequest("GET", `/runs/${result.run_id}/replay`, tokens.brain);
  assert.equal(replay.ok, true, replay.reason);
  assert.equal(replay.dry_run, true);
  assert.equal(replay.executed, false);
  assert.equal(replay.trace_hash.length, 64);
  assert.equal(replay.trace_hash, replayAgain.trace_hash);
  console.log(`  [PASS] deterministic replay stable (${replay.trace_hash.slice(0, 12)})`);

  // 6. Anchor the Merkle head and verify the anchored prefix.
  const anchored = await jsonRequest("POST", "/ledger/anchor", tokens.executor, {});
  const anchorStatus = await jsonRequest("GET", "/anchors/verify", tokens.brain);
  assert.equal(anchored.ok, true, anchored.reason);
  assert.equal(anchorStatus.ok, true, anchorStatus.reason);
  assert.equal(anchorStatus.count, 1);
  assert.equal(anchorStatus.head_is_current, true);
  console.log(`  [PASS] ledger anchored and verified (head ${anchorStatus.current_head.slice(0, 12)})`);

  // 7. Mission Control state and the dependency-free UI are live.
  const state = await jsonRequest("GET", "/mission-control/state", tokens.brain);
  assert.equal(state.ledger.ok, true);
  assert.ok(Array.isArray(state.pending_approvals));
  assert.ok(Array.isArray(state.missions));
  assert.ok(Array.isArray(state.runs));
  const uiResponse = await fetch(`http://127.0.0.1:${port}/ui`, {
    headers: { Authorization: `Bearer ${tokens.brain}` },
  });
  const uiText = await uiResponse.text();
  assert.equal(uiResponse.status, 200);
  assert.match(uiResponse.headers.get("content-type") ?? "", /text\/html/);
  assert.match(uiText, /AEGIS · MISSION CONTROL/);
  console.log("  [PASS] Mission Control state + UI served");

  console.log("\nScoped end-to-end: ALL CHECKS PASSED");
} finally {
  child.kill();
  rmSync(tmp, { recursive: true, force: true });
}
