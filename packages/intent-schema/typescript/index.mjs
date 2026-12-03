/**
 * Canonical intent contract for TrustClaw AEGIS — Browser/Node reference.
 *
 * MUST stay byte-for-byte compatible with packages/intent-schema/python.
 * Shared vectors live in packages/trust-protocol/test-vectors.json.
 *
 * Canonicalization rules: sorted keys by Unicode code point, no whitespace,
 * raw UTF-8 strings, integers only, no lone surrogates.
 */

import { createHash } from "node:crypto";

export const SCHEMA_VERSION = "aegis.intent/v1";
export const RISK_LEVELS = ["low", "medium", "high", "critical"];
export const FIELDS = [
  "schema_version",
  "run_id",
  "agent_id",
  "tool",
  "action_class",
  "args",
  "target",
  "risk",
  "policy_version",
  "nonce",
  "issued_at",
  "expiry",
];
const REQUIRED_STRINGS = [
  "run_id",
  "agent_id",
  "tool",
  "action_class",
  "target",
  "policy_version",
];
const NONCE_RE = /^[0-9a-f]{32}$/;

export class ContractError extends Error {
  constructor(message) {
    super(message);
    this.name = "ContractError";
  }
}

function compareCodePoints(a, b) {
  const ac = Array.from(a, (ch) => ch.codePointAt(0));
  const bc = Array.from(b, (ch) => ch.codePointAt(0));
  const n = Math.min(ac.length, bc.length);
  for (let i = 0; i < n; i += 1) {
    if (ac[i] !== bc[i]) return ac[i] - bc[i];
  }
  return ac.length - bc.length;
}

function hasLoneSurrogate(value) {
  return Array.from(value).some((ch) => {
    const cp = ch.codePointAt(0);
    return cp >= 0xd800 && cp <= 0xdfff;
  });
}

/** @param {unknown} value @returns {string} */
export function canonicalize(value) {
  if (value === null) return "null";
  if (value === true) return "true";
  if (value === false) return "false";
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value)) {
      throw new ContractError("only safe integer numbers are canonicalizable");
    }
    return String(value);
  }
  if (typeof value === "string") {
    if (hasLoneSurrogate(value)) {
      throw new ContractError("lone surrogates are not allowed");
    }
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalize).join(",")}]`;
  }
  if (typeof value === "object") {
    const keys = Object.keys(value).sort(compareCodePoints);
    const parts = keys.map(
      (key) => `${JSON.stringify(key)}:${canonicalize(value[key])}`,
    );
    return `{${parts.join(",")}}`;
  }
  throw new ContractError(
    `unsupported canonical value type: ${typeof value}`,
  );
}

/** @param {unknown} data @returns {Record<string, unknown>} */
export function validateIntent(data) {
  if (data === null || typeof data !== "object" || Array.isArray(data)) {
    throw new ContractError("intent must be an object");
  }
  const obj = /** @type {Record<string, unknown>} */ (data);
  const keys = Object.keys(obj);

  const unknown = keys.filter((key) => !FIELDS.includes(key));
  if (unknown.length) {
    throw new ContractError(`unknown intent fields: ${unknown.sort().join(", ")}`);
  }
  const missing = FIELDS.filter((key) => !keys.includes(key));
  if (missing.length) {
    throw new ContractError(`missing intent fields: ${missing.join(", ")}`);
  }

  if (obj.schema_version !== SCHEMA_VERSION) {
    throw new ContractError(`schema_version must be ${SCHEMA_VERSION}`);
  }
  for (const name of REQUIRED_STRINGS) {
    if (typeof obj[name] !== "string" || obj[name].length === 0) {
      throw new ContractError(`${name} must be a non-empty string`);
    }
  }
  if (obj.args === null || typeof obj.args !== "object" || Array.isArray(obj.args)) {
    throw new ContractError("args must be an object");
  }
  if (!RISK_LEVELS.includes(/** @type {string} */ (obj.risk))) {
    throw new ContractError(`risk must be one of ${RISK_LEVELS.join(", ")}`);
  }
  if (typeof obj.nonce !== "string" || !NONCE_RE.test(obj.nonce)) {
    throw new ContractError("nonce must be 32 lowercase hex characters");
  }
  for (const name of ["issued_at", "expiry"]) {
    if (!Number.isSafeInteger(obj[name])) {
      throw new ContractError(`${name} must be an integer`);
    }
  }
  if (/** @type {number} */ (obj.expiry) <= /** @type {number} */ (obj.issued_at)) {
    throw new ContractError("expiry must be greater than issued_at");
  }

  canonicalize(obj);
  return Object.fromEntries(FIELDS.map((key) => [key, obj[key]]));
}

/** @param {Record<string, unknown>} intent @returns {string} */
export function intentHash(intent) {
  return createHash("sha256")
    .update(canonicalize(validateIntent(intent)), "utf8")
    .digest("hex");
}
