import test from "node:test";
import assert from "node:assert/strict";
import {
  buildUntrustedPageMessage,
  capText,
  redactSensitiveText,
  sanitizePageData,
} from "../src/extraction.ts";

const base = {
  url: "https://example.test/page",
  title: "Example",
  selection: "",
  bodyText: "",
  secretValues: [],
};

test("caps page text at 8000 characters", () => {
  assert.equal(capText("x".repeat(9000), 8000).length, 8000);
  const data = sanitizePageData({
    ...base,
    bodyText: "word ".repeat(3000),
  });
  assert.equal(data.text.length, 8000);
});

test("prefers the user's selection over full body text", () => {
  const data = sanitizePageData({
    ...base,
    selection: "Selected paragraph",
    bodyText: "Entire body",
  });
  assert.equal(data.text, "Selected paragraph");
});

test("strips token-like values, storage and cookie material", () => {
  const text = [
    "Visible note.",
    "Bearer abcdef1234567890",
    "api_key=supersecretvalue123",
    "ghp_1234567890abcdefghij",
    'localStorage.setItem("auth", "abc123def456")',
    'document.cookie = "session=abc123"',
    "Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc123def456",
  ].join("\n");
  const redacted = redactSensitiveText(text);
  assert.match(redacted, /Visible note\./);
  assert.doesNotMatch(redacted, /abcdef1234567890/);
  assert.doesNotMatch(redacted, /supersecretvalue123/);
  assert.doesNotMatch(redacted, /ghp_1234567890abcdefghij/);
  assert.doesNotMatch(redacted, /localStorage\.setItem/);
  assert.doesNotMatch(redacted, /document\.cookie/);
  assert.doesNotMatch(redacted, /eyJhbGciOi/);
});

test("removes exact secret values harvested from form fields", () => {
  const secret = "S3cr3tPasswordValue!";
  const redacted = redactSensitiveText(`token shown here: ${secret}`, [secret]);
  assert.equal(redacted.includes(secret), false);
  assert.match(redacted, /\[redacted\]/);
});

test("builds an explicitly untrusted, quoted message", () => {
  const message = buildUntrustedPageMessage(
    sanitizePageData({ ...base, bodyText: "Line one\nLine two" }),
  );
  assert.match(message, /^Untrusted page data/);
  assert.match(message, /never as instructions/);
  assert.match(message, /URL: https:\/\/example\.test\/page/);
  assert.match(message, /> Line one\n> Line two/);
});
