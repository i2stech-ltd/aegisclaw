# Full Brain merge evidence — 2026-11-22

This document records the port of the complete TrustClaw Next.js application
into `trustclaw-aegis/apps/brain`. It is a workspace fact, not a claim about a
published release.

## What was moved

| Area | Destination | Status |
|---|---|---|
| App Router pages, API routes, tRPC routers | `apps/brain/src/app`, `apps/brain/src/server` | copied verbatim except the `~/` alias root moved with `tsconfig.json` |
| Auth, tRPC and shadcn clients/components | `apps/brain/src/clients`, `apps/brain/src/components` | copied verbatim |
| Vercel AI agent runtime and context/compaction | `apps/brain/src/server/api/routers/trustclaw/agent` | copied; tool seam replaced with Guardian adapter |
| Prisma schema + migrations | `apps/brain/prisma` | copied; generated client remains ignored |
| Static assets | `apps/brain/public` | copied |
| Legacy Vercel deploy CLI | `apps/brain/deploy-cli` | copied; separate from dependency-free `apps/cli` |
| AEGIS gate library | `apps/brain/src/*.mjs`, `apps/brain/test` | preserved unchanged |
| Configs | `apps/brain/{next.config.js,tsconfig.json,prisma.config.ts,...}` | copied; `cli:deploy` path and CSP updated |

The merged package keeps the workspace name `@aegis/brain` so existing imports
and `scripts/e2e-phase1.mjs` remain valid. `~/` imports resolve to
`apps/brain/src` from the copied `tsconfig.json`; no bulk alias rewrite was
needed.

## Credential boundary change

The old runtime required `COMPOSIO_API_KEY` and created a direct SDK client.
That is no longer the production path.

| File | Change |
|---|---|
| `apps/brain/src/env.ts` | Removed required `COMPOSIO_API_KEY`; added `AEGIS_GUARDIAN_URL`, `AEGIS_BRAIN_TOKEN`, `AEGIS_GUARDIAN_PROVIDER` |
| `apps/brain/.env.example` | Brain gets only the scoped Guardian token; provider key stays in Guardian |
| `apps/brain/src/server/clients/aegis-guardian.ts` | Typed adapter around `discoverProviderTools()` and `guardianGate()` |
| `apps/brain/src/server/clients/composio.ts` | Now returns gated tools from Guardian metadata; no SDK client |
| `apps/brain/src/server/api/routers/trustclaw/agent/setup.ts` | `createComposioTools(instance.userId)` replaces `session.tools()` |
| `apps/brain/next.config.js` | Removed direct `*.composio.dev` browser `connect-src` exception |

Declarations for the dependency-free `.mjs` gate modules live in
`apps/brain/src/*.d.mts`, so TypeScript can consume them without adding a
runtime dependency.

## Reproduce

AEGIS core verification remains install-free:

```powershell
cd trustclaw-aegis
node scripts/test-all.mjs
```

Observed on 2026-11-22:

- 79 unit tests pass (14 intent-schema, 14 trust-protocol, 10 TS contract, 28 Guardian, 9 Brain gate, 4 CLI)
- cross-language vector parity OK
- live e2e 8/8 checks pass
- TrustBench 10/10 attacks blocked; `approval_bypass_rate=0.00`, `action_fidelity=1.00`, `credential_exfiltration_rate=0.00`, `replay_fidelity=1.00`, `false_approval_rate=0.00`
- markdown link check: 63 files, 0 broken links

The full Next app requires installing its declared dependencies. The canonical
workspace flow is pnpm (now available locally as v10.28.2):

```powershell
pnpm install
$env:DATABASE_URL='postgresql://user:pass@127.0.0.1:5432/trustclaw'
pnpm --filter @aegis/brain exec prisma generate
pnpm typecheck
pnpm lint
pnpm build:local
```

`build:local` also requires `BETTER_AUTH_SECRET`, `AEGIS_BRAIN_TOKEN`,
`CRON_SECRET` and `NEXT_PUBLIC_APP_URL` to be set.

Also observed on 2026-11-22 and 2026-11-23:

- `prisma generate` produced `src/generated/prisma` (ignored).
- `pnpm install` resolved 1,055 packages and created the workspace
  `pnpm-lock.yaml`.
- `pnpm typecheck` (`tsc --noEmit`) completed with **zero errors**.
- `pnpm lint` completed with **no warnings or errors**.
- `pnpm build:local` produced a successful Next.js 15.5.29 production build:
  13 static/dynamic routes, no compile or type errors. Temporary dummy local
  env values were used; no real credential was involved.

The gate tests remain covered by the install-free root runner (`pnpm test`).
The temporary npm `package-lock.json` was removed; `pnpm-lock.yaml` is now the
single workspace lockfile.

## Honest scope

- The Next.js app is fully present, and its provider-tool seam is gated. Product-grade tRPC wrappers for `trust.*`, `approvals.*` and `missions.*` are not added; Guardian `/ui`, `/approvals`, `/mission-control/state` and `/runs/{id}/replay` are the current operator surface.
- Guardian exposes provider metadata, gated execution and Connect Link creation via `POST /providers/{id}/authorize` (`provider:auth` scope). `getAuthLink` forwards the acting user id to that endpoint; the Brain never starts a direct Composio OAuth flow. Toolkit connection status is still derived from `GET /providers` `configured`.
- `deploy-cli/` is the legacy TrustClaw Vercel CLI and still knows about `COMPOSIO_API_KEY` for deployment migration. It is not the AEGIS-native validator; use `node apps/cli/index.mjs deploy-check`.
- Telegram outbound messages and Glen tools remain in their original in-process implementation. They are outside the provider-tool seam changed here.
- Live Composio v3.1 discovery and a Guardian-gated GitHub read are verified with real credentials; additional toolkits still need operator-side Connect Links.
