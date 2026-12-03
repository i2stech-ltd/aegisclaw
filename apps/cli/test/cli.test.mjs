import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import {
  deployCheck,
  deployProdCheck,
  envTemplate,
  main,
  parseEnvFile,
  VERSION,
} from "../src/cli.mjs";

function goodEnv(overrides = {}) {
  return {
    AEGIS_MASTER_KEY_HEX: "61".repeat(32),
    AEGIS_BRAIN_TOKEN: "brain-secret",
    AEGIS_APPROVER_TOKEN: "approver-secret",
    AEGIS_EXECUTOR_TOKEN: "executor-secret",
    AEGIS_ANCHOR_KEY_HEX: "bb".repeat(32),
    AEGIS_ANCHOR_URL: "https://transparency.example.com/aegis",
    ...overrides,
  };
}

test("init-env prints a template without secret values", () => {
  const result = main(["init-env"]);
  assert.equal(result.code, 0);
  assert.match(result.output, /AEGIS_BRAIN_TOKEN=REPLACE/);
  assert.match(result.output, /# AEGIS_API_TOKEN=/);
  assert.match(result.output, /# AEGIS_COMPANION_TOKEN=/);
  assert.match(result.output, /# AEGIS_AUTH_MODE=identity/);
  assert.doesNotMatch(result.output, /61{32}/);
  assert.match(envTemplate(), /AEGIS_ANCHOR_KEY_HEX/);
});

test("deploy-check passes a hardened configuration and redacts the plan", () => {
  const result = deployCheck(goodEnv());
  assert.equal(result.ok, true, JSON.stringify(result.issues));
  assert.deepEqual(result.issues, []);
  assert.equal(result.plan.master_key, "set(32 bytes)");
  assert.equal(result.plan.legacy_all_scopes_token, "absent");
  assert.equal(result.plan.anchor.mode, "http");
  assert.equal(result.plan.tokens.AEGIS_BRAIN_TOKEN, "set(12 chars)");

  const cli = main(["deploy-check"], goodEnv());
  assert.equal(cli.code, 0);
  assert.match(cli.output, /deploy-check: PASS/);
  assert.doesNotMatch(cli.output, /brain-secret/);
});

test("deploy-check rejects legacy tokens, duplicates and unsafe URLs", () => {
  const result = deployCheck(
    goodEnv({
      AEGIS_API_TOKEN: "all-scopes",
      AEGIS_EXECUTOR_TOKEN: "brain-secret",
      AEGIS_ANCHOR_URL: "http://transparency.example.com/aegis",
    }),
  );
  assert.equal(result.ok, false);
  assert.ok(result.issues.some((issue) => issue.includes("AEGIS_API_TOKEN")));
  assert.ok(result.issues.some((issue) => issue.includes("distinct")));
  assert.ok(result.issues.some((issue) => issue.includes("plaintext HTTP")));
});

test("deploy-check validates the fourth companion token and exact origins", () => {
  const origin = "chrome-extension://abcdefghijklmnopabcdefghijklmnop";
  const result = deployCheck(
    goodEnv({
      AEGIS_COMPANION_TOKEN: "companion-secret",
      AEGIS_COMPANION_ORIGINS: origin,
    }),
  );
  assert.equal(result.ok, true, JSON.stringify(result.issues));
  assert.equal(result.plan.companion_token, "set(16 chars)");
  assert.equal(result.plan.auth_mode, "dev");

  const missingOrigins = deployCheck(
    goodEnv({ AEGIS_COMPANION_TOKEN: "companion-secret" }),
  );
  assert.ok(
    missingOrigins.issues.some((issue) => issue.includes("AEGIS_COMPANION_ORIGINS")),
  );

  const wildcard = deployCheck(
    goodEnv({
      AEGIS_COMPANION_TOKEN: "companion-secret",
      AEGIS_COMPANION_ORIGINS: "*",
    }),
  );
  assert.ok(
    wildcard.issues.some((issue) => issue.includes("exact chrome-extension")),
  );

  const duplicate = deployCheck(
    goodEnv({
      AEGIS_COMPANION_TOKEN: "brain-secret",
      AEGIS_COMPANION_ORIGINS: origin,
    }),
  );
  assert.ok(duplicate.issues.some((issue) => issue.includes("AEGIS_COMPANION_TOKEN")));
});

test("deploy-check fails closed for incomplete identity mode", () => {
  const result = deployCheck(
    goodEnv({
      AEGIS_AUTH_MODE: "identity",
      AEGIS_COMPANION_TOKEN: "companion-secret",
      AEGIS_COMPANION_ORIGINS: "moz-extension://12345678-1234-1234-1234-1234567890ab",
    }),
  );
  assert.equal(result.ok, false);
  assert.ok(result.issues.some((issue) => issue.includes("AEGIS_IDENTITY_SOURCE")));
  assert.ok(result.issues.some((issue) => issue.includes("AEGIS_TLS_CERT")));
  assert.ok(result.issues.some((issue) => issue.includes("AEGIS_COMPANION_IDENTITY")));
});

test("deploy-check reads an env file and reports the package version", () => {
  const dir = mkdtempSync(join(tmpdir(), "aegis-cli-"));
  const path = join(dir, ".env");
  writeFileSync(
    path,
    Object.entries(goodEnv())
      .map(([key, value]) => `${key}="${value}"`)
      .join("\n") + "\n",
    "utf8",
  );
  const result = main(["deploy-check", "--env-file", path]);
  assert.equal(result.code, 0, result.output);
  assert.match(result.output, new RegExp(VERSION.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.deepEqual(parseEnvFile("A=1\n# comment\nB='two'\n"), { A: "1", B: "two" });
});

function goodProdEnv(overrides = {}) {
  return {
    DOMAIN_NAME: "secure.aegisclaw.io",
    NEXT_PUBLIC_APP_URL: "https://secure.aegisclaw.io",
    POSTGRES_PASSWORD: "url-safe-password-1234567890",
    BETTER_AUTH_SECRET: "a".repeat(48),
    CRON_SECRET: "b".repeat(48),
    AI_GATEWAY_API_KEY: "gateway-secret",
    AEGIS_COMPOSIO_API_KEY: "composio-secret",
    AEGIS_MASTER_KEY_HEX: "61".repeat(32),
    AEGIS_BRAIN_TOKEN: "brain-secret",
    AEGIS_APPROVER_TOKEN: "approver-secret",
    AEGIS_EXECUTOR_TOKEN: "executor-secret",
    AEGIS_COMPANION_TOKEN: "companion-secret",
    AEGIS_COMPANION_ORIGINS: "chrome-extension://abcdefghijklmnopabcdefghijklmnop",
    AEGIS_AUTH_MODE: "identity",
    AEGIS_IDENTITY_SOURCE: "mtls",
    AEGIS_TLS_CERT: "infra/certs/server.pem",
    AEGIS_TLS_KEY: "infra/certs/server.key",
    AEGIS_TLS_CA: "infra/certs/ca.pem",
    AEGIS_BRAIN_IDENTITY: "spiffe://aegisclaw/brain",
    AEGIS_APPROVER_IDENTITY: "spiffe://aegisclaw/approver",
    AEGIS_EXECUTOR_IDENTITY: "spiffe://aegisclaw/executor",
    AEGIS_COMPANION_IDENTITY: "spiffe://aegisclaw/companion-gateway",
    AEGIS_ANCHOR_PATH: "/data/anchors.jsonl",
    AEGIS_ANCHOR_KEY_HEX: "bb".repeat(32),
    ...overrides,
  };
}

test("deploy-prod-check passes a complete identity-mode env and redacts the plan", () => {
  const result = deployProdCheck(goodProdEnv());
  assert.equal(result.ok, true, JSON.stringify(result.issues));
  assert.deepEqual(result.issues, []);
  assert.equal(result.plan.deployment, "single-vps-identity");
  assert.equal(result.plan.auth_mode, "identity");
  assert.equal(result.plan.anchoring, "file");

  const cli = main(["deploy-prod-check"], goodProdEnv());
  assert.equal(cli.code, 0, cli.output);
  assert.match(cli.output, /deploy-prod-check: PASS/);
  assert.doesNotMatch(cli.output, /brain-secret|gateway-secret|composio-secret/);
});

test("deploy-prod-check rejects placeholders, dev mode and weak secrets", () => {
  const placeholders = deployProdCheck(
    goodProdEnv({
      DOMAIN_NAME: "app.example.com",
      BETTER_AUTH_SECRET: "REPLACE_WITH_AT_LEAST_32_CHARS",
    }),
  );
  assert.ok(placeholders.issues.some((issue) => issue.includes("placeholder")));

  const dev = deployProdCheck(goodProdEnv({ AEGIS_AUTH_MODE: "dev" }));
  assert.ok(dev.issues.some((issue) => issue.includes("AEGIS_AUTH_MODE=identity")));

  const weak = deployProdCheck(
    goodProdEnv({ BETTER_AUTH_SECRET: "short", POSTGRES_PASSWORD: "p@ss/word" }),
  );
  assert.ok(weak.issues.some((issue) => issue.includes("at least 32 characters")));
  assert.ok(weak.issues.some((issue) => issue.includes("URL-safe")));
});

test("deploy-prod-check requires an https URL on the configured domain", () => {
  const plain = deployProdCheck(
    goodProdEnv({ NEXT_PUBLIC_APP_URL: "http://secure.aegisclaw.io" }),
  );
  assert.ok(plain.issues.some((issue) => issue.includes("https URL")));

  const mismatch = deployProdCheck(
    goodProdEnv({ NEXT_PUBLIC_APP_URL: "https://other.example.org" }),
  );
  assert.ok(mismatch.issues.some((issue) => issue.includes("host must equal")));
});

test("deploy-prod-check requires a distinct anchor key and an AI gateway credential", () => {
  const sameKey = deployProdCheck(
    goodProdEnv({ AEGIS_ANCHOR_KEY_HEX: "61".repeat(32) }),
  );
  assert.ok(sameKey.issues.some((issue) => issue.includes("differ from AEGIS_MASTER_KEY_HEX")));

  const noGateway = deployProdCheck(
    goodProdEnv({ AI_GATEWAY_API_KEY: "" }),
  );
  assert.ok(noGateway.issues.some((issue) => issue.includes("AI_GATEWAY_API_KEY")));
});

test("deploy-prod-check reads an env file end to end", () => {
  const dir = mkdtempSync(join(tmpdir(), "aegis-prod-cli-"));
  const path = join(dir, ".env.production");
  writeFileSync(
    path,
    Object.entries(goodProdEnv())
      .map(([key, value]) => `${key}="${value}"`)
      .join("\n") + "\n",
    "utf8",
  );
  const result = main(["deploy-prod-check", "--env-file", path]);
  assert.equal(result.code, 0, result.output);
  assert.match(result.output, new RegExp(VERSION.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
});
