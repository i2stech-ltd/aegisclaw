/** Cross-platform test runner — no pnpm/install required for the contract. */

import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pythonPath = [
  resolve(root, "packages/intent-schema/python"),
  resolve(root, "packages/trust-protocol/python"),
  resolve(root, "apps/guardian"),
].join(process.platform === "win32" ? ";" : ":");

const steps = [
  ["python", ["-m", "unittest", "discover", "-s", "packages/intent-schema/python/tests", "-v"]],
  ["python", ["-m", "unittest", "discover", "-s", "packages/trust-protocol/python/tests", "-v"]],
  ["node", ["scripts/check-vectors.mjs"]],
  ["node", ["--test", "packages/intent-schema/typescript/test", "packages/trust-protocol/typescript/test"]],
  ["python", ["-m", "unittest", "discover", "-s", "apps/guardian/tests", "-v"]],
  ["node", ["scripts/check-brain-boundary.mjs"]],
  ["node", ["scripts/check-extension-boundary.mjs"]],
  ["node", ["scripts/check-release-metadata.mjs"]],
  ["node", ["apps/extension/scripts/check-manifest.mjs"]],
  ["node", ["--test", "apps/extension/test"]],
  ["node", ["--test", "apps/brain/test"]],
  ["node", ["--test", "apps/cli/test"]],
  ["node", ["scripts/e2e-phase1.mjs"]],
  ["node", ["packages/trustbench/runner.mjs"]],
];

for (const [command, args] of steps) {
  console.log(`\n$ ${command} ${args.join(" ")}`);
  const run = spawnSync(command, args, {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, PYTHONPATH: pythonPath },
  });
  if (run.status !== 0) {
    console.error(`FAILED: ${command} ${args.join(" ")}`);
    process.exit(run.status ?? 1);
  }
}
console.log("\nAll AEGIS contract checks passed.");
