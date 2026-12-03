/**
 * Static custody invariant for the browser companion extension.
 *
 * Behavioral tests prove the companion token is narrow. This check proves
 * the extension cannot quietly grow authority: no Guardian service token,
 * no provider credential, no approval authority, no wildcard host access,
 * and no cookie harvesting. Violations fail the contract suite even if the
 * extension's own runtime tests stay green.
 *
 * Run: node scripts/check-extension-boundary.mjs
 */

import { readdirSync, readFileSync } from "node:fs";
import { dirname, extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const extensionRoot = join(root, "apps", "extension");
const SOURCE_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".mjs", ".cjs", ".html", ".css", ".json"]);

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "dist" || entry.name === ".turbo") continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (SOURCE_EXTENSIONS.has(extname(entry.name))) out.push(full);
  }
  return out;
}

function stripComments(code) {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|[^:])\/\/[^\n]*/g, "$1 ");
}

const FORBIDDEN = [
  {
    name: "brain-service-token",
    reason: "the extension must never hold the Brain's Guardian credential",
    pattern: /AEGIS_BRAIN_TOKEN/,
  },
  {
    name: "approver-token",
    reason: "approval authority stays in Guardian Mission Control",
    pattern: /AEGIS_APPROVER_TOKEN/,
  },
  {
    name: "executor-token",
    reason: "execution authority never enters the browser",
    pattern: /AEGIS_EXECUTOR_TOKEN/,
  },
  {
    name: "legacy-all-scope-token",
    reason: "the legacy all-scope token must not appear in a browser artifact",
    pattern: /AEGIS_API_TOKEN/,
  },
  {
    name: "master-key",
    reason: "ledger signing keys stay in Guardian",
    pattern: /AEGIS_MASTER_KEY_HEX/,
  },
  {
    name: "provider-credential",
    reason: "provider credentials stay in Guardian",
    pattern: /(?:AEGIS_COMPOSIO_API_KEY|COMPOSIO_API_KEY|GITHUB_TOKEN|OPENAI_API_KEY)/,
  },
  {
    name: "approval-write-scope",
    reason: "the companion has no approval authority",
    pattern: /approval:write/,
  },
  {
    name: "revocation-write-scope",
    reason: "the companion has no revocation authority",
    pattern: /revocation:write/,
  },
  {
    name: "wildcard-host-permission",
    reason: "host permissions must be exact, not global",
    pattern: /<all_urls>/,
  },
  {
    name: "cookie-access",
    reason: "the companion authenticates with narrow bearer tokens, never session cookies",
    pattern: /chrome\.cookies|browser\.cookies/,
  },
  {
    name: "provider-domain-host",
    reason: "the companion must never talk to provider APIs",
    pattern: /\*:\/\/\*\.(?:composio\.dev|github\.com)\//i,
  },
];

const files = walk(extensionRoot);
if (files.length === 0) {
  console.error("FAIL: no extension source files found under apps/extension");
  process.exit(1);
}

const failures = [];
// Test and check scripts contain forbidden strings as fixtures. They are not
// shipped to browsers, so the custody scan covers the shipped source only.
const shipped = files.filter((file) => {
  const rel = relative(root, file).replaceAll("\\", "/");
  return !rel.includes("/test/") && !rel.includes("/scripts/") && !rel.endsWith(".test.mjs");
});
for (const file of shipped) {
  const rel = relative(root, file).replaceAll("\\", "/");
  const code = stripComments(readFileSync(file, "utf8"));
  for (const rule of FORBIDDEN) {
    if (rule.pattern.test(code)) {
      failures.push(`${rel}: ${rule.name} — ${rule.reason}`);
    }
  }
}

const sources = shipped.map((file) => ({ rel: relative(root, file).replaceAll("\\", "/"), code: readFileSync(file, "utf8") }));
const apiClient = sources.find((entry) => entry.rel.endsWith("/src/api-client.ts"));
if (!apiClient) {
  failures.push("apps/extension/src/api-client.ts: missing network client");
} else {
  // Constants alone are not enough: the actual client must use both paths.
  if (!/LEDGER_VERIFY_PATH/.test(apiClient.code)) {
    failures.push("apps/extension/src/api-client.ts: direct Guardian verification call missing");
  }
  if (!/CHAT_PATH/.test(apiClient.code)) {
    failures.push("apps/extension/src/api-client.ts: Brain chat call missing");
  }
  if (!/credentials:\s*"omit"/.test(apiClient.code)) {
    failures.push("apps/extension/src/api-client.ts: requests must not send cookies");
  }
  if (!/Authorization/.test(apiClient.code)) {
    failures.push("apps/extension/src/api-client.ts: narrow bearer auth missing");
  }
}
for (const name of ["manifest.chrome.json", "manifest.firefox.json"]) {
  const manifest = sources.find((entry) => entry.rel.endsWith(`/${name}`));
  if (!manifest) {
    failures.push(`apps/extension/${name}: missing MV3 manifest`);
    continue;
  }
  try {
    const parsed = JSON.parse(manifest.code);
    if (parsed.manifest_version !== 3) {
      failures.push(`apps/extension/${name}: manifest_version must be 3`);
    }
  } catch {
    failures.push(`apps/extension/${name}: invalid JSON`);
  }
}

if (failures.length > 0) {
  console.error(`FAIL: ${failures.length} extension boundary violation(s):`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}

console.log(`Extension boundary intact — ${files.length} source files scanned.`);
