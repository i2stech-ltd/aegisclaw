/** Dependency-free deploy validation for AEGISCLAW by I2sltd.tech. Never prints secrets. */

import { readFileSync } from "node:fs";

const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

export const VERSION = packageJson.version;

export function envTemplate() {
  return `# AEGISCLAW production environment template by I2sltd.tech
AEGIS_MASTER_KEY_HEX=REPLACE_WITH_32_BYTE_HEX
AEGIS_BRAIN_TOKEN=REPLACE_WITH_BRAIN_TOKEN
AEGIS_APPROVER_TOKEN=REPLACE_WITH_APPROVER_TOKEN
AEGIS_EXECUTOR_TOKEN=REPLACE_WITH_EXECUTOR_TOKEN

# Optional browser companion: a FOURTH distinct verify-only token. It grants
# only the Guardian verification reads and is never used by the Brain.
# AEGIS_COMPANION_TOKEN=REPLACE_WITH_COMPANION_VERIFY_TOKEN
# Exact extension origins only (comma-separated, no wildcards):
# AEGIS_COMPANION_ORIGINS=chrome-extension://ID,moz-extension://UUID
# AEGIS_COMPANION_IDENTITY=spiffe://aegisclaw/companion-gateway

# Optional identity-bound Guardian auth. Every identity and TLS value is
# required together; the browser needs the verify-only gateway above.
# AEGIS_AUTH_MODE=identity
# AEGIS_IDENTITY_SOURCE=mtls
# AEGIS_TLS_CERT=REPLACE_WITH_GUARDIAN_SERVER_CERT_PATH
# AEGIS_TLS_KEY=REPLACE_WITH_GUARDIAN_SERVER_KEY_PATH
# AEGIS_TLS_CA=REPLACE_WITH_CLIENT_CA_PATH
# AEGIS_BRAIN_IDENTITY=spiffe://aegisclaw/brain
# AEGIS_APPROVER_IDENTITY=spiffe://aegisclaw/approver
# AEGIS_EXECUTOR_IDENTITY=spiffe://aegisclaw/executor

# Deterministic local tools are OFF by default in identity mode. Leave unset
# in production. Only set true for a controlled migration and remove it once
# real adapter execution is confirmed; otherwise a deployment can report a
# side effect that never left the Guardian process.
# AEGIS_ALLOW_LOCAL_TOOLS=true

AEGIS_HOST=127.0.0.1
AEGIS_PORT=8787
AEGIS_DB_PATH=/var/lib/aegis/guardian.db

# Provider credentials — Guardian process ONLY, never the Brain/Next.js app.
# Composio adapter reads this variable by default.
AEGIS_COMPOSIO_API_KEY=REPLACE_WITH_COMPOSIO_KEY
# Generic HTTP adapters use whatever name you put in their api_key_env, e.g.:
# AEGIS_GITHUB_TOKEN=REPLACE_WITH_HTTP_PROVIDER_TOKEN

# Recommended: separate signing key and external target
AEGIS_ANCHOR_KEY_HEX=REPLACE_WITH_DIFFERENT_32_BYTE_HEX
AEGIS_ANCHOR_URL=https://transparency.example.com/aegis

# Optional: Guardian-side approval webhook (Telegram bridge)
# AEGIS_APPROVAL_WEBHOOK_URL=https://approvals.example.com/aegis
# AEGIS_APPROVAL_WEBHOOK_TOKEN=REPLACE_WITH_WEBHOOK_TOKEN

# Never set this in production; it grants every scope.
# AEGIS_API_TOKEN=
`;
}

function truthy(value) {
  return ["1", "true", "yes", "on"].includes(String(value ?? "").toLowerCase());
}

function hexByteLength(value) {
  if (typeof value !== "string" || !/^[0-9a-f]+$/i.test(value) || value.length % 2 !== 0) {
    return null;
  }
  return Buffer.from(value, "hex").length;
}

function parseUrl(value) {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

export function parseEnvFile(text) {
  const env = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const separator = line.indexOf("=");
    if (separator < 1) continue;
    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    env[key] = value;
  }
  return env;
}

