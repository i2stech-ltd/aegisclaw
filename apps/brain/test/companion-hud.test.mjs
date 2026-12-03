import assert from "node:assert/strict";
import { test } from "node:test";

import { filterOwnApprovals } from "../src/approval-ownership.mjs";
import { redactTarget } from "../src/approval-redaction.mjs";
import { buildCompanionHud } from "../src/companion-hud.mjs";

const approvals = [
  {
    intent_hash: "intent_own",
    tool: "composio.gmail_send_email",
    target: "composio.gmail_send_email:secret@example.com",
    args: { body: "private body text" },
    agent_id: "user_1",
  },
  {
    intent_hash: "intent_other",
    tool: "composio.gmail_send_email",
    target: "composio.gmail_send_email:other@example.com",
    args: { body: "other user body" },
    agent_id: "user_2",
  },
];

test("only the caller's approvals survive ownership filtering", () => {
  assert.deepEqual(
    filterOwnApprovals(approvals, "user_1").map((item) => item.intent_hash),
    ["intent_own"],
  );
  assert.deepEqual(filterOwnApprovals(approvals, "missing"), []);
});

test("targets are reduced to a structural hint before they reach the HUD", () => {
  assert.equal(
    redactTarget(approvals[0].target, approvals[0].tool),
    "composio.gmail_send_email:[redacted]",
  );
  assert.equal(redactTarget("other", approvals[0].tool), "[redacted]");
  assert.equal(redactTarget(undefined, approvals[0].tool), "[redacted]");
});

test("HUD exposes only redacted summaries, a count and a dashboard link", () => {
  const own = filterOwnApprovals(approvals, "user_1").map((approval) => ({
    intentHash: approval.intent_hash,
    tool: approval.tool,
    target: redactTarget(approval.target, approval.tool),
    risk: "high",
    agentId: approval.agent_id,
    expiry: null,
    runStatus: "pending_approval",
  }));

  const hud = buildCompanionHud(
    own,
    "2026-11-24T00:00:00.000Z",
    "http://localhost:3000/dashboard?tab=receipts",
  );

  assert.equal(hud.paired, true);
  assert.equal(hud.pendingApprovalCount, 1);
  assert.deepEqual(hud.pendingApprovals, [
    {
      id: "intent_own",
      kind: "composio.gmail_send_email",
      redactedTarget: "composio.gmail_send_email:[redacted]",
      createdAt: "2026-11-24T00:00:00.000Z",
    },
  ]);
  assert.deepEqual(Object.keys(hud.pendingApprovals[0]).sort(), [
    "createdAt",
    "id",
    "kind",
    "redactedTarget",
  ]);

  const serialized = JSON.stringify(hud);
  assert.equal(serialized.includes("secret@example.com"), false);
  assert.equal(serialized.includes("private body text"), false);
  assert.equal(serialized.includes("intent_other"), false);
  assert.equal(serialized.includes("args"), false);
});
