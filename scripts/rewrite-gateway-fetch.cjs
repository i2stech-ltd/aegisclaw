/**
 * Test-only fetch redirect. Loaded with NODE_OPTIONS=--require when booting
 * the real Next.js Brain. Only the AI Gateway language-model host is rewritten
 * to the local test stub; all other traffic, including Guardian calls, is
 * untouched.
 */

const originalFetch = globalThis.fetch;

globalThis.fetch = function fetchWithLocalGateway(input, init) {
  const url = typeof input === "string" ? input : input?.url;
  const prefix = "https://ai-gateway.vercel.sh/v3/ai/";
  if (typeof url !== "string" || !url.startsWith(prefix)) {
    return originalFetch(input, init);
  }

  const localUrl = url.replace(prefix, "http://127.0.0.1:4599/v3/ai/");
  const localInput =
    typeof input === "string" ? localUrl : new Request(localUrl, input);
  return originalFetch(localInput, init);
};
