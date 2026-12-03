/**
 * Static boundary invariant for the shipped Brain runtime.
 *
 * Behavioral tests prove the Guardian gate works. This check proves the
 * Brain cannot quietly grow a direct provider path: no Composio SDK, no
 * provider host, no provider credential env var, and no approver/executor
 * token in the Next.js source. Violations fail CI even if every runtime
 * test remains green.
 *
 * Run: node scripts/check-brain-boundary.mjs
 */

import { readdirSync, readFileSync } from "node:fs";
import { dirname, extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const srcRoot = join(root, "apps", "brain", "src");
const SOURCE_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"]);

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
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
    name: "composio-sdk-import",
    reason: "the Brain must call providers only through Guardian",
    pattern: /(?:from\s+|import\s*\(\s*|require\s*\(\s*)["'](?:@?composio(?:\/[^"']*)?|composio-toolset)["']/i,
  },
  {
    name: "composio-provider-host",
    reason: "the Brain must not address the provider API directly",
    pattern: /backend\.composio\.dev/i,
  },
  {
    name: "provider-credential-env",
    reason: "provider credentials belong only in Guardian",
    pattern: /\b(?:AEGIS_)?COMPOSIO_API_KEY\b/,
  },
  {
    name: "approver-token-env",
    reason: "the Brain must never hold approval authority",
    pattern: /\bAEGIS_APPROVER_TOKEN\b/,
  },
  {
    name: "executor-token-env",
    reason: "the Brain must never hold a separate executor identity",
    pattern: /\bAEGIS_EXECUTOR_TOKEN\b/,
  },
  {
    name: "legacy-all-scope-token-env",
    reason: "the Brain must never hold the legacy all-scope token",
    pattern: /\bAEGIS_API_TOKEN\b/,
  },
  {
    name: "approver-identity-env",
    reason: "the Brain must never hold approver identity material",
    pattern: /\bAEGIS_APPROVER_IDENTITY\b/,
  },
  {
    name: "executor-identity-env",
    reason: "the Brain must never hold executor identity material",
    pattern: /\bAEGIS_EXECUTOR_IDENTITY\b/,
  },
];

const files = walk(srcRoot);
const violations = [];

for (const file of files) {
  const code = stripComments(readFileSync(file, "utf8"));
  const lines = code.split("\n");
  for (const rule of FORBIDDEN) {
    lines.forEach((line, index) => {
      if (rule.pattern.test(line)) {
        violations.push({
          file: relative(root, file),
          line: index + 1,
          rule: rule.name,
          reason: rule.reason,
        });
      }
    });
  }
}

// Positive invariants: the gate must be wired, not merely unreferenced.
const catalog = join(srcRoot, "provider-catalog.mjs");
const catalogCode = readFileSync(catalog, "utf8");
if (!/guardianGate\s*\(/.test(catalogCode)) {
  violations.push({
    file: relative(root, catalog),
    line: 0,
    rule: "gate-not-wired",
    reason: "discovered provider tools must be wrapped by guardianGate()",
  });
}

const client = join(srcRoot, "guardian-client.mjs");
const clientCode = readFileSync(client, "utf8");
if (!/execute\s*\(\s*capability\s*,\s*intent\s*\)/.test(clientCode)) {
  violations.push({
    file: relative(root, client),
    line: 0,
    rule: "guardian-execute-missing",
    reason: "the only execution path must be GuardianClient.execute()",
  });
}
if (!/\bfetch\s*\(/.test(clientCode) || !/httpsRequest\s*\(/.test(clientCode)) {
  violations.push({
    file: relative(root, client),
    line: 0,
    rule: "guardian-transport-incomplete",
    reason:
      "GuardianClient must support both fetch (dev) and https.request (identity) transports",
  });
}

if (violations.length > 0) {
  console.error("BRAIN BOUNDARY CHECK FAILED\n");
  for (const violation of violations) {
    const where = violation.line
      ? `${violation.file}:${violation.line}`
      : violation.file;
    console.error(`  [${violation.rule}] ${where}`);
    console.error(`    ${violation.reason}`);
  }
  process.exit(1);
}

console.log(`Brain boundary check passed (${files.length} source files scanned).`);
console.log("  no Composio SDK / provider host / provider credential in Brain src/");
console.log("  no approver/executor token, identity or legacy all-scope env in Brain src/");
console.log(
  "  guardianGate(), GuardianClient.execute() and both Guardian transports are present",
);
