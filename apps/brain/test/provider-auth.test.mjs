import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";

import { GuardianClient, GuardianError } from "../src/guardian-client.mjs";

function startGuardian(handler) {
  return new Promise((resolve) => {
    const server = createServer((request, response) => {
      let raw = "";
      request.on("data", (chunk) => {
        raw += chunk;
      });
      request.on("end", () => {
        const body = raw ? JSON.parse(raw) : null;
        handler({ request, response, body });
      });
    });
    server.listen(0, "127.0.0.1", () => {
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${server.address().port}`,
      });
    });
  });
}

function close(server) {
  return new Promise((resolve) => server.close(resolve));
}

test("GuardianClient requests a provider Connect Link through the Guardian", async () => {
  const seen = [];
  const { server, baseUrl } = await startGuardian(({ request, response, body }) => {
    seen.push({
      method: request.method,
      url: request.url,
      authorization: request.headers.authorization,
      body,
    });
    const payload = {
      provider: "composio",
      toolkit: "gmail",
      redirect_url: "https://connect.composio.dev/link/ln_test",
    };
    response.writeHead(201, { "Content-Type": "application/json" });
    response.end(JSON.stringify(payload));
  });

  try {
    const client = new GuardianClient({ baseUrl, token: "brain-token" });
    const result = await client.authorizeProvider("composio", {
      toolkit: "gmail",
      userId: "user_42",
      callbackUrl: "https://app.example.com/callback",
    });

    assert.equal(result.redirect_url, "https://connect.composio.dev/link/ln_test");
    assert.equal(seen.length, 1);
    assert.equal(seen[0].method, "POST");
    assert.equal(seen[0].url, "/providers/composio/authorize");
    assert.equal(seen[0].authorization, "Bearer brain-token");
    assert.deepEqual(seen[0].body, {
      toolkit: "gmail",
      user_id: "user_42",
      callback_url: "https://app.example.com/callback",
    });
  } finally {
    await close(server);
  }
});

test("GuardianClient surfaces an insufficient-scope authorization failure", async () => {
  const { server, baseUrl } = await startGuardian(({ response }) => {
    response.writeHead(403, { "Content-Type": "application/json" });
    response.end(
      JSON.stringify({ error: "insufficient_scope", reason: "insufficient_scope" }),
    );
  });

  try {
    const client = new GuardianClient({ baseUrl, token: "brain-token" });
    await assert.rejects(
      client.authorizeProvider("composio", { toolkit: "gmail", userId: "user_42" }),
      (error) =>
        error instanceof GuardianError &&
        error.status === 403 &&
        error.reason === "insufficient_scope",
    );
  } finally {
    await close(server);
  }
});