export function deployCheck(env) {
  const issues = [];
  const warnings = [];

  const masterLength = hexByteLength(env.AEGIS_MASTER_KEY_HEX);
  if (masterLength === null) {
    issues.push("AEGIS_MASTER_KEY_HEX must be even-length hexadecimal");
  } else if (masterLength < 32) {
    issues.push(`AEGIS_MASTER_KEY_HEX must be at least 32 bytes (got ${masterLength})`);
  }

  if (env.AEGIS_API_TOKEN) {
    issues.push("AEGIS_API_TOKEN grants all scopes; unset it and use scoped tokens");
  }

  const tokenNames = ["AEGIS_BRAIN_TOKEN", "AEGIS_APPROVER_TOKEN", "AEGIS_EXECUTOR_TOKEN"];
  const missing = tokenNames.filter((name) => !env[name]);
  if (missing.length) issues.push(`missing scoped tokens: ${missing.join(", ")}`);
  const values = tokenNames.map((name) => env[name]).filter(Boolean);
  if (new Set(values).size !== values.length) {
    issues.push("scoped tokens must be distinct secrets");
  }

  const companionToken = env.AEGIS_COMPANION_TOKEN;
  const companionOrigins = String(env.AEGIS_COMPANION_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
  const extensionOrigin = /^(?:chrome|moz)-extension:\/\/[a-z0-9-]+$/i;
  if (companionToken) {
    if (values.includes(companionToken)) {
      issues.push("AEGIS_COMPANION_TOKEN must be distinct from the three role tokens");
    }
    if (companionOrigins.length === 0) {
      issues.push("AEGIS_COMPANION_TOKEN requires exact AEGIS_COMPANION_ORIGINS");
    } else if (companionOrigins.some((origin) => !extensionOrigin.test(origin))) {
      issues.push("AEGIS_COMPANION_ORIGINS must contain exact chrome-extension or moz-extension origins only");
    }
  } else if (companionOrigins.length > 0) {
    warnings.push("AEGIS_COMPANION_ORIGINS is set without AEGIS_COMPANION_TOKEN; the browser companion is disabled");
  }

  if (env.AEGIS_AUTH_MODE === "identity") {
    if (env.AEGIS_IDENTITY_SOURCE !== "mtls") {
      issues.push("identity mode requires AEGIS_IDENTITY_SOURCE=mtls");
    }
    const identityKeys = [
      "AEGIS_TLS_CERT",
      "AEGIS_TLS_KEY",
      "AEGIS_TLS_CA",
      "AEGIS_BRAIN_IDENTITY",
      "AEGIS_APPROVER_IDENTITY",
      "AEGIS_EXECUTOR_IDENTITY",
    ];
    const missingIdentity = identityKeys.filter((name) => !env[name]);
    if (missingIdentity.length) {
      issues.push(`identity mode requires: ${missingIdentity.join(", ")}`);
    }
    if (!companionToken) {
      issues.push("identity mode requires AEGIS_COMPANION_TOKEN for the verify-only gateway");
    }
    if (!env.AEGIS_COMPANION_IDENTITY) {
      issues.push("identity mode requires AEGIS_COMPANION_IDENTITY");
    }
  } else if (env.AEGIS_AUTH_MODE && env.AEGIS_AUTH_MODE !== "dev") {
    issues.push("AEGIS_AUTH_MODE must be dev or identity");
  }

  const anchorPath = env.AEGIS_ANCHOR_PATH;
  const anchorUrl = env.AEGIS_ANCHOR_URL;
  if (anchorPath && anchorUrl) {
    issues.push("set either AEGIS_ANCHOR_PATH or AEGIS_ANCHOR_URL, not both");
  } else if (!anchorPath && !anchorUrl) {
    warnings.push("no ledger anchor configured; DB-only tampering is detectable, host compromise is not");
  }

  if (anchorUrl) {
    const parsed = parseUrl(anchorUrl);
    if (!parsed || !["http:", "https:"].includes(parsed.protocol)) {
      issues.push("AEGIS_ANCHOR_URL must be an http(s) URL");
    } else if (parsed.protocol !== "https:" && !truthy(env.AEGIS_ANCHOR_ALLOW_PRIVATE)) {
      issues.push("AEGIS_ANCHOR_URL uses plaintext HTTP without AEGIS_ANCHOR_ALLOW_PRIVATE");
    }
  }

  const anchorKeyLength = env.AEGIS_ANCHOR_KEY_HEX
    ? hexByteLength(env.AEGIS_ANCHOR_KEY_HEX)
    : null;
  if (env.AEGIS_ANCHOR_KEY_HEX && (anchorKeyLength === null || anchorKeyLength < 32)) {
    issues.push("AEGIS_ANCHOR_KEY_HEX must be at least 32 bytes");
  } else if (anchorKeyLength === null && (anchorPath || anchorUrl)) {
    warnings.push("no separate AEGIS_ANCHOR_KEY_HEX; anchor key will be derived from the master key");
  }

  if (env.AEGIS_APPROVAL_WEBHOOK_URL) {
    const parsed = parseUrl(env.AEGIS_APPROVAL_WEBHOOK_URL);
    if (!parsed || !["http:", "https:"].includes(parsed.protocol)) {
      issues.push("AEGIS_APPROVAL_WEBHOOK_URL must be an http(s) URL");
    } else if (
      parsed.protocol !== "https:" &&
      !truthy(env.AEGIS_APPROVAL_WEBHOOK_ALLOW_PRIVATE)
    ) {
      issues.push(
        "AEGIS_APPROVAL_WEBHOOK_URL uses plaintext HTTP without AEGIS_APPROVAL_WEBHOOK_ALLOW_PRIVATE",
      );
    }
  }

  if (env.AEGIS_HOST && !["127.0.0.1", "localhost", "::1"].includes(env.AEGIS_HOST) && !values.length) {
    issues.push("non-loopback bind requires scoped tokens");
  }

  const plan = {
    version: VERSION,
    master_key: masterLength === null ? "invalid" : `set(${masterLength} bytes)`,
    legacy_all_scopes_token: env.AEGIS_API_TOKEN ? "PRESENT" : "absent",
    tokens: Object.fromEntries(
      tokenNames.map((name) => [name, env[name] ? `set(${env[name].length} chars)` : "missing"]),
    ),
    companion_token: companionToken ? `set(${companionToken.length} chars)` : "absent",
    auth_mode: env.AEGIS_AUTH_MODE === "identity" ? "identity" : "dev",
    anchor: anchorPath
      ? { mode: "file", separate_key: anchorKeyLength !== null }
      : anchorUrl
        ? { mode: "http", separate_key: anchorKeyLength !== null }
        : { mode: "disabled" },
    approval_webhook: env.AEGIS_APPROVAL_WEBHOOK_URL ? "configured" : "absent",
    host: env.AEGIS_HOST || "127.0.0.1",
  };
  return { ok: issues.length === 0, issues, warnings, plan };
}

const PLACEHOLDER = /^(?:REPLACE_|REPLACEWITH|<|CHANGEME|TODO)/i;

function isUnset(value) {
  return typeof value !== "string" || value.trim().length === 0;
}

function isPlaceholder(value) {
  return isUnset(value) || PLACEHOLDER.test(value.trim()) || /example\.(?:com|org|net)/i.test(value);
}

/** Stricter validation for the single-VPS identity-mode production stack. */
export function deployProdCheck(env) {
  const base = deployCheck({ ...env, AEGIS_AUTH_MODE: "identity" });
  const issues = [...base.issues];
  const warnings = [...base.warnings];

  if (env.AEGIS_AUTH_MODE !== "identity") {
    issues.push("production requires AEGIS_AUTH_MODE=identity");
  }

  const required = [
    "DOMAIN_NAME",
    "NEXT_PUBLIC_APP_URL",
    "POSTGRES_PASSWORD",
    "BETTER_AUTH_SECRET",
    "CRON_SECRET",
    "AI_GATEWAY_API_KEY",
    "AEGIS_MASTER_KEY_HEX",
    "AEGIS_BRAIN_TOKEN",
    "AEGIS_APPROVER_TOKEN",
    "AEGIS_EXECUTOR_TOKEN",
    "AEGIS_COMPANION_TOKEN",
    "AEGIS_ANCHOR_KEY_HEX",
  ];
  const missing = required.filter((name) => isUnset(env[name]));
  if (missing.length) issues.push(`production requires: ${missing.join(", ")}`);

  const placeholders = required.filter((name) => !isUnset(env[name]) && isPlaceholder(env[name]));
  if (placeholders.length) {
    issues.push(`replace placeholder values for: ${placeholders.join(", ")}`);
  }

  const domain = String(env.DOMAIN_NAME ?? "").trim();
  const validDomain = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i;
  if (!isUnset(domain) && !validDomain.test(domain)) {
    issues.push("DOMAIN_NAME must be a bare public hostname with no scheme, path or wildcard");
  }

  if (!isUnset(env.NEXT_PUBLIC_APP_URL)) {
    const url = parseUrl(env.NEXT_PUBLIC_APP_URL);
    if (!url || url.protocol !== "https:") {
      issues.push("NEXT_PUBLIC_APP_URL must be an https URL");
    } else if (domain && url.hostname.toLowerCase() !== domain.toLowerCase()) {
      issues.push("NEXT_PUBLIC_APP_URL host must equal DOMAIN_NAME");
    }
  }

  for (const name of ["BETTER_AUTH_SECRET", "CRON_SECRET"]) {
    if (!isUnset(env[name]) && String(env[name]).length < 32) {
      issues.push(`${name} must be at least 32 characters`);
    }
  }

  const password = String(env.POSTGRES_PASSWORD ?? "");
  if (!isUnset(password)) {
    if (password.length < 16) issues.push("POSTGRES_PASSWORD must be at least 16 characters");
    if (/[\s@:/#?\[\]]/.test(password)) {
      issues.push("POSTGRES_PASSWORD must be URL-safe (no whitespace or @ : / # ? [ ])");
    }
  }

  const anchorKey = env.AEGIS_ANCHOR_KEY_HEX;
  if (!isUnset(anchorKey) && anchorKey === env.AEGIS_MASTER_KEY_HEX) {
    issues.push("AEGIS_ANCHOR_KEY_HEX must differ from AEGIS_MASTER_KEY_HEX");
  }
  if (isUnset(env.AEGIS_ANCHOR_PATH) && isUnset(env.AEGIS_ANCHOR_URL)) {
    warnings.push("no anchor in the env file; compose will default to a file anchor on the Guardian volume");
  }

  if (isUnset(env.AI_GATEWAY_API_KEY) && isUnset(env.VERCEL_OIDC_TOKEN)) {
    issues.push("AI_GATEWAY_API_KEY is required for chat and embeddings (or a VERCEL_OIDC_TOKEN)");
  }
  if (isUnset(env.AEGIS_COMPOSIO_API_KEY)) {
    warnings.push("AEGIS_COMPOSIO_API_KEY is unset; Composio-backed toolkits will be unavailable");
  }

  const plan = {
    ...base.plan,
    deployment: "single-vps-identity",
    domain: isPlaceholder(env.DOMAIN_NAME) ? "unset" : domain,
    app_url: isPlaceholder(env.NEXT_PUBLIC_APP_URL) ? "unset" : "https",
    auth_mode: "identity",
    anchoring: !isUnset(env.AEGIS_ANCHOR_URL)
      ? "external"
      : !isUnset(env.AEGIS_ANCHOR_PATH)
        ? "file"
        : "compose-default-file",
  };
  return { ok: issues.length === 0, issues, warnings, plan };
}

export function main(argv = [], env = {}) {
  const command = argv[0] ?? "help";
  if (command === "version") {
    return { code: 0, output: `${VERSION}\n` };
  }
  if (command === "init-env") {
    return { code: 0, output: envTemplate() };
  }
  if (command === "help") {
    return {
      code: 0,
      output:
        "aegis-deploy <command>\n" +
        "  init-env           print a redacted production environment template\n" +
        "  deploy-check       validate secrets, scopes and anchoring (--env-file PATH)\n" +
        "  deploy-prod-check  validate the single-VPS identity-mode stack (--env-file PATH)\n" +
        "  version            print the package version\n",
    };
  }
  if (command === "deploy-check") {
    let effective = { ...env };
    const flag = argv.indexOf("--env-file");
    if (flag >= 0) {
      const path = argv[flag + 1];
      if (!path) return { code: 1, output: "deploy-check: --env-file requires a path\n" };
      try {
        effective = { ...effective, ...parseEnvFile(readFileSync(path, "utf8")) };
      } catch (error) {
        return { code: 1, output: `deploy-check: cannot read env file: ${error.message}\n` };
      }
    }
    const result = deployCheck(effective);
    const lines = [result.ok ? "deploy-check: PASS" : "deploy-check: FAIL"];
    result.issues.forEach((issue) => lines.push(`  ERROR: ${issue}`));
    result.warnings.forEach((warning) => lines.push(`  WARN:  ${warning}`));
    lines.push(JSON.stringify(result.plan, null, 2));
    return { code: result.ok ? 0 : 1, output: `${lines.join("\n")}\n` };
  }
  if (command === "deploy-prod-check") {
    let effective = { ...env };
    const flag = argv.indexOf("--env-file");
    if (flag >= 0) {
      const path = argv[flag + 1];
      if (!path) return { code: 1, output: "deploy-prod-check: --env-file requires a path\n" };
      try {
        effective = { ...effective, ...parseEnvFile(readFileSync(path, "utf8")) };
      } catch (error) {
        return { code: 1, output: `deploy-prod-check: cannot read env file: ${error.message}\n` };
      }
    }
    const result = deployProdCheck(effective);
    const lines = [result.ok ? "deploy-prod-check: PASS" : "deploy-prod-check: FAIL"];
    result.issues.forEach((issue) => lines.push(`  ERROR: ${issue}`));
    result.warnings.forEach((warning) => lines.push(`  WARN:  ${warning}`));
    lines.push(JSON.stringify(result.plan, null, 2));
    return { code: result.ok ? 0 : 1, output: `${lines.join("\n")}\n` };
  }
  return { code: 1, output: `unknown command: ${command}\n` };
}
