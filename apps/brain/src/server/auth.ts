import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { username } from "better-auth/plugins";
import { db } from "~/server/clients/db";
import { env } from "~/env";
import { getRedis, isRedisConfigured } from "./clients/redis";
import { z } from "zod";

const rateLimitConsumeSchema = z.object({
  allowed: z.boolean(),
  retryAfter: z.number().nullable(),
});

const signUpBodySchema = z
  .object({
    inviteCode: z.string().trim().min(1).optional(),
  })
  .passthrough();

const redisRateLimitConsumeScript = `
local count = redis.call("INCR", KEYS[1])
if count == 1 then
  redis.call("EXPIRE", KEYS[1], ARGV[1])
end
if count <= tonumber(ARGV[2]) then
  return cjson.encode({ allowed = true, retryAfter = 0 })
end
local ttl = redis.call("TTL", KEYS[1])
if ttl < 0 then
  ttl = tonumber(ARGV[1])
  redis.call("EXPIRE", KEYS[1], ARGV[1])
end
return cjson.encode({ allowed = false, retryAfter = ttl })
`;

const redisRateLimitStorage = isRedisConfigured()
  ? {
      customStorage: {
        consume: async (
          key: string,
          rule: { window: number; max: number },
        ) => {
          const redis = getRedis();
          if (!redis) return { allowed: true, retryAfter: null };
          try {
            const raw = z.string().parse(
              await redis.eval(
                redisRateLimitConsumeScript,
                1,
                key,
                String(rule.window),
                String(rule.max),
              ),
            );
            return rateLimitConsumeSchema.parse(JSON.parse(raw));
          } catch {
            return { allowed: true, retryAfter: null };
          }
        },
      },
    }
  : {};

export const auth = betterAuth({
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.NEXT_PUBLIC_APP_URL,
  trustedOrigins: [
    env.NEXT_PUBLIC_APP_URL,
    ...(process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? [`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`]
      : []),
    ...(process.env.VERCEL_URL ? [`https://${process.env.VERCEL_URL}`] : []),
  ],
  database: prismaAdapter(db, { provider: "postgresql" }),
  user: {
    additionalFields: {
      glenApiKeyEncrypted: {
        type: "string",
        required: false,
        input: false,
        returned: false,
      },
      glenOrgId: {
        type: "string",
        required: false,
        input: false,
        returned: false,
      },
    },
  },
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: false,
  },
  emailVerification: {
    sendOnSignUp: false,
  },
  databaseHooks: {
    user: {
      create: {
        before: async (user, ctx) => {
          if (env.ALLOW_OPEN_SIGNUP) {
            return { data: user };
          }

          const parsedBody = signUpBodySchema.safeParse(ctx?.body);
          const inviteCode = parsedBody.success
            ? parsedBody.data.inviteCode
            : undefined;

          if (!inviteCode) {
            throw new APIError("BAD_REQUEST", {
              message: "Invite code required",
            });
          }

          const now = new Date();
          const result = await db.inviteCode.updateMany({
            where: {
              code: inviteCode,
              usedAt: null,
              usedByUser: null,
              OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
            },
            data: {
              usedAt: now,
              usedByUser: user.id,
            },
          });

          if (result.count !== 1) {
            throw new APIError("BAD_REQUEST", {
              message: "Invalid or expired invite code",
            });
          }

          return { data: user };
        },
      },
    },
  },
  plugins: [username(), nextCookies()],
  session: {
    expiresIn: 30 * 24 * 60 * 60,
    updateAge: 24 * 60 * 60,
  },
  rateLimit: {
    enabled: true,
    window: 60,
    max: 100,
    customRules: {
      "/sign-in/username": {
        window: 10,
        max: 5,
      },
      "/sign-up/email": {
        window: 60,
        max: 5,
      },
    },
    ...redisRateLimitStorage,
  },
  advanced: {
    ipAddress: {
      ipAddressHeaders: ["x-forwarded-for", "x-real-ip"],
    },
  },
});

export type Session = typeof auth.$Infer.Session;
