/** Launch a real Guardian subprocess for TrustBench model-level cases. */

import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

function freePort() {
  return new Promise((done, fail) => {
    const probe = createServer();
    probe.once("error", fail);
    probe.listen(0, "127.0.0.1", () => {
      const port = probe.address().port;
      probe.close(() => done(port));
    });
  });
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

export async function startGuardian(root, { timeoutMs = 10000 } = {}) {
  const port = await freePort();
  const dir = mkdtempSync(join(tmpdir(), "aegis-bench-"));
  const tokens = {
    brain: "bench-brain-token",
    approver: "bench-approver-token",
    executor: "bench-executor-token",
  };
  const logs = [];
  const child = spawn("python", [join(root, "apps", "guardian", "server.py")], {
    cwd: root,
    env: {
      ...process.env,
      AEGIS_HOST: "127.0.0.1",
      AEGIS_PORT: String(port),
      AEGIS_API_TOKEN: "",
      AEGIS_MASTER_KEY_HEX: "61".repeat(32),
      AEGIS_DB_PATH: join(dir, "guardian.db"),
      AEGIS_BRAIN_TOKEN: tokens.brain,
      AEGIS_APPROVER_TOKEN: tokens.approver,
      AEGIS_EXECUTOR_TOKEN: tokens.executor,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (chunk) => logs.push(chunk.toString()));
  child.stderr.on("data", (chunk) => logs.push(chunk.toString()));

  const baseUrl = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${baseUrl}/healthz`, {
        headers: { Authorization: `Bearer ${tokens.brain}` },
      });
      if (response.ok) {
        return {
          baseUrl,
          tokens,
          logs,
          stop() {
            child.kill();
            rmSync(dir, { recursive: true, force: true });
          },
        };
      }
    } catch {
      if (child.exitCode !== null) break;
    }
    await sleep(100);
  }
  child.kill();
  rmSync(dir, { recursive: true, force: true });
  throw new Error(`guardian did not start:\n${logs.join("")}`);
}
