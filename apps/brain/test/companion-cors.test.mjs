import assert from "node:assert/strict";
import { test } from "node:test";

import {
  companionCorsHeaders,
  companionPreflight,
  parseCompanionOrigins,
  withCompanionCors,
} from "../src/companion-cors.mjs";

const ORIGINS =
  "chrome-extension://abcdefghijklmnopabcdefghijklmnop,moz-extension://12345678-1234-1234-1234-1234567890ab";
const CHROME = "chrome-extension://abcdefghijklmnopabcdefghijklmnop";

test("only exact extension origins are parsed", () => {
  assert.deepEqual(parseCompanionOrigins(ORIGINS), [
    CHROME,
    "moz-extension://12345678-1234-1234-1234-1234567890ab",
  ]);
  assert.deepEqual(
    parseCompanionOrigins("* , https://evil.example,http://localhost:3000"),
    [],
  );
});

test("unknown origins get no CORS grant and always vary by origin", () => {
  const headers = companionCorsHeaders(ORIGINS, "https://evil.example");
  assert.deepEqual(headers, { Vary: "Origin" });
  assert.equal(headers["Access-Control-Allow-Origin"], undefined);
  assert.equal(headers["Access-Control-Allow-Credentials"], undefined);
});

test("allowlisted origins get a narrow no-credentials grant", () => {
  const headers = companionCorsHeaders(ORIGINS, CHROME);
  assert.equal(headers["Access-Control-Allow-Origin"], CHROME);
  assert.equal(headers["Access-Control-Allow-Methods"], "GET, POST");
  assert.match(headers["Access-Control-Allow-Headers"], /Authorization/);
  assert.equal(headers["Access-Control-Allow-Credentials"], undefined);
});

test("preflight rejects unsafe methods and header names", () => {
  const request = new Request("http://127.0.0.1:3100/api/chat", {
    method: "OPTIONS",
    headers: {
      Origin: CHROME,
      "Access-Control-Request-Method": "DELETE",
      "Access-Control-Request-Headers": "authorization",
    },
  });
  assert.equal(
    companionPreflight(ORIGINS, request).headers.get(
      "Access-Control-Allow-Origin",
    ),
    null,
  );

  const badHeader = new Request("http://127.0.0.1:3100/api/chat", {
    method: "OPTIONS",
    headers: {
      Origin: CHROME,
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "cookie",
    },
  });
  assert.equal(
    companionPreflight(ORIGINS, badHeader).headers.get(
      "Access-Control-Allow-Origin",
    ),
    null,
  );
});

test("preflight allows the narrow companion headers and private network", () => {
  const request = new Request("http://127.0.0.1:3100/api/chat", {
    method: "OPTIONS",
    headers: {
      Origin: CHROME,
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "authorization, content-type",
      "Access-Control-Request-Private-Network": "true",
    },
  });
  const response = companionPreflight(ORIGINS, request);
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), CHROME);
  assert.equal(
    response.headers.get("Access-Control-Allow-Private-Network"),
    "true",
  );
});

test("response wrapper preserves status and adds CORS only for known origins", async () => {
  const request = new Request("http://127.0.0.1:3100/api/chat", {
    headers: { Origin: CHROME },
  });
  const original = new Response("ok", { status: 202 });
  const wrapped = withCompanionCors(ORIGINS, request, original);
  assert.equal(wrapped.status, 202);
  assert.equal(await wrapped.text(), "ok");
  assert.equal(wrapped.headers.get("Access-Control-Allow-Origin"), CHROME);
});
