import assert from "node:assert/strict";
import { test } from "node:test";

import {
  canUseProtectedProcedure,
  hasCompanionAuthorization,
  hasCompanionScope,
  newCompanionRecord,
  newCompanionToken,
  resolveChatPrincipal,
  resolveCompanionToken,
} from "../src/companion-token.mjs";

const companion = {
  userId: "companion_user",
  scopes: ["trust:read", "chat:write"],
};

test("a companion token never authenticates into protectedProcedure", () => {
  assert.equal(canUseProtectedProcedure({ session: null }), false);
  assert.equal(canUseProtectedProcedure({ session: undefined, companion }), false);
  assert.equal(
    canUseProtectedProcedure({ session: { user: { id: "session_user" } }, companion }),
    true,
  );
});

test("chat accepts a session or a chat:write companion token for the same user id", () => {
  assert.deepEqual(resolveChatPrincipal({ session: null, companion }), {
    userId: "companion_user",
    via: "companion",
  });
  assert.deepEqual(
    resolveChatPrincipal({
      session: { user: { id: "session_user" } },
      companion,
    }),
    { userId: "session_user", via: "session" },
  );
  assert.equal(resolveChatPrincipal({ session: null, companion: null }), null);
});

test("trust:read alone cannot write chat and cannot escalate scopes", () => {
  const readOnly = { userId: "companion_user", scopes: ["trust:read"] };
  assert.equal(hasCompanionScope(readOnly, "trust:read"), true);
  assert.equal(hasCompanionScope(readOnly, "chat:write"), false);
  assert.equal(hasCompanionScope(companion, "approve:write"), false);
  assert.equal(resolveChatPrincipal({ session: null, companion: readOnly }), null);
  assert.equal(
    resolveChatPrincipal({ session: null, companion: { userId: "u", scopes: [] } }),
    null,
  );
});

test("mutation guard only matches companion-shaped bearer headers", () => {
  assert.equal(
    hasCompanionAuthorization({ authorization: `Bearer ${newCompanionToken()}` }),
    true,
  );
  assert.equal(
    hasCompanionAuthorization({ authorization: "Bearer session-token" }),
    false,
  );
  assert.equal(hasCompanionAuthorization({ authorization: "Basic abc" }), false);
});

test("revocation removes the stored hash so the token stops resolving", async () => {
  const token = newCompanionToken();
  const record = newCompanionRecord("user_1", token);
  const store = new Map([[record.identifier, record]]);
  const lookup = async (identifier) => store.get(identifier) ?? null;
  const now = Date.now();

  assert.ok(await resolveCompanionToken(token, lookup, now));
  store.delete(record.identifier);
  assert.equal(await resolveCompanionToken(token, lookup, now), null);
});
