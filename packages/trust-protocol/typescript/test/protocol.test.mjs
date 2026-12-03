import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

import {
  GENESIS_ROOT,
  appendEntry,
  attenuateCapability,
  issueCapability,
  verifyCapability,
  verifyLedger,
} from "../index.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const vectors = JSON.parse(
  readFileSync(resolve(here, "../../test-vectors.json"), "utf8"),
);
const master = Buffer.from(vectors.master_hex, "hex");
const intent = vectors.intent;
const now = vectors.verify.now;

test("frozen capability and verification", () => {
  assert.deepEqual(issueCapability(master, intent), vectors.capability);
  assert.deepEqual(
    verifyCapability(master, vectors.capability, intent, { now }),
    { ok: true, reason: "ok" },
  );
});

test("expiry, payload swap and caveat tampering are denied", () => {
  assert.deepEqual(
    verifyCapability(master, vectors.capability, intent, { now: intent.expiry + 1 }),
    vectors.expired_verify,
  );

  const swapped = structuredClone(intent);
  swapped.args.to = "attacker@evil.test";
  assert.deepEqual(
    verifyCapability(master, vectors.capability, swapped, { now }),
    vectors.tampered_intent_verify,
  );

  const tampered = structuredClone(vectors.capability);
  tampered.caveats.find((c) => c.k === "target").v = "gmail:attacker@evil.test";
  assert.deepEqual(
    verifyCapability(master, tampered, intent, { now }),
    vectors.tampered_capability_verify,
  );
});

test("wrong master secret is denied", () => {
  assert.equal(
    verifyCapability(Buffer.alloc(32, 0x62), vectors.capability, intent, { now }).ok,
    false,
  );
});

test("attenuation narrows without the secret and cannot loosen base caveats", () => {
  const narrowed = attenuateCapability(vectors.capability, {
    k: "target_domain",
    v: "example.com",
  });
  assert.notEqual(narrowed.signature, vectors.capability.signature);
  assert.equal(verifyCapability(master, narrowed, intent, { now }).ok, true);

  assert.throws(() =>
    attenuateCapability(vectors.capability, { k: "expiry", v: 9_999_999_999 }),
  );
  assert.throws(() =>
    attenuateCapability(vectors.capability, { k: "single_use", v: false }),
  );
});

test("duplicate caveat denied", () => {
  const duplicated = structuredClone(vectors.capability);
  duplicated.caveats.push({ k: "nonce", v: intent.nonce });
  const result = verifyCapability(master, duplicated, intent, { now });
  assert.equal(result.ok, false);
  assert.equal(result.reason, "duplicate_or_unknown_caveat");
});

test("frozen ledger and tamper detection", () => {
  let entries = [];
  for (const payload of vectors.ledger_payloads) entries = appendEntry(entries, payload);
  assert.deepEqual(entries, vectors.ledger);
  assert.equal(verifyLedger(entries).ok, true);
  assert.equal(verifyLedger(entries).head, vectors.ledger.at(-1).root);
  assert.equal(vectors.ledger[0].prev_root, GENESIS_ROOT);

  const tampered = structuredClone(vectors.ledger);
  tampered[0].payload.decision = "approved";
  assert.equal(verifyLedger(tampered).ok, false);
  assert.equal(verifyLedger(vectors.ledger.slice(1)).ok, false);
  assert.equal(verifyLedger([...vectors.ledger].reverse()).ok, false);
});
