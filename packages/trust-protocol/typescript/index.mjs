/**
 * TrustClaw AEGIS trust protocol — Brain-side verifier + ledger client.
 * Mirrors ../python/trust_protocol/__init__.py exactly.
 * Shared vectors: ../test-vectors.json
 */

import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import {
  canonicalize,
  intentHash,
  validateIntent,
} from "../../intent-schema/typescript/index.mjs";

export const CAPABILITY_VERSION = 1;
export const ROOT_LABEL = "aegis.root-key.v1";
export const GENESIS_ROOT = createHash("sha256")
  .update("aegis.genesis.v1", "utf8")
  .digest("hex");

const BASE_CAVEAT_KEYS = new Set([
  "intent_hash",
  "nonce",
  "issued_at",
  "expiry",
  "max_risk",
  "target",
  "run_id",
  "agent_id",
  "single_use",
]);
// May only be ADDED by attenuation; they narrow the capability.
const ATTENUATION_KEYS = new Set(["target_domain", "max_amount", "require_quorum"]);

function hmacSha256(key, message) {
  return createHmac("sha256", key).update(message, "utf8").digest();
}

function sha256Hex(message) {
  return createHash("sha256").update(message, "utf8").digest("hex");
}

function rootKey(master) {
  if (master.length < 32) throw new Error("master secret must be at least 32 bytes");
  return createHmac("sha256", master).update(ROOT_LABEL, "utf8").digest();
}

function result(ok, reason = "ok") {
  return { ok, reason };
}

/** Extract a comparable domain from gmail:, bank:, https:// or bare targets. */
function domainOf(target) {
  const text = String(target);
  if (text.includes("@")) return text.split("@").at(-1).split("/")[0].toLowerCase();
  if (text.includes("://")) {
    try {
      return new URL(text).hostname.toLowerCase();
    } catch {
      return "";
    }
  }
  return text.split(":").at(-1).split("/")[0].toLowerCase();
}

function amountOf(intent) {
  const args = intent.args;
  if (!args || typeof args !== "object") return null;
  for (const key of ["amount", "total", "value", "amount_minor"]) {
    if (Number.isSafeInteger(args[key])) return args[key];
  }
  return null;
}

function constantTimeHexEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const ab = Buffer.from(a, "hex");
  const bb = Buffer.from(b, "hex");
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

// --------------------------------------------------------------------------- //
// Capabilities
// --------------------------------------------------------------------------- //

/** @param {Buffer} master @param {Record<string, unknown>} rawIntent */
export function issueCapability(master, rawIntent) {
  const intent = validateIntent(rawIntent);
  const identifier = intentHash(intent);
  let mac = hmacSha256(rootKey(master), identifier);
  const caveats = [
    { k: "intent_hash", v: identifier },
    { k: "nonce", v: intent.nonce },
    { k: "issued_at", v: intent.issued_at },
    { k: "expiry", v: intent.expiry },
    { k: "max_risk", v: intent.risk },
    { k: "target", v: intent.target },
    { k: "run_id", v: intent.run_id },
    { k: "agent_id", v: intent.agent_id },
    { k: "single_use", v: true },
  ];
  for (const caveat of caveats) mac = hmacSha256(mac, canonicalize(caveat));
  return {
    v: CAPABILITY_VERSION,
    identifier,
    caveats,
    signature: mac.toString("hex"),
  };
}

