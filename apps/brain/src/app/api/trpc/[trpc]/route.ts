import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { type NextRequest } from "next/server";

import {
  companionPreflight,
  withCompanionCors,
} from "../../../../companion-cors.mjs";
import { env } from "~/env";
import { appRouter } from "~/server/api/root";
import { createTRPCContext } from "~/server/api/trpc";

const COMPANION_HUD_PATH = "/api/trpc/companion.hud";

function isCompanionHudRequest(req: NextRequest): boolean {
  return new URL(req.url).pathname === COMPANION_HUD_PATH;
}

/**
 * This wraps the `createTRPCContext` helper and provides the required context for the tRPC API when
 * handling HTTP requests (e.g. when you make requests from Client Components).
 */
const createContext = async (req: NextRequest) => {
  return createTRPCContext({
    headers: req.headers,
  });
};

const handle = (req: NextRequest) =>
  fetchRequestHandler({
    endpoint: "/api/trpc",
    req,
    router: appRouter,
    createContext: () => createContext(req),
    onError:
      env.NODE_ENV === "development"
        ? ({ path, error }) => {
            console.error(
              `❌ tRPC failed on ${path ?? "<no-path>"}: ${error.message}`,
            );
          }
        : undefined,
  });

// CORS is scoped to the companion HUD read only. Other tRPC routes keep the
// browser's default same-origin policy and never grant cross-origin reads.
const handler = async (req: NextRequest) => {
  const companionRequest = isCompanionHudRequest(req);
  if (companionRequest && req.method === "OPTIONS") {
    return companionPreflight(env.AEGIS_COMPANION_ORIGINS, req);
  }
  const response = await handle(req);
  return companionRequest
    ? withCompanionCors(env.AEGIS_COMPANION_ORIGINS, req, response)
    : response;
};

export const maxDuration = 60;
export { handler as GET, handler as POST, handler as OPTIONS };
