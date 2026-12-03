/** Dependency-free release metadata gate for AEGISCLAW. Never prints secrets. */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const failures = [];
const read = (relative) => readFileSync(resolve(root, relative), "utf8");
const json = (relative) => JSON.parse(read(relative));

const expected = json("package.json").version;
const versioned = [
  "package-lock.json",
  "apps/cli/package.json",
  "apps/brain/package.json",
  "apps/extension/package.json",
  "apps/extension/manifest.chrome.json",
  "apps/extension/manifest.firefox.json",
];
for (const file of versioned) {
  const parsed = json(file);
  if (parsed.version !== expected) {
    failures.push(`${file}: version ${parsed.version} != ${expected}`);
  }
}
const lockRoot = json("package-lock.json");
if (lockRoot.packages?.[""]?.version !== expected) {
  failures.push(`package-lock.json: root package version is not ${expected}`);
}

const guardianConfig = read("apps/guardian/guardian/config.py");
if (!guardianConfig.includes(`SERVICE_VERSION = "${expected}"`)) {
  failures.push("guardian/config.py: SERVICE_VERSION is not aligned with the release version");
}
const guardianService = read("apps/guardian/guardian/service.py");
if (guardianService.includes("0.3.0-phases3-4")) {
  failures.push("guardian/service.py: stale version string");
}
const cliSource = read("apps/cli/src/cli.mjs");
if (!cliSource.includes('new URL("../package.json", import.meta.url)')) {
  failures.push("apps/cli/src/cli.mjs: CLI version is not read from package.json");
}

const guardianPyproject = read("apps/guardian/pyproject.toml");
if (!guardianPyproject.includes('"guardian.providers"')) {
  failures.push("apps/guardian/pyproject.toml: guardian.providers is not packaged");
}
if (!guardianPyproject.includes("cryptography")) {
  failures.push("apps/guardian/pyproject.toml: cryptography is not declared");
}

const corpus = json("packages/trustbench/corpus/injection-v1.json");
if (/phase\s*2/i.test(corpus.description)) {
  failures.push("TrustBench corpus description still refers to Phase 2");
}
const definitions = json("packages/trustbench/metrics.json").metrics.map((metric) => metric.id);
const runner = read("packages/trustbench/runner.mjs");
for (const id of definitions) {
  if (!runner.includes(id)) failures.push(`TrustBench runner does not report ${id}`);
}

if (failures.length) {
  console.error("Release metadata check failed:");
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log(`Release metadata check passed (${expected}, ${definitions.length} metrics).`);
