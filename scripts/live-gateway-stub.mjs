/**
 * Test-only AI Gateway stand-in.
 *
 * Used only when the Vercel account cannot be billed for real AI Gateway
 * requests. It speaks the AI SDK language-model stream protocol and always
 * asks the model to call the Guardian-gated GitHub read tool first. The tool
 * itself is still executed by the real Guardian in the real Next.js process.
 */

import http from "node:http";

const port = Number(process.env.AEGIS_GATEWAY_STUB_PORT ?? 4599);
const toolName = "GITHUB_GET_THE_AUTHENTICATED_USER";

const server = http.createServer((request, response) => {
  if (request.method === "GET" && request.url === "/healthz") {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ ok: true, toolName }));
    return;
  }

  if (request.method !== "POST" || !request.url?.startsWith("/v3/ai/language-model")) {
    response.writeHead(404, { "content-type": "application/json" });
    response.end(JSON.stringify({ error: "not_found" }));
    return;
  }

  let raw = "";
  request.on("data", (chunk) => {
    raw += chunk;
  });
  request.on("end", () => {
    let body = {};
    try {
      body = JSON.parse(raw);
    } catch {
      body = {};
    }

    const messages = Array.isArray(body.prompt)
      ? body.prompt
      : Array.isArray(body.messages)
        ? body.messages
        : [];
    const last = messages.at(-1);
    const lastJson = JSON.stringify(last ?? {});
    // Only a tool result in the *latest* message ends the tool loop. Older
    // chat history may contain results from previous runs and must not stop
    // this request from exercising the Guardian gate again.
    const hasToolResult =
      last?.role === "tool" ||
      last?.type === "tool-result" ||
      lastJson.includes('"role":"tool"') ||
      lastJson.includes('"type":"tool-result"');

    response.writeHead(200, {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
    });

    const send = (part) => {
      response.write(`data: ${JSON.stringify(part)}\n\n`);
    };

    send({ type: "stream-start", warnings: [] });

    if (!hasToolResult) {
      send({
        type: "tool-input-start",
        toolCallId: "call_guardian_read_1",
        toolName,
      });
      send({ type: "tool-input-end", toolCallId: "call_guardian_read_1" });
      send({
        type: "tool-call",
        toolCallId: "call_guardian_read_1",
        toolName,
        input: JSON.stringify({ args: {} }),
      });
      send({
        type: "finish",
        finishReason: { unified: "tool-calls", raw: "tool_calls" },
        usage: { inputTokens: 16, outputTokens: 8, totalTokens: 24 },
      });
    } else {
      send({ type: "text-start", id: "text_guardian_1" });
      send({
        type: "text-delta",
        id: "text_guardian_1",
        delta: "Guardian-gated GitHub read completed.",
      });
      send({ type: "text-end", id: "text_guardian_1" });
      send({
        type: "finish",
        finishReason: { unified: "stop", raw: "stop" },
        usage: { inputTokens: 32, outputTokens: 12, totalTokens: 44 },
      });
    }

    response.write("data: [DONE]\n\n");
    response.end();
  });
});

server.listen(port, "127.0.0.1", () => {
  process.stdout.write(`gateway stub listening on 127.0.0.1:${port}\n`);
});
