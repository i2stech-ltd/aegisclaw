# `apps/brain` — full TrustClaw Brain behind AEGIS

This package is the merged TrustClaw Next.js application. It contains the real
App Router pages, tRPC routers, Prisma schema, shadcn UI, context/compaction
runtime, Telegram/web/cron entry points, and deployment CLI. The AEGIS gate
library lives alongside it in `src/*.mjs` and is wired into the agent runtime.

The Brain holds **no provider credentials, no signing key, and no tool
implementation**. It discovers provider metadata from the Guardian and calls
tools by name through `guardianGate()`.

## Layout

```
apps/brain/
├─ src/
│  ├─ app/                    # Next.js App Router + API routes
│  ├─ clients/                # tRPC/Auth clients
│  ├─ components/             # shadcn + core components
│  ├─ server/                 # tRPC routers, Prisma/Redis/Telegram clients
│  │  └─ clients/
│  │     ├─ aegis-guardian.ts # typed adapter around the Guardian gate
│  │     └─ composio.ts       # gated provider tools (no SDK key)
│  ├─ guardian-client.mjs     # dependency-free Guardian HTTP client
│  ├─ guardian-gate.mjs       # guardianGate() / gatedCatalog()
│  ├─ provider-catalog.mjs    # discoverProviderTools()
│  ├─ memory.mjs              # attestation-backed MemoryStore
│  └─ env.ts                  # Zod-validated environment
├─ prisma/                    # schema + migrations
├─ public/                    # static assets
├─ deploy-cli/                # legacy TrustClaw Vercel deploy CLI
└─ test/                      # dependency-free AEGIS gate tests
```

## Environment

Copy `.env.example` and set the AEGIS values:

```dotenv
AEGIS_GUARDIAN_URL=http://127.0.0.1:8787
AEGIS_BRAIN_TOKEN=<brain-scoped-token>
AEGIS_GUARDIAN_PROVIDER=composio
```

`AEGIS_BRAIN_TOKEN` maps to `read`, `intent:write`, `execution:write`, and
`provider:auth` (Connect Links only). It cannot approve intents. Do **not** put `AEGIS_API_TOKEN`,
`AEGIS_MASTER_KEY_HEX`, `AEGIS_COMPOSIO_API_KEY`, or an approver/executor token
in this app. Those belong to the Guardian or an external approver service.

## Commands

Run from `apps/brain`:

```powershell
pnpm install
pnpm dev
pnpm typecheck
pnpm test:gate        # dependency-free Guardian gate tests
```

`pnpm build` runs `prisma generate && prisma db push --accept-data-loss && next build`.
For CI or a non-destructive build, prefer `prisma generate && pnpm build:local`.

Verified in this workspace on 2026-11-22: dependencies were installed with
`npm install` because `pnpm` is not available here, `prisma generate` produced
the ignored `src/generated/prisma` client, `npm run typecheck`
(`tsc --noEmit`) finished with **zero errors**, `npm run lint` was clean, and
`npm run build:local` produced a successful Next.js production build. The build
used dummy local values for `BETTER_AUTH_SECRET`, `AEGIS_BRAIN_TOKEN`,
`CRON_SECRET` and `NEXT_PUBLIC_APP_URL`; no real credential was involved.

## The critical boundary

`src/server/clients/composio.ts` calls `createGatedProviderTools()`, which uses
`discoverProviderTools()` and `guardianGate()`. The model receives tool names,
descriptions, and Zod-backed `args` schemas only. `guardianGate()` throws if a
function is passed as `tool`, and execution requires a single-use capability
whose hash matches the exact approved payload.

If a provider requires approval and no approver callback is wired, the gate
returns `pending_approval` with **no execution**. An approver service should
use `AEGIS_APPROVER_TOKEN` outside this process; the Brain must never call
`/approvals`.

## Outcome statuses

`pending_approval` · `declined` · `denied` (with `reason`) · `succeeded` (with `result`)

## What remains

- The Brain still needs real vendor credentials in the Guardian and a live
  provider smoke test.
- Provider Connect Links are created by Guardian `POST /providers/{id}/authorize`
  using its own `AEGIS_COMPOSIO_API_KEY`. `getAuthLink` passes the acting user's
  stable Better Auth id; the Brain never sees a provider credential.
- A product-grade approval UI can use Guardian `/ui` and `/approvals`; the
  Brain intentionally has no approval authority.
- `deploy-cli/` is the legacy TrustClaw Vercel CLI. The dependency-free
  `apps/cli` validator is the AEGIS-native deployment check.
