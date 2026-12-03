import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { ZodError } from "zod";
import {
  canUseProtectedProcedure,
  hasCompanionAuthorization,
} from "../../companion-token.mjs";
import { resolveCompanionFromHeaders } from "./companion-token";
import { env } from "~/env";
import { auth } from "~/server/auth";
import { GuardianRevocationError } from "~/server/clients/guardian-revocation-error";

// Context creation
export const createTRPCContext = async (opts: { headers: Headers }) => {
  const session = await auth.api.getSession({ headers: opts.headers });

  return {
    headers: opts.headers,
    session,
  };
};

// tRPC initialization
const t = initTRPC.context<typeof createTRPCContext>().create({
  transformer: superjson,
  sse: {
    maxDurationMs: 50_000, // Close gracefully before Vercel's serverless function timeout
    ping: {
      enabled: true,
      intervalMs: 15_000,
    },
    client: {
      reconnectAfterInactivityMs: 20_000,
    },
  },
  errorFormatter({ shape, error }) {
    const guardianError = error.cause;
    return {
      ...shape,
      data: {
        ...shape.data,
        zodError: guardianError instanceof ZodError ? guardianError.flatten() : null,
        guardianError:
          guardianError instanceof GuardianRevocationError
            ? {
                reason: guardianError.reason,
                candidates: guardianError.candidates,
              }
            : null,
      },
    };
  },
});

export const createCallerFactory = t.createCallerFactory;
export const router = t.router;

const companionMutationGuard = t.middleware(async ({ ctx, next, type }) => {
  if (type === "mutation" && hasCompanionAuthorization(ctx.headers)) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Companion tokens are read-only.",
    });
  }
  return next();
});

const authMiddleware = t.middleware(async ({ next, ctx }) => {
  const session = ctx.session;
  if (!session || !canUseProtectedProcedure({ session })) {
    throw new TRPCError({ code: "UNAUTHORIZED" });
  }

  return next({
    ctx: {
      ...ctx,
      session,
    },
  });
});

const companionAuthMiddleware = t.middleware(async ({ ctx, next }) => {
  const companion = await resolveCompanionFromHeaders(ctx.headers);
  if (!companion) {
    throw new TRPCError({ code: "UNAUTHORIZED" });
  }

  return next({
    ctx: {
      headers: ctx.headers,
      companion,
      session: undefined,
    },
  });
});

const adminMiddleware = t.middleware(async ({ next, ctx }) => {
  if (!ctx.session) {
    throw new TRPCError({ code: "UNAUTHORIZED" });
  }

  // Match the account id, not the email: emails are not verified, so anyone
  // could register the admin's address before the admin does.
  if (!env.ADMIN_USER_ID || ctx.session.user.id !== env.ADMIN_USER_ID) {
    throw new TRPCError({ code: "FORBIDDEN" });
  }

  return next({
    ctx: {
      ...ctx,
      session: ctx.session,
    },
  });
});

const baseProcedure = t.procedure.use(companionMutationGuard);

/** Public procedure - session may be null. Use for unauthenticated endpoints. */
export const publicProcedure = baseProcedure;

/** Protected procedure - session guaranteed. Throws UNAUTHORIZED if no session. */
export const protectedProcedure = baseProcedure.use(authMiddleware);

/** Admin procedure - session belongs to ADMIN_USER_ID. */
export const adminProcedure = baseProcedure.use(adminMiddleware);

/**
 * Companion procedure - resolves the narrow bearer token in this middleware.
 * It never creates a session; mutations are rejected before this runs.
 */
export const companionProcedure = baseProcedure.use(companionAuthMiddleware);
