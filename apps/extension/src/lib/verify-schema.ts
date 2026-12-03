import { MAX_HEAD_CHARS, MAX_REASON_CHARS } from "../constants.ts";
import type { JsonObject, JsonValue, LedgerVerification } from "../types.ts";
import {
  hasOwn,
  isJsonObject,
  readBoolean,
  readCount,
  readString,
} from "./validate.ts";

function readOptionalHead(record: JsonObject, required: boolean): string | null {
  if (!hasOwn(record, "head") && !required) return null;
  const head = readString(record, "head", MAX_HEAD_CHARS);
  if (head === null) throw new Error("Invalid ledger verification head");
  return head;
}

function readOptionalLength(record: JsonObject, required: boolean): number | null {
  if (!hasOwn(record, "length") && !required) return null;
  const value = record["length"];
  const length = readCount(value, Number.MAX_SAFE_INTEGER);
  if (length === null) throw new Error("Invalid ledger verification length");
  return length;
}

export function parseLedgerVerification(value: JsonValue): LedgerVerification {
  if (!isJsonObject(value)) throw new Error("Invalid ledger verification payload");

  const ok = readBoolean(value, "ok");
  const reason = readString(value, "reason", MAX_REASON_CHARS, { allowEmpty: true });
  if (ok === null || reason === null) {
    throw new Error("Invalid ledger verification payload");
  }

  const head = readOptionalHead(value, ok);
  const length = readOptionalLength(value, ok);

  return { ok, reason, head, length };
}
