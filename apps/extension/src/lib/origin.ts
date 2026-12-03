import { LOCALHOST_ORIGINS } from "../constants.ts";
import type { ExtensionSettings } from "../types.ts";
import { normalizeBaseUrl, urlOrigin } from "./validate.ts";

// A pasted or mistyped endpoint must never become a credential sink.
const FORBIDDEN_HOST_FRAGMENTS: readonly string[] = [
  "composio",
  "github",
  "openai",
  "anthropic",
  "googleapis",
  "slack",
  "telegram",
  "notion",
];

function isProviderOrigin(origin: string): boolean {
  try {
    const host = new URL(origin).hostname.toLowerCase();
    return FORBIDDEN_HOST_FRAGMENTS.some((fragment) => host.includes(fragment));
  } catch {
    return true;
  }
}

export function allowlistedOrigins(settings: ExtensionSettings): readonly string[] {
  const candidates = [
    settings.brainBaseUrl,
    settings.guardianBaseUrl,
    ...LOCALHOST_ORIGINS,
  ];
  const origins: string[] = [];
  for (const candidate of candidates) {
    const normalized = normalizeBaseUrl(candidate);
    const origin = normalized === null ? null : urlOrigin(normalized);
    if (origin !== null && !isProviderOrigin(origin) && !origins.includes(origin)) {
      origins.push(origin);
    }
  }
  return origins;
}

export function requireAllowlistedBaseUrl(
  baseUrl: string,
  allowedOrigins: readonly string[],
): string {
  const normalized = normalizeBaseUrl(baseUrl);
  if (normalized === null) throw new Error("Invalid configured base URL");
  const origin = urlOrigin(normalized);
  if (origin === null || isProviderOrigin(origin) || !allowedOrigins.includes(origin)) {
    throw new Error("Destination origin is not allowlisted");
  }
  return normalized;
}
