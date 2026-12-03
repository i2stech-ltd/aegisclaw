import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

function source(relativePath) {
  return readFileSync(fileURLToPath(new URL(relativePath, import.meta.url)), "utf8");
}

function section(code, startMarker, endMarker) {
  const start = code.indexOf(startMarker);
  const end = code.indexOf(endMarker, start);
  assert.ok(start >= 0 && end > start, `${startMarker} section not found`);
  return code.slice(start, end);
}

test("companionProcedure resolves headers itself and never creates a session", () => {
  const trpc = source("../src/server/api/trpc.ts");
  const companionMiddleware = section(
    trpc,
    "const companionAuthMiddleware",
    "const adminMiddleware",
  );
  const authMiddleware = section(trpc, "const authMiddleware", "const companionAuthMiddleware");
  const mutationGuard = section(trpc, "const companionMutationGuard", "const authMiddleware");

  assert.match(companionMiddleware, /resolveCompanionFromHeaders\(ctx\.headers\)/);
  assert.match(companionMiddleware, /companion,/);
  assert.match(companionMiddleware, /session:\s*undefined/);
  assert.doesNotMatch(companionMiddleware, /ctx\.session/);
  assert.match(authMiddleware, /ctx\.session/);
  assert.doesNotMatch(authMiddleware, /companion/);
  assert.match(mutationGuard, /type === "mutation"/);
  assert.match(mutationGuard, /FORBIDDEN/);
  assert.match(trpc, /companionProcedure = baseProcedure\.use\(companionAuthMiddleware\)/);
  assert.match(trpc, /protectedProcedure = baseProcedure\.use\(authMiddleware\)/);
});

test("companion router is registered and split by authority", () => {
  const root = source("../src/server/api/root.ts");
  assert.match(root, /companion: companionRouter/);

  for (const name of ["createToken", "listTokens", "revokeToken"]) {
    const code = source(`../src/server/api/routers/companion/${name}.ts`);
    assert.match(code, /protectedProcedure/, name);
    assert.doesNotMatch(code, /companionProcedure/, name);
  }

  const hud = source("../src/server/api/routers/companion/hud.ts");
  assert.match(hud, /companionProcedure/);
  assert.match(hud, /\.query\(/);
  assert.doesNotMatch(hud, /\.mutation\(/);
  assert.match(hud, /hasCompanionScope\(ctx\.companion, "trust:read"\)/);
});

test("HUD reuses read-only ownership filtering and redaction", () => {
  const hud = source("../src/server/api/routers/companion/hud.ts");
  const approvalData = source("../src/server/api/routers/trust/approval-data.ts");

  assert.match(hud, /listOwnApprovals\(ctx\.companion\.userId\)/);
  assert.match(hud, /redactTarget\(/);
  assert.match(hud, /buildCompanionHud\(/);
  assert.match(approvalData, /filterOwnApprovals\(response\.approvals, agentId\)/);
  assert.match(approvalData, /export \{ redactTarget \}/);
  assert.doesNotMatch(hud, /approval\.args/);
});

test("revocation is owner-scoped and list output carries only a hint", () => {
  const helper = source("../src/server/api/companion-token.ts");
  assert.match(helper, /principal\?\.userId !== userId/);
  assert.match(helper, /db\.verification\.delete\(/);
  assert.match(helper, /hintFromIdentifier\(record\.identifier\)/);
  assert.doesNotMatch(helper, /hint:\s*record\.identifier/);
  assert.doesNotMatch(helper, /hint:\s*record\.value/);
});

test("chat keeps its message schema and accepts either identity without leaking tokens", () => {
  const route = source("../src/app/api/chat/route.ts");
  assert.match(route, /getChatInstance\(request\)/);
  assert.match(route, /resolveChatPrincipal\(\{ session, companion \}\)/);
  assert.match(route, /resolveCompanionFromHeaders\(request\.headers\)/);
  assert.match(route, /source: "web"/);
  assert.match(route, /const chatRequestBody = z\.object\(/);

  const companionSources = [
    "../src/server/api/companion-token.ts",
    "../src/server/api/trpc.ts",
    "../src/server/api/routers/companion/hud.ts",
    "../src/app/api/chat/route.ts",
  ].map(source);
  for (const code of companionSources) {
    assert.doesNotMatch(code, /message:\s*[`"'][^`"']*\$\{token\}/);
  }
});
