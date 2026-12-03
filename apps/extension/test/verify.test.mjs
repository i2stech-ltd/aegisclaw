import test from "node:test";
import assert from "node:assert/strict";
import { parseLedgerVerification } from "../src/lib/verify-schema.ts";
import { parseJson } from "../src/lib/validate.ts";

test("accepts a valid ledger verification and ignores extra fields", () => {
  const parsed = parseLedgerVerification(
    parseJson('{"ok":true,"reason":"ok","head":"abc123","length":7,"extra":"ignored"}'),
  );
  assert.deepEqual(parsed, { ok: true, reason: "ok", head: "abc123", length: 7 });
});

test("accepts a failure result without head or length", () => {
  const parsed = parseLedgerVerification(
    parseJson('{"ok":false,"reason":"seq_mismatch_at_1"}'),
  );
  assert.deepEqual(parsed, {
    ok: false,
    reason: "seq_mismatch_at_1",
    head: null,
    length: null,
  });
});

test("rejects malformed verification payloads", () => {
  const invalid = [
    "[]",
    '{"ok":"true","reason":"ok","head":"abc","length":1}',
    '{"ok":true,"reason":"ok","head":"","length":1}',
    '{"ok":true,"reason":"ok","head":"abc","length":-1}',
    '{"ok":true,"reason":"ok","head":"abc","length":1.5}',
    '{"ok":true,"reason":"ok","head":"abc","length":"1"}',
    '{"ok":false,"reason":"bad","head":123}',
  ];
  for (const payload of invalid) {
    assert.throws(() => parseLedgerVerification(parseJson(payload)));
  }
});
