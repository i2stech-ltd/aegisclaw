import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

import {
  ContractError,
  canonicalize,
  intentHash,
  validateIntent,
} from "../index.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const vectors = JSON.parse(
  readFileSync(resolve(here, "../../../trust-protocol/test-vectors.json"), "utf8"),
);

test("keys sorted by code point, no whitespace", () => {
  assert.equal(canonicalize({ b: 1, a: 2, "é": 3 }), '{"a":2,"b":1,"é":3}');
  assert.equal(canonicalize({ a: [1, 2, { b: true }] }), '{"a":[1,2,{"b":true}]}');
});

test("floats and lone surrogates rejected", () => {
  // JS object keys are always strings, so the Python non-string-key case is
  // inapplicable here. Both runtimes must still agree on canonical bytes.
  assert.throws(() => canonicalize({ amount: 1.5 }), ContractError);
  assert.throws(() => canonicalize("\ud800"), ContractError);
});

test("validateIntent rejects unknown, missing and malformed fields", () => {
  const badUnknown = { ...vectors.intent, extra: "nope" };
  const badMissing = { ...vectors.intent };
  delete badMissing.nonce;
  const badNonce = { ...vectors.intent, nonce: "XYZ" };
  const badRisk = { ...vectors.intent, risk: "probably-fine" };
  const badExpiry = {
    ...vectors.intent,
    expiry: vectors.intent.issued_at - 1,
  };
  for (const bad of [badUnknown, badMissing, badNonce, badRisk, badExpiry]) {
    assert.throws(() => validateIntent(bad), ContractError);
  }
});

test("frozen canonical form and hash", () => {
  assert.equal(canonicalize(vectors.intent), vectors.canonical);
  assert.equal(intentHash(vectors.intent), vectors.intent_hash);
});
