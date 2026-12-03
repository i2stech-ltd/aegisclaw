import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const uiFiles = [
  "src/popup.html",
  "src/options.html",
  "src/styles.css",
  "src/popup.ts",
  "src/options.ts",
];

function read(relative) {
  return readFileSync(join(root, relative), "utf8");
}

const forbiddenDecisionWords = new RegExp(
  `${["app", "rove"].join("")}|${["de", "cline"].join("")}`,
  "i",
);

test("UI source contains no decision buttons", () => {
  for (const file of uiFiles) {
    assert.doesNotMatch(read(file), forbiddenDecisionWords, `${file} must not expose decision actions`);
  }
});

test("UI source contains no provider credential fields or unsafe DOM writes", () => {
  const providerNames = [
    ["compos", "io"],
    ["open", "ai"],
    ["anthro", "pic"],
    ["slack"],
    ["tele", "gram"],
  ].map((parts) => parts.join(""));
  for (const file of uiFiles) {
    const code = read(file);
    for (const name of providerNames) {
      assert.equal(code.toLowerCase().includes(name), false, `${name} found in ${file}`);
    }
    assert.equal(code.includes("innerHTML"), false, `innerHTML found in ${file}`);
    assert.equal(code.includes("chrome.cookies"), false, `cookie API found in ${file}`);
    assert.equal(code.includes("<all_urls>"), false, `wildcard host found in ${file}`);
  }
});

test("UI states the read-only notice and required controls", () => {
  const options = read("src/options.html");
  assert.match(options, /read-only/i);
  assert.match(options, /no approval authority/i);
  assert.match(options, /seven days/i);

  const popup = read("src/popup.html");
  assert.match(popup, /Send page to chat/);
  assert.match(popup, /Mission Control/);
  assert.match(popup, /No decision authority/);
});
