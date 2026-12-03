import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";

import {
  COMPANION_PREFIX,
  COMPANION_TTL_MS,
  bearerTokenFromHeaders,
  companionIdentifier,
  hashToken,
  hintFromIdentifier,
  isCompanionTokenShape,
  newCompanionRecord,
  newCompanionToken,
  parseCompanionRecord,
  parseCompanionValue,
  resolveCompanionToken,
} from "../src/companion-token.mjs";

const token = `acp_${"a".repeat(43)}`;

test("tokens are stored by sha256 identifier, never by raw material", () => {
  const digest = createHash("sha256").update(token, "utf8").digest("hex");
  assert.equal(hashToken(token), digest);
  assert.equal(companionIdentifier(token), `${COMPANION_PREFIX}${digest}`);
  assert.equal(hintFromIdentifier(companionIdentifier(token)), digest.slice(0, 4));
  assert.equal(isCompanionTokenShape(newCompanionToken()), true);
  assert.equal(isCompanionTokenShape("session-token"), false);
});

test("authorization header parsing is strict Bearer syntax", () => {
  assert.equal(bearerTokenFromHeaders({ authorization: `Bearer ${token}` }), token);
  assert.equal(
    bearerTokenFromHeaders(new Headers({ Authorization: `Bearer ${token}` })),
    token,
  );

  for (const header of [
    `bearer ${token}`,
    `Bearer  ${token}`,
    `Basic ${token}`,
    `Bearer ${token} extra`,
    `Bearer ${token},Bearer other`,
    "Bearer",
    "",
  ]) {
    assert.equal(bearerTokenFromHeaders({ authorization: header }), null, header);
  }
  assert.equal(bearerTokenFromHeaders({}), null);
});

test("minted records grant both scopes only and expire in seven days", () => {
  const now = Date.now();
  const record = newCompanionRecord("user_1", token, now);

  assert.equal(record.identifier, companionIdentifier(token));
  assert.deepEqual(JSON.parse(record.value), {
    userId: "user_1",
    scopes: ["trust:read", "chat:write"],
  });
  assert.equal(new Date(record.expiresAt).getTime() - now, COMPANION_TTL_MS);
  assert.equal(record.value.includes(token), false);
  assert.equal(record.identifier.includes(token), false);
});

test("stored value JSON is Zod-parsed and rejects unknown scopes or fields", () => {
  assert.deepEqual(parseCompanionValue(newCompanionRecord("u", token).value), {
    userId: "u",
    scopes: ["trust:read", "chat:write"],
  });
  assert.equal(
    parseCompanionValue('{"userId":"u","scopes":["trust:read","approve:write"]}'),
    null,
  );
  assert.equal(
    parseCompanionValue('{"userId":"u","scopes":["trust:read"],"extra":1}'),
    null,
  );
  assert.equal(parseCompanionValue('{"userId":"u"}'), null);
  assert.equal(parseCompanionValue("not json"), null);
});

test("expiry is checked strictly and malformed dates are rejected", () => {
  const now = Date.now();
  const record = {
    identifier: companionIdentifier(token),
    value: JSON.stringify({ userId: "u", scopes: ["trust:read"] }),
    expiresAt: new Date(now + 1000),
  };

  assert.ok(parseCompanionRecord(record, now));
  assert.equal(parseCompanionRecord(record, now + 1000), null);
  assert.equal(
    parseCompanionRecord({ ...record, expiresAt: "invalid" }, now),
    null,
  );
  assert.equal(
    parseCompanionRecord({ ...record, value: "not json" }, now),
    null,
  );
});

test("resolution looks up the hash only and returns a narrow principal", async () => {
  const now = Date.now();
  const record = newCompanionRecord("user_1", token, now);
  const seen = [];

  const lookup = async (identifier) => {
    seen.push(identifier);
    return identifier === record.identifier ? record : null;
  };

  assert.deepEqual(await resolveCompanionToken(token, lookup, now), {
    userId: "user_1",
    scopes: ["trust:read", "chat:write"],
  });
  assert.deepEqual(seen, [companionIdentifier(token)]);
  assert.equal(seen[0].includes(token), false);

  assert.equal(await resolveCompanionToken("acp_other", lookup, now), null);
  assert.equal(await resolveCompanionToken(null, lookup, now), null);

  const mismatched = { ...record, identifier: `${COMPANION_PREFIX}other` };
  assert.equal(
    await resolveCompanionToken(token, async () => mismatched, now),
    null,
  );
  assert.equal(await resolveCompanionToken(token, lookup, now + COMPANION_TTL_MS), null);
});
