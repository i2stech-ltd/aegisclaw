import test from "node:test";
import assert from "node:assert/strict";
import { parseHudResponse } from "../src/lib/hud-schema.ts";
import { parseJson } from "../src/lib/validate.ts";

const brain = "https://brain.example.test";
const payload = {
  paired: true,
  pendingApprovalCount: 2,
  pendingApprovals: [
    {
      id: "ap_1",
      kind: "tool_call",
      redactedTarget: "tool://***",
      createdAt: "2026-11-24T00:00:00Z",
    },
    {
      id: "ap_2",
      kind: "memory_write",
      redactedTarget: "memory://***",
      createdAt: "2026-11-24T01:00:00Z",
    },
  ],
  receiptsUrl: `${brain}/dashboard/trust`,
};

test("parses a direct companion HUD payload", () => {
  assert.deepEqual(parseHudResponse(parseJson(JSON.stringify(payload)), brain), payload);
});

test("parses a tRPC SuperJSON envelope and ignores extra fields", () => {
  const envelope = {
    result: {
      data: {
        json: { ...payload, unexpected: "ignored" },
        meta: { values: {} },
      },
    },
  };
  assert.equal(parseHudResponse(parseJson(JSON.stringify(envelope)), brain).paired, true);
});

test("reports an explicit unpaired state", () => {
  assert.deepEqual(parseHudResponse(parseJson('{"paired":false}'), brain), { paired: false });
});

test("rejects cross-origin links and malformed HUD data", () => {
  const offOrigin = { ...payload, receiptsUrl: "https://elsewhere.test/dashboard" };
  assert.throws(() => parseHudResponse(parseJson(JSON.stringify(offOrigin)), brain));

  const badCount = { ...payload, pendingApprovalCount: -1 };
  assert.throws(() => parseHudResponse(parseJson(JSON.stringify(badCount)), brain));

  const badItem = { ...payload, pendingApprovals: [{ id: "x" }] };
  assert.throws(() => parseHudResponse(parseJson(JSON.stringify(badItem)), brain));

  const errorEnvelope = { error: { message: "secret-bearing error" } };
  assert.throws(() => parseHudResponse(parseJson(JSON.stringify(errorEnvelope)), brain));
});
