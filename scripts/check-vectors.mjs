/**
 * Verify the TypeScript implementation reproduces the frozen Python-generated
 * vectors exactly. Run: node scripts/check-vectors.mjs
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

import { canonicalize, intentHash } from "../packages/intent-schema/typescript/index.mjs";
import {
  GENESIS_ROOT,
  appendEntry,
  attenuateCapability,
  issueCapability,
  verifyCapability,
} from "../packages/trust-protocol/typescript/index.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const vectors = JSON.parse(
  readFileSync(resolve(here, "../packages/trust-protocol/test-vectors.json"), "utf8"),
);
const master = Buffer.from(vectors.master_hex, "hex");

assert.equal(GENESIS_ROOT, vectors.genesis_root, "genesis root mismatch");
assert.equal(canonicalize(vectors.intent), vectors.canonical, "canonical form mismatch");
assert.equal(intentHash(vectors.intent), vectors.intent_hash, "intent hash mismatch");
assert.deepEqual(
  issueCapability(master, vectors.intent),
  vectors.capability,
  "capability mismatch",
);
assert.deepEqual(
  verifyCapability(master, vectors.capability, vectors.intent, { now: vectors.verify.now }),
  { ok: vectors.verify.ok, reason: vectors.verify.reason },
  "valid verification mismatch",
);
assert.deepEqual(
  verifyCapability(
    master,
    vectors.capability,
    vectors.intent,
    { now: vectors.intent.expiry + 1 },
  ),
  vectors.expired_verify,
  "expired verification mismatch",
);

const att = vectors.attenuated;
assert.deepEqual(
  issueCapability(master, vectors.payment_intent),
  vectors.payment_capability,
  "payment capability mismatch",
);
for (const [label, caveat] of [
  ["amount_ok", { k: "max_amount", v: 500 }],
  ["amount_too_low", { k: "max_amount", v: 100 }],
  ["domain_ok", { k: "target_domain", v: "example.com" }],
  ["domain_bad", { k: "target_domain", v: "evil.test" }],
]) {
  const capability = attenuateCapability(vectors.payment_capability, caveat);
  if (label === "amount_ok") {
    assert.deepEqual(capability, att.amount_ok_capability, "attenuation mismatch");
  }
  const actual = verifyCapability(master, capability, vectors.payment_intent, {
    now: vectors.verify.now,
  });
  assert.deepEqual(actual, att[`${label}_verify`], `attenuation enforcement mismatch: ${label}`);
}

let ledger = [];
for (const payload of vectors.ledger_payloads) ledger = appendEntry(ledger, payload);
assert.deepEqual(ledger, vectors.ledger, "ledger mismatch");

console.log("cross-language vectors: OK (TypeScript matches Python)");
