import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { allowlistedOrigins, requireAllowlistedBaseUrl } from "../src/lib/origin.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const srcRoot = join(root, "src");

function walk(dir) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walk(full));
    else if (entry.name.endsWith(".ts")) files.push(full);
  }
  return files;
}

const settings = {
  brainBaseUrl: "https://brain.example.test",
  guardianBaseUrl: "https://guardian.example.test",
  brainCompanionToken: "dummy-brain-token",
  guardianVerifyToken: "dummy-verify-token",
};

test("configured origins are accepted and every other origin is rejected", () => {
  const allowed = allowlistedOrigins(settings);
  assert.equal(requireAllowlistedBaseUrl(settings.brainBaseUrl, allowed), settings.brainBaseUrl);
  assert.equal(requireAllowlistedBaseUrl(settings.guardianBaseUrl, allowed), settings.guardianBaseUrl);

  const providerOrigins = [
    `https://api.${["open", "ai.com"].join("")}`,
    `https://api.${["anthro", "pic.com"].join("")}`,
    `https://${["compos", "io.dev"].join("")}`,
    `https://${["www", "googleapis.com"].join("")}`,
    `https://api.${["git", "hub.com"].join("")}`,
    `https://${["slack", "com"].join("")}`,
    `https://api.${["tele", "gram.org"].join("")}`,
  ];
  for (const origin of providerOrigins) {
    assert.throws(() => requireAllowlistedBaseUrl(origin, allowed));
  }
});

test("the client omits cookies and refuses redirects", () => {
  const client = readFileSync(join(srcRoot, "api-client.ts"), "utf8");
  assert.match(client, /credentials:\s*"omit"/);
  assert.match(client, /redirect:\s*"error"/);
  assert.match(client, /requireAllowlistedBaseUrl\(/);
});

test("no privileged credential names or provider hosts appear in source", () => {
  const privilegedNames = [
    ["AEGIS", "BRAIN_TOKEN"],
    ["AEGIS", "APPROVER_TOKEN"],
    ["AEGIS", "EXECUTOR_TOKEN"],
    ["AEGIS", "API_TOKEN"],
    ["AEGIS", "MASTER_KEY_HEX"],
  ].map((parts) => parts.join("_"));
  const providerHosts = [
    ["compos", "io.dev"],
    ["open", "ai.com"],
    ["anthro", "pic.com"],
    ["google", "apis.com"],
    ["git", "hub.com"],
    ["slack", "com"],
  ].map((parts) => parts.join(""));

  for (const file of walk(srcRoot)) {
    const code = readFileSync(file, "utf8");
    for (const name of privilegedNames) {
      assert.equal(code.includes(name), false, `${name} found in ${file}`);
    }
    for (const host of providerHosts) {
      assert.equal(code.includes(host), false, `${host} found in ${file}`);
    }
    assert.equal(extname(file), ".ts");
  }
});