/** @param {Buffer} master @param {any} capability @param {Record<string, unknown>} rawIntent @param {{now:number}} opts */
export function verifyCapability(master, capability, rawIntent, { now }) {
  if (!capability || typeof capability !== "object" || capability.v !== CAPABILITY_VERSION) {
    return result(false, "unsupported_capability_version");
  }
  const { caveats, identifier, signature } = capability;
  if (!Array.isArray(caveats) || typeof identifier !== "string" || typeof signature !== "string") {
    return result(false, "malformed_capability");
  }

  let mac = hmacSha256(rootKey(master), identifier);
  const values = {};
  const restrictions = {};
  for (const caveat of caveats) {
    const keys = caveat && typeof caveat === "object" ? Object.keys(caveat).sort() : [];
    if (keys.length !== 2 || keys[0] !== "k" || keys[1] !== "v") {
      return result(false, "malformed_caveat");
    }
    const key = caveat.k;
    if (BASE_CAVEAT_KEYS.has(key)) {
      if (Object.hasOwn(values, key)) return result(false, "duplicate_or_unknown_caveat");
      values[key] = caveat.v;
    } else if (ATTENUATION_KEYS.has(key)) {
      if (Object.hasOwn(restrictions, key)) return result(false, "duplicate_or_unknown_caveat");
      restrictions[key] = caveat.v;
    } else {
      return result(false, "duplicate_or_unknown_caveat");
    }
    mac = hmacSha256(mac, canonicalize(caveat));
  }
  if (!constantTimeHexEqual(mac.toString("hex"), signature)) {
    return result(false, "bad_signature");
  }

  let intent;
  try {
    intent = validateIntent(rawIntent);
  } catch {
    return result(false, "invalid_intent");
  }
  const expected = intentHash(intent);
  if (identifier !== expected) return result(false, "identifier_mismatch");

  const expectedValues = {
    intent_hash: expected,
    nonce: intent.nonce,
    issued_at: intent.issued_at,
    expiry: intent.expiry,
    max_risk: intent.risk,
    target: intent.target,
    run_id: intent.run_id,
    agent_id: intent.agent_id,
    single_use: true,
  };
  for (const [key, value] of Object.entries(expectedValues)) {
    if (!Object.hasOwn(values, key) || values[key] !== value) {
      return result(false, `caveat_mismatch:${key}`);
    }
  }
  if (values.expiry < now) return result(false, "expired");

  // Attenuation restrictions are now ENFORCED, not merely signed.
  if (Object.hasOwn(restrictions, "max_amount")) {
    const limit = restrictions.max_amount;
    const amount = amountOf(intent);
    if (!Number.isSafeInteger(limit) || amount === null || amount > limit) {
      return result(false, "caveat_mismatch:max_amount");
    }
  }
  if (Object.hasOwn(restrictions, "target_domain")) {
    const allowed = String(restrictions.target_domain).toLowerCase().replace(/^\./, "");
    const domain = domainOf(intent.target);
    if (!allowed || !domain || !(domain === allowed || domain.endsWith(`.${allowed}`))) {
      return result(false, "caveat_mismatch:target_domain");
    }
  }
  if (Object.hasOwn(restrictions, "require_quorum")) {
    const needed = restrictions.require_quorum;
    if (!Number.isSafeInteger(needed) || needed < 2) {
      return result(false, "caveat_mismatch:require_quorum");
    }
    // The stateful distinct-approver check is performed by Guardian.execute.
  }
  return result(true);
}

/** Add a restriction without the master secret. Restrictions only. */
export function attenuateCapability(capability, caveat) {
  if (!caveat || typeof caveat !== "object" || Object.keys(caveat).sort().join(",") !== "k,v") {
    throw new Error("caveat must have exactly k and v");
  }
  if (!ATTENUATION_KEYS.has(caveat.k)) {
    throw new Error("only restriction caveats may be added by attenuation");
  }
  const mac = hmacSha256(Buffer.from(capability.signature, "hex"), canonicalize(caveat));
  return {
    v: capability.v,
    identifier: capability.identifier,
    caveats: [...capability.caveats, caveat],
    signature: mac.toString("hex"),
  };
}

// --------------------------------------------------------------------------- //
// Ledger
// --------------------------------------------------------------------------- //

function entryHash(entry) {
  return sha256Hex(
    canonicalize({
      seq: entry.seq,
      prev_root: entry.prev_root,
      payload: entry.payload,
    }),
  );
}

function nextRoot(prevRoot, digest) {
  return sha256Hex(`${prevRoot}:${digest}`);
}

export function appendEntry(entries, payload) {
  const seq = entries.length + 1;
  const prevRoot = entries.length ? entries[entries.length - 1].root : GENESIS_ROOT;
  const digest = entryHash({ seq, prev_root: prevRoot, payload });
  return [
    ...entries,
    {
      seq,
      prev_root: prevRoot,
      payload,
      hash: digest,
      root: nextRoot(prevRoot, digest),
    },
  ];
}

export function verifyLedger(entries) {
  let prevRoot = GENESIS_ROOT;
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    const seq = index + 1;
    if (entry.seq !== seq) return result(false, `seq_mismatch_at_${seq}`);
    if (entry.prev_root !== prevRoot) return result(false, `broken_chain_at_${seq}`);
    const digest = entryHash(entry);
    if (entry.hash !== digest) return result(false, `hash_mismatch_at_${seq}`);
    const root = nextRoot(prevRoot, digest);
    if (entry.root !== root) return result(false, `root_mismatch_at_${seq}`);
    prevRoot = root;
  }
  return { ok: true, reason: "ok", head: prevRoot, length: entries.length };
}
