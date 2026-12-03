/** Narrow companion bearer tokens. No token material is ever logged or echoed. */

import { createHash, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";

const scopeSchema = z.enum(["trust:read", "chat:write"]);

export const COMPANION_PREFIX = "aegis-companion:";
export const COMPANION_SCOPES = Object.freeze(scopeSchema.options);
export const COMPANION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const BEARER_PATTERN = /^Bearer ([^\s,]{1,512})$/;
const TOKEN_PREFIX = "acp_";

const companionValueSchema = z
  .object({
    userId: z.string().min(1),
    scopes: z.array(scopeSchema),
  })
  .strict();

/** @param {Headers | Record<string, string | undefined>} headers */
export function bearerTokenFromHeaders(headers) {
  const raw =
    headers instanceof Headers
      ? headers.get("authorization")
      : headers.authorization ?? headers.Authorization;
  if (typeof raw !== "string") return null;
  const match = BEARER_PATTERN.exec(raw);
  return match?.[1] ?? null;
}

/** @param {string} token */
export function isCompanionTokenShape(token) {
  return token.startsWith(TOKEN_PREFIX);
}

/** @param {Headers | Record<string, string | undefined>} headers */
export function hasCompanionAuthorization(headers) {
  const token = bearerTokenFromHeaders(headers);
  return token !== null && isCompanionTokenShape(token);
}

/** @param {string} token */
export function hashToken(token) {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** @param {string} token */
export function companionIdentifier(token) {
  return `${COMPANION_PREFIX}${hashToken(token)}`;
}

/** @param {string} identifier */
export function hintFromIdentifier(identifier) {
  const hash = identifier.startsWith(COMPANION_PREFIX)
    ? identifier.slice(COMPANION_PREFIX.length)
    : identifier;
  return hash.slice(0, 4);
}

export function newCompanionToken() {
  return `${TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
}

/**
 * @param {string} userId
 * @param {string} token
 * @param {number} [nowMs]
 */
export function newCompanionRecord(userId, token, nowMs = Date.now()) {
  return {
    id: randomUUID(),
    identifier: companionIdentifier(token),
    value: JSON.stringify({ userId, scopes: [...COMPANION_SCOPES] }),
    expiresAt: new Date(nowMs + COMPANION_TTL_MS).toISOString(),
  };
}

/** @param {string} raw */
export function parseCompanionValue(raw) {
  let candidate;
  try {
    candidate = JSON.parse(raw);
  } catch {
    return null;
  }
  const parsed = companionValueSchema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}

/**
 * @param {{identifier: string, value: string, expiresAt: Date | string | number}} record
 * @param {number} [nowMs]
 */
export function parseCompanionRecord(record, nowMs = Date.now()) {
  const value = parseCompanionValue(record.value);
  if (!value) return null;
  const expiresAtMs =
    record.expiresAt instanceof Date
      ? record.expiresAt.getTime()
      : new Date(record.expiresAt).getTime();
  if (!Number.isFinite(expiresAtMs) || expiresAtMs <= nowMs) return null;
  return value;
}

/**
 * @param {string | null} token
 * @param {(identifier: string) => Promise<{identifier: string, value: string, expiresAt: Date | string | number} | null>} lookup
 * @param {number} [nowMs]
 */
export async function resolveCompanionToken(token, lookup, nowMs = Date.now()) {
  if (typeof token !== "string" || token.length === 0) return null;
  const identifier = companionIdentifier(token);
  const record = await lookup(identifier);
  if (!record || record.identifier !== identifier) return null;
  return parseCompanionRecord(record, nowMs);
}

/**
 * @param {{userId: string, scopes: string[]}} principal
 * @param {"trust:read" | "chat:write"} scope
 */
export function hasCompanionScope(principal, scope) {
  return principal.scopes.includes(scope);
}

/**
 * @param {{session: {user: {id: string}} | null | undefined}} context
 * @returns {boolean}
 */
export function canUseProtectedProcedure(context) {
  const userId = context.session?.user?.id;
  return typeof userId === "string" && userId.length > 0;
}

/**
 * @param {{
 *   session: {user: {id: string}} | null | undefined,
 *   companion: {userId: string, scopes: string[]} | null | undefined,
 * }} context
 */
export function resolveChatPrincipal(context) {
  const sessionUserId = context.session?.user?.id;
  if (typeof sessionUserId === "string" && sessionUserId.length > 0) {
    return { userId: sessionUserId, via: "session" };
  }
  if (
    context.companion &&
    hasCompanionScope(context.companion, "chat:write")
  ) {
    return { userId: context.companion.userId, via: "companion" };
  }
  return null;
}
