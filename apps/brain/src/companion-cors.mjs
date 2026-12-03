/** Exact-origin CORS for the two browser-companion endpoints. Never sends cookies. */

const EXTENSION_ORIGIN = /^(?:chrome|moz)-extension:\/\/[a-z0-9-]+$/i;
const ALLOWED_METHODS = new Set(["GET", "POST"]);
const ALLOWED_HEADERS = new Set([
  "authorization",
  "content-type",
  "x-trpc-source",
  "trpc-accept",
]);
const ALLOW_HEADER_LIST =
  "Authorization, Content-Type, X-Trpc-Source, Trpc-Accept";

/**
 * @param {string | undefined} raw
 * @returns {string[]}
 */
export function parseCompanionOrigins(raw) {
  if (typeof raw !== "string") return [];
  /** @type {string[]} */
  const origins = [];
  for (const part of raw.split(",")) {
    const origin = part.trim();
    if (EXTENSION_ORIGIN.test(origin) && !origins.includes(origin)) {
      origins.push(origin);
    }
  }
  return origins;
}

/**
 * @param {string | undefined} rawOrigins
 * @param {string | null} origin
 * @param {string | null} [requestedMethod]
 * @param {string | null} [requestedHeaders]
 * @param {boolean} [privateNetworkRequested]
 * @returns {Record<string, string>}
 */
export function companionCorsHeaders(
  rawOrigins,
  origin,
  requestedMethod = null,
  requestedHeaders = null,
  privateNetworkRequested = false,
) {
  /** @type {Record<string, string>} */
  const headers = { Vary: "Origin" };
  const allowed = parseCompanionOrigins(rawOrigins);
  if (typeof origin !== "string" || !allowed.includes(origin)) return headers;
  if (requestedMethod !== null && !ALLOWED_METHODS.has(requestedMethod.toUpperCase())) {
    return headers;
  }
  if (requestedHeaders !== null) {
    const names = requestedHeaders
      .split(",")
      .map((name) => name.trim().toLowerCase())
      .filter((name) => name.length > 0);
    if (!names.every((name) => ALLOWED_HEADERS.has(name))) return headers;
  }

  headers["Access-Control-Allow-Origin"] = origin;
  headers["Access-Control-Allow-Methods"] = "GET, POST";
  headers["Access-Control-Allow-Headers"] = ALLOW_HEADER_LIST;
  headers["Access-Control-Expose-Headers"] = "X-Stream-Id";
  headers["Access-Control-Max-Age"] = "600";
  // Local development reaches a private-network Brain from an extension page.
  if (privateNetworkRequested) {
    headers["Access-Control-Allow-Private-Network"] = "true";
  }
  return headers;
}

/**
 * @param {string | undefined} rawOrigins
 * @param {Request} request
 * @param {Response} response
 * @returns {Response}
 */
export function withCompanionCors(rawOrigins, request, response) {
  const headers = companionCorsHeaders(
    rawOrigins,
    request.headers.get("origin"),
  );
  const result = new Response(response.body, response);
  for (const [key, value] of Object.entries(headers)) {
    result.headers.set(key, value);
  }
  return result;
}

/**
 * @param {string | undefined} rawOrigins
 * @param {Request} request
 * @returns {Response}
 */
export function companionPreflight(rawOrigins, request) {
  const headers = companionCorsHeaders(
    rawOrigins,
    request.headers.get("origin"),
    request.headers.get("access-control-request-method"),
    request.headers.get("access-control-request-headers"),
    request.headers.get("access-control-request-private-network") === "true",
  );
  // Unknown origins and unsafe methods simply get no CORS grant.
  return new Response(null, { status: 204, headers });
}
