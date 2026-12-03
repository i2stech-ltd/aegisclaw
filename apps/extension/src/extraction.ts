import {
  MAX_PAGE_CHARS,
  MAX_SECRET_VALUE_CHARS,
  MAX_TITLE_CHARS,
  MAX_URL_CHARS,
  UNTRUSTED_PREFIX,
} from "./constants.ts";
import type { RawPageData, SafePageData } from "./types.ts";

const TOKEN_PATTERNS: readonly RegExp[] = [
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
  /\b(?:sk|pk|rk|ghp|gho|github_pat|xox[baprs]|AIza|AKIA)[A-Za-z0-9_-]{12,}\b/g,
  /\b(?:bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi,
  /\b(?:authorization|api[-_ ]?key|access[-_ ]?token|refresh[-_ ]?token|secret|password|passwd|pwd|session|cookie|csrf|nonce|otp|private[-_ ]?key)\s*[:=]\s*["']?[^\s,;"'}\]]{4,}/gi,
  /\b(?:localStorage|sessionStorage)\s*\.\s*(?:setItem|getItem|removeItem|clear)\s*\([^)\n]{0,700}\)/gi,
  /\bdocument\.cookie\s*=\s*[^;\n]{1,500}/gi,
  /([?&](?:token|key|secret|password|pwd|session|auth|api_key|access_token)=)([^&#\s]+)/gi,
  /\b[0-9a-fA-F]{32,}\b/g,
  /\b[A-Za-z0-9_-]{40,}\b/g,
];

export function capText(text: string, maxLength: number): string {
  return text.length > maxLength ? text.slice(0, maxLength) : text;
}

function redactExactSecrets(text: string, secretValues: readonly string[]): string {
  let result = text;
  for (const secret of secretValues) {
    if (secret.length < 4 || secret.length > MAX_SECRET_VALUE_CHARS) continue;
    if (result.includes(secret)) result = result.split(secret).join("[redacted]");
  }
  return result;
}

export function redactSensitiveText(
  text: string,
  secretValues: readonly string[] = [],
): string {
  let result = redactExactSecrets(text, secretValues);
  for (const pattern of TOKEN_PATTERNS) {
    pattern.lastIndex = 0;
    result = result.replace(pattern, "[redacted]");
  }
  return result;
}

export function sanitizePageData(raw: RawPageData): SafePageData {
  const secrets = raw.secretValues;
  const source = raw.selection.trim().length > 0 ? raw.selection : raw.bodyText;
  return {
    url: capText(redactSensitiveText(raw.url, secrets), MAX_URL_CHARS),
    title: capText(redactSensitiveText(raw.title, secrets), MAX_TITLE_CHARS),
    text: capText(redactSensitiveText(source, secrets), MAX_PAGE_CHARS),
  };
}

export function buildUntrustedPageMessage(data: SafePageData): string {
  const body = data.text.length > 0 ? data.text : "(empty page)";
  const quoted = body
    .split(/\r?\n/)
    .map((line) => `> ${line}`)
    .join("\n");
  return `${UNTRUSTED_PREFIX}\nURL: ${data.url}\nTitle: ${data.title}\n${quoted}`;
}
