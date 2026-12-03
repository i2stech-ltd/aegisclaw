import assert from "node:assert/strict";
import { test } from "node:test";

import { guardianGate } from "../src/guardian-gate.mjs";
import { GuardianError } from "../src/guardian-client.mjs";

function fakeGuardian({ decision = "require_approval", includeCapability = false } = {}) {
  const calls = { compile: [], approve: [], execute: [], verify: [] };
  const capability = { v: 1, identifier: "hash", caveats: [], signature: "sig" };
  const client = {
    calls,
    async compile(proposal) {
      calls.compile.push(proposal);
      return {
        intent: { ...proposal, risk: "high", expiry: proposal.issued_at ?? 999 },
        intent_hash: "hash",
        risk: "high",
        decision,
        run_id: proposal.run_id,
        ...(includeCapability ? { capability } : {}),
      };
    },
    async approve(intentHash, options) {
      calls.approve.push({ intentHash, options });
      return { decision: "approved", capability };
    },
    async execute(cap, intent) {
      calls.execute.push({ cap, intent });
      return { ok: true, result: { status: "sent" } };
    },
    async verify(cap, intent) {
      calls.verify.push({ cap, intent });
      return { ok: true, reason: "ok" };
    },
  };
  return { client, capability };
}

test("gate refuses a tool implementation — only tool names are accepted", () => {
  assert.throws(
    () => guardianGate({ guardian: {}, tool: () => "side effect", agentId: "u" }),
    TypeError,
  );
});

test("pending approval returns no capability and never executes", async () => {
  const { client } = fakeGuardian();
  const tool = guardianGate({
    guardian: client,
    tool: "composio.gmail_send_email",
    actionClass: "external_write",
    agentId: "u",
    runId: "run_pending",
  });
  const outcome = await tool.execute({ args: { to: "a@b.com" } });

  assert.equal(outcome.status, "pending_approval");
  assert.equal(client.calls.execute.length, 0);
  assert.equal(client.calls.compile[0].target, "composio.gmail_send_email:a@b.com");
  assert.equal(client.calls.compile[0].action_class, "external_write");
});

test("approval path routes execution through Guardian with the issued capability", async () => {
  const { client, capability } = fakeGuardian();
  let approvalContext;
  const tool = guardianGate({
    guardian: client,
    tool: "composio.gmail_send_email",
    actionClass: "external_write",
    agentId: "u",
    runId: "run_ok",
    onApprovalRequired: async (ctx) => {
      approvalContext = ctx;
      return client.approve(ctx.intent_hash, { approver: "human" });
    },
  });

  const outcome = await tool.execute({ args: { to: "a@b.com", subject: "hi" } });
  assert.equal(outcome.status, "succeeded");
  assert.deepEqual(outcome.result, { status: "sent" });
  assert.equal(approvalContext.summary.args.to, "a@b.com");
  assert.equal(client.calls.execute[0].cap, capability);
  assert.equal(client.calls.execute.length, 1);
});

test("declined approval never executes", async () => {
  const { client } = fakeGuardian();
  const tool = guardianGate({
    guardian: client,
    tool: "composio.gmail_send_email",
    actionClass: "external_write",
    agentId: "u",
    onApprovalRequired: async () => ({ decision: "declined" }),
  });
  const outcome = await tool.execute({ args: { to: "a@b.com" } });
  assert.equal(outcome.status, "declined");
  assert.equal(client.calls.execute.length, 0);
});

test("auto-allow uses the compile-time capability without an approver", async () => {
  const { client, capability } = fakeGuardian({
    decision: "allow",
    includeCapability: true,
  });
  let approvalCalled = false;
  const tool = guardianGate({
    guardian: client,
    tool: "news.get_latest",
    actionClass: "read",
    agentId: "u",
    onApprovalRequired: async () => {
      approvalCalled = true;
      return { decision: "approved" };
    },
  });
  const outcome = await tool.execute({ args: {} });
  assert.equal(outcome.status, "succeeded");
  assert.equal(approvalCalled, false);
  assert.equal(client.calls.execute[0].cap, capability);
});

test("Guardian denial is surfaced without local fallback execution", async () => {
  const { client } = fakeGuardian();
  client.execute = async () => {
    throw new GuardianError("expired", { status: 403, reason: "expired" });
  };
  const tool = guardianGate({
    guardian: client,
    tool: "composio.gmail_send_email",
    actionClass: "external_write",
    agentId: "u",
    onApprovalRequired: async (ctx) => client.approve(ctx.intent_hash),
  });
  const outcome = await tool.execute({ args: { to: "a@b.com" } });
  assert.equal(outcome.status, "denied");
  assert.equal(outcome.reason, "expired");
});
