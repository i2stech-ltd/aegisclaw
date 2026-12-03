import { MAX_PENDING_ITEMS, MAX_REDACTED_TARGET_CHARS } from "../constants.ts";
import type {
  CompanionHud,
  HudPayload,
  JsonObject,
  JsonValue,
  PendingApprovalItem,
} from "../types.ts";
import { isHttpUrl, isJsonObject, isSameOrigin, readCount, readString } from "./validate.ts";

function unwrapTrpcData(value: JsonValue): JsonValue {
  if (!isJsonObject(value)) throw new Error("Invalid companion HUD response");
  if (hasKey(value, "error")) throw new Error("Companion HUD request failed");
  const result = value["result"];
  let data: JsonValue | undefined = value;
  if (isJsonObject(result) && hasKey(result, "data")) data = result["data"];
  if (data === undefined) throw new Error("Invalid companion HUD response");

  if (isJsonObject(data) && hasKey(data, "json")) {
    const meta = data["meta"];
    const json = data["json"];
    if ((meta !== undefined && !isJsonObject(meta)) || json === undefined) {
      throw new Error("Invalid companion HUD response");
    }
    return json;
  }
  return data;
}

function hasKey(record: JsonObject, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function parsePendingItem(value: JsonValue): PendingApprovalItem {
  if (!isJsonObject(value)) throw new Error("Invalid pending entry");
  const id = readString(value, "id", 200);
  const kind = readString(value, "kind", 100);
  const redactedTarget = readString(value, "redactedTarget", MAX_REDACTED_TARGET_CHARS, {
    allowEmpty: true,
  });
  const createdAt = readString(value, "createdAt", 64);
  if (id === null || kind === null || redactedTarget === null || createdAt === null) {
    throw new Error("Invalid pending entry");
  }
  return { id, kind, redactedTarget, createdAt };
}

export function parseHudResponse(value: JsonValue, brainBaseUrl: string): HudPayload {
  const payload = unwrapTrpcData(value);
  if (!isJsonObject(payload)) throw new Error("Invalid companion HUD payload");

  const paired = payload["paired"];
  if (paired === false) return { paired: false };
  if (paired !== true) throw new Error("Invalid companion HUD pairing state");

  const pendingApprovalCount = readCount(payload["pendingApprovalCount"], 1_000_000);
  const rawItems = payload["pendingApprovals"];
  if (pendingApprovalCount === null || !Array.isArray(rawItems)) {
    throw new Error("Invalid companion HUD payload");
  }
  if (rawItems.length > MAX_PENDING_ITEMS) throw new Error("Companion HUD payload too large");

  const pendingApprovals: PendingApprovalItem[] = [];
  for (const item of rawItems) pendingApprovals.push(parsePendingItem(item));

  const receiptsUrl = readString(payload, "receiptsUrl", 2000);
  if (
    receiptsUrl === null ||
    !isHttpUrl(receiptsUrl) ||
    !isSameOrigin(receiptsUrl, brainBaseUrl)
  ) {
    throw new Error("Invalid Mission Control link");
  }

  const hud: CompanionHud = {
    paired: true,
    pendingApprovalCount,
    pendingApprovals,
    receiptsUrl,
  };
  return hud;
}
