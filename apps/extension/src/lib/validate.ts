import type { JsonObject, JsonValue } from "../types.ts";

export function parseJson(text: string): JsonValue {
  return JSON.parse(text) as JsonValue;
}

export function hasOwn(record: JsonObject, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

export function isJsonObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readString(
  record: JsonObject,
  key: string,
  maxLength: number,
  options: { allowEmpty?: boolean } = {},
): string | null {
  const value: JsonValue | undefined = record[key];
  if (typeof value !== "string") return null;
  if (value.length > maxLength) return null;
  if (!options.allowEmpty && value.trim().length === 0) return null;
  return value;
}

export function readBoolean(record: JsonObject, key: string): boolean | null {
  const value: JsonValue | undefined = record[key];
  return typeof value === "boolean" ? value : null;
}

export function readCount(
  value: JsonValue | undefined,
  max: number,
): number | null {
  if (typeof value !== "number") return null;
  if (!Number.isSafeInteger(value) || value < 0 || value > max) return null;
  return value;
}

export function readStringArray(
  record: JsonObject,
  key: string,
  maxItems: number,
  maxItemLength: number,
): readonly string[] | null {
  const value: JsonValue | undefined = record[key];
  if (!Array.isArray(value) || value.length > maxItems) return null;
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== "string" || item.length > maxItemLength) return null;
    out.push(item);
  }
  return out;
}

export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export function normalizeBaseUrl(value: string): string | null {
  if (!isHttpUrl(value)) return null;
  const url = new URL(value);
  if (url.username !== "" || url.password !== "") return null;
  if (url.search !== "" || url.hash !== "") return null;
  return value.replace(/\/+$/, "");
}

export function resolveEndpoint(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/+$/, "")}${path}`;
}

export function urlOrigin(value: string): string | null {
  if (!isHttpUrl(value)) return null;
  return new URL(value).origin;
}

export function isSameOrigin(left: string, right: string): boolean {
  const a = urlOrigin(left);
  const b = urlOrigin(right);
  return a !== null && b !== null && a === b;
}
