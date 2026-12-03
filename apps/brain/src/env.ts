import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

const booleanString = z
  .enum(["true", "false"])
  .transform((value) => value === "true");

// The Brain's Guardian identity is a second factor on top of AEGIS_BRAIN_TOKEN.
// @t3-oss/env validates one variable at a time, so cross-field checks live here.
const guardianIdentityConfig = z
  .object({
    principal: z.string().min(1).optional(),
    cert: z.string().min(1).optional(),
    key: z.string().min(1).optional(),
    ca: z.string().min(1).optional(),
  })
  .superRefine((config, ctx) => {
    const values = [config.principal, config.cert, config.key, config.ca];
    const configured = values.filter((value) => value !== undefined).length;
    if (configured === 0 || configured === values.length) return;
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message:
        "Guardian identity auth requires AEGIS_GUARDIAN_IDENTITY, AEGIS_GUARDIAN_TLS_CERT, AEGIS_GUARDIAN_TLS_KEY and AEGIS_GUARDIAN_TLS_CA together (all four or none)",
    });
  });

const skipValidation =
  !!process.env.SKIP_ENV_VALIDATION && process.env.NODE_ENV !== "production";

export const env = createEnv({
  server: {
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),

    // Better Auth
    BETTER_AUTH_SECRET: z.string(),
    ALLOW_OPEN_SIGNUP: booleanString.default("true"),
    ADMIN_USER_ID: z.string().min(1).optional(),

    // AEGIS Guardian. The Brain talks to the Guardian over HTTP; Composio and
    // other provider credentials stay in the Guardian process.
    AEGIS_GUARDIAN_URL: z.string().url().default("http://127.0.0.1:8787"),
    AEGIS_BRAIN_TOKEN: z.string().min(1),
    AEGIS_GUARDIAN_PROVIDER: z.string().min(1).default("composio"),

    // Optional mTLS identity binding. All four must be set together or none.
    AEGIS_GUARDIAN_IDENTITY: z.string().min(1).optional(),
    AEGIS_GUARDIAN_TLS_CERT: z.string().min(1).optional(),
    AEGIS_GUARDIAN_TLS_KEY: z.string().min(1).optional(),
    AEGIS_GUARDIAN_TLS_CA: z.string().min(1).optional(),

    // Exact extension origins allowed to call the two companion endpoints.
    // Never a wildcard; empty means the browser companion is disabled.
    AEGIS_COMPANION_ORIGINS: z.string().default(""),

    // Telegram bot (optional - Telegram features disabled when missing)
    TELEGRAM_BOT_TOKEN: z.string().optional(),
    TELEGRAM_BOT_USERNAME: z.string().optional(),
    TELEGRAM_WEBHOOK_SECRET: z.string().optional(),

    // Database
    DATABASE_URL: z.string().url(),

    // Redis (optional - resumable streams disabled when missing; basic streaming still works)
    REDIS_URL: z.string().optional(),

    // Glen team memory (optional - glen features disabled when the key or org is missing)
    GLEN_ENABLED: booleanString.default("false"),

    // Agent entrypoint rate limits
    RATE_LIMIT_CHAT_PER_MINUTE: z.coerce.number().int().positive().default(20),
    RATE_LIMIT_CHAT_PER_DAY: z.coerce.number().int().positive().default(500),
    RATE_LIMIT_CRON_PER_DAY: z.coerce.number().int().positive().default(100),
    RATE_LIMIT_TELEGRAM_PER_MINUTE: z.coerce
      .number()
      .int()
      .positive()
      .default(20),
    RATE_LIMIT_FAIL_MODE: z.enum(["open", "closed"]),
    RATE_LIMIT_ENABLED: booleanString.default("true"),

    // Cron auth. Required in production so unauthenticated callers can't hit
    // /api/cron/* endpoints. Vercel auto-injects this when crons are configured
    // in vercel.json; the trustclaw deploy CLI also generates one on first deploy.
    CRON_SECRET: z.string(),
  },
  client: {
    NEXT_PUBLIC_APP_URL: z.string().url(),
  },
  runtimeEnv: {
    // Server
    NODE_ENV: process.env.NODE_ENV,
    BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
    ALLOW_OPEN_SIGNUP: process.env.ALLOW_OPEN_SIGNUP,
    ADMIN_USER_ID: process.env.ADMIN_USER_ID,
    AEGIS_GUARDIAN_URL: process.env.AEGIS_GUARDIAN_URL,
    AEGIS_BRAIN_TOKEN: process.env.AEGIS_BRAIN_TOKEN,
    AEGIS_GUARDIAN_PROVIDER: process.env.AEGIS_GUARDIAN_PROVIDER,
    AEGIS_GUARDIAN_IDENTITY: process.env.AEGIS_GUARDIAN_IDENTITY,
    AEGIS_GUARDIAN_TLS_CERT: process.env.AEGIS_GUARDIAN_TLS_CERT,
    AEGIS_GUARDIAN_TLS_KEY: process.env.AEGIS_GUARDIAN_TLS_KEY,
    AEGIS_GUARDIAN_TLS_CA: process.env.AEGIS_GUARDIAN_TLS_CA,
    AEGIS_COMPANION_ORIGINS: process.env.AEGIS_COMPANION_ORIGINS,
    TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN,
    TELEGRAM_BOT_USERNAME: process.env.TELEGRAM_BOT_USERNAME,
    TELEGRAM_WEBHOOK_SECRET: process.env.TELEGRAM_WEBHOOK_SECRET,
    DATABASE_URL: process.env.DATABASE_URL,
    REDIS_URL: process.env.REDIS_URL,
    GLEN_ENABLED: process.env.GLEN_ENABLED,
    RATE_LIMIT_CHAT_PER_MINUTE: process.env.RATE_LIMIT_CHAT_PER_MINUTE,
    RATE_LIMIT_CHAT_PER_DAY: process.env.RATE_LIMIT_CHAT_PER_DAY,
    RATE_LIMIT_CRON_PER_DAY: process.env.RATE_LIMIT_CRON_PER_DAY,
    RATE_LIMIT_TELEGRAM_PER_MINUTE:
      process.env.RATE_LIMIT_TELEGRAM_PER_MINUTE,
    RATE_LIMIT_FAIL_MODE:
      process.env.RATE_LIMIT_FAIL_MODE ??
      ((process.env.NODE_ENV ?? "development") === "development"
        ? "open"
        : "closed"),
    RATE_LIMIT_ENABLED: process.env.RATE_LIMIT_ENABLED,
    CRON_SECRET: process.env.CRON_SECRET,

    // Client URL resolution:
    //  - dev: derive from PORT so `PORT=3001 pnpm dev` just works
    //  - prod with explicit override: use NEXT_PUBLIC_APP_URL
    //  - on Vercel: fall back to the auto-injected canonical URL so self-hosters
    //    don't need to set anything (VERCEL_PROJECT_PRODUCTION_URL is the
    //    stable production domain; VERCEL_URL is the per-deployment URL)
    NEXT_PUBLIC_APP_URL:
      process.env.NODE_ENV === "development"
        ? `http://localhost:${process.env.PORT ?? "3000"}`
        : process.env.NEXT_PUBLIC_APP_URL ??
          (process.env.VERCEL_PROJECT_PRODUCTION_URL
            ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
            : process.env.VERCEL_URL
              ? `https://${process.env.VERCEL_URL}`
              : undefined),
  },
  // SKIP_ENV_VALIDATION is for local lint/typecheck without a full .env.
  // Never honour it in production — security-critical secrets like
  // CRON_SECRET and BETTER_AUTH_SECRET must always be present at runtime.
  skipValidation,
  emptyStringAsUndefined: true,
});

if (!skipValidation) {
  guardianIdentityConfig.parse({
    principal: env.AEGIS_GUARDIAN_IDENTITY,
    cert: env.AEGIS_GUARDIAN_TLS_CERT,
    key: env.AEGIS_GUARDIAN_TLS_KEY,
    ca: env.AEGIS_GUARDIAN_TLS_CA,
  });
}
