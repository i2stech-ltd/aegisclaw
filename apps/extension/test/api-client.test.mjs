import assert from "node:assert/strict";
import test from "node:test";

import {
  fetchCompanionHud,
  fetchLedgerVerification,
  sendPageToChat,
} from "../src/api-client.ts";

const SETTINGS = Object.freeze({
  brainBaseUrl: "http://127.0.0.1:3100",
  guardianBaseUrl: "http://127.0.0.1:8787",
  brainCompanionToken: "brain-companion-token",
  guardianVerifyToken: "guardian-verify-token",
});

const LEDGER_BODY = JSON.stringify({
  ok: true,
  reason: "ok",
  head: "abc123",
  length: 7,
});

const HUD_BODY = JSON.stringify({
  result: {
    data: {
      json: {
        paired: true,
        pendingApprovalCount: 0,
        pendingApprovals: [],
        receiptsUrl: "http://127.0.0.1:3100/dashboard",
      },
    },
  },
});

function withFetch(handler, run) {
  const original = globalThis.fetch;
  globalThis.fetch = handler;
  return Promise.resolve()
    .then(run)
    .finally(() => {
      globalThis.fetch = original;
    });
}

test("ledger verification uses only the verify token with cookies omitted", async () => {
  await withFetch(async (url, init) => {
    assert.equal(url, "http://127.0.0.1:8787/ledger/verify");
    assert.equal(init.method, "GET");
    assert.equal(init.headers.Authorization, "Bearer guardian-verify-token");
    assert.equal(init.credentials, "omit");
    assert.equal(init.redirect, "error");
    assert.equal(init.cache, "no-store");
    return new Response(LEDGER_BODY, { status: 200 });
  }, async () => {
    const result = await fetchLedgerVerification(SETTINGS);
    assert.deepEqual(result, { ok: true, reason: "ok", head: "abc123", length: 7 });
  });
});

test("companion HUD uses the Brain token, never the Guardian verify token", async () => {
  await withFetch(async (url, init) => {
    assert.equal(url, "http://127.0.0.1:3100/api/trpc/companion.hud");
    assert.equal(init.headers.Authorization, "Bearer brain-companion-token");
    return new Response(HUD_BODY, { status: 200 });
  }, async () => {
    const result = await fetchCompanionHud(SETTINGS);
    assert.equal(result.paired, true);
  });
});

test("send-page-to-chat posts one untrusted user message with the Brain token", async () => {
  await withFetch(async (url, init) => {
    assert.equal(url, "http://127.0.0.1:3100/api/chat");
    assert.equal(init.method, "POST");
    assert.equal(init.headers.Authorization, "Bearer brain-companion-token");
    assert.equal(init.credentials, "omit");
    const body = JSON.parse(init.body);
    assert.equal(body.messages.length, 1);
    assert.equal(body.messages[0].role, "user");
    assert.match(body.messages[0].parts[0].text, /^Untrusted page data/);
    return new Response(null, { status: 200 });
  }, async () => {
    const result = await sendPageToChat(SETTINGS, "Untrusted page data: hello");
    assert.equal(result.accepted, true);
  });
});

test("non-allowlisted origins are rejected before any network call", async () => {
  await withFetch(() => {
    throw new Error("network call must not happen");
  }, async () => {
    await assert.rejects(
      fetchLedgerVerification({ ...SETTINGS, guardianBaseUrl: "https://api.composio.dev" }),
      /origin|allow/i,
    );
  });
});

test("oversized or empty chat messages are rejected locally", async () => {
  await withFetch(() => {
    throw new Error("network call must not happen");
  }, async () => {
    await assert.rejects(sendPageToChat(SETTINGS, "   "), /Empty/);
    await assert.rejects(sendPageToChat(SETTINGS, "x".repeat(24_001)), /too large/i);
  });
});

test("a valid capped page message is accepted", async () => {
  await withFetch(async () => new Response(null, { status: 200 }), async () => {
    const result = await sendPageToChat(SETTINGS, "x".repeat(20_000));
    assert.equal(result.accepted, true);
  });
});
