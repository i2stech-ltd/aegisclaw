# AEGISCLAW — Developer Workflow and Contribution Guide

**Document date:** 2026-11-25
**Product:** AEGISCLAW by I2sltd.tech
**Creator / Programmer:** David Akpoviroro Oke — *MrIridescent (The Creative Renaissance Man)* — CEO i2sltd.tech

---

## 1. Repository map

| Path | Contents |
|---|---|
| `apps/guardian` | Python stdlib authority: `server.py`, `guardian/service.py`, `config.py`, `store.py`, `providers/*`, tests |
| `apps/brain` | Next.js 15 app: tRPC routers, Better Auth, Prisma schema, companion token core, tests |
| `apps/extension` | MV3 Chrome/Firefox companion: TypeScript source, compiled `dist/`, 25 tests, manifest gates |
| `apps/cli` | Dependency-free `aegis-deploy` validation CLI, 11 tests |
| `packages/intent-schema` | Canonical intent contract, Python + TypeScript, frozen tests |
| `packages/trust-protocol` | Capability + ledger primitives, Python + TypeScript, frozen vectors |
| `packages/trustbench` | 10-case injection corpus and runner |
| `infra` | Compose files, Caddy configs, cert generator, multi-stage Dockerfile, hidden env example |
| `scripts` | `test-all.mjs`, e2e, boundary checks, vector generation, benchmark report |
| `docs` | Adoption, product, development and career documentation |

---

## 2. Toolchain

- Node `>=22.12.0` (CI pins `22.12.0`), pnpm `10.28.2` via corepack.
- Python `>=3.11`; `cryptography>=42` is declared by Guardian packaging and installed with `pip install -e ./apps/guardian`.
- Docker + Compose plugin for image and compose validation.
- No new npm/Python dependencies were added for the companion pass.

---

## 3. Day-one setup

1. `pnpm install --frozen-lockfile` at the repo root.
2. Export Guardian env variables from `apps/guardian/.env.example` (the `.env` file is not auto-loaded).
3. Create Brain env from its example. Use `SKIP_ENV_VALIDATION` only for local lint/typecheck; it is ignored in production.
4. Confirm you are in `dev` mode before running local e2e; identity mode requires certificates.
5. Run `node scripts/test-all.mjs` — expect all 14 steps to pass.

---

## 4. The 14-step verification pipeline

| # | Command | What it proves |
|---:|---|---|
| 1 | intent-schema Python tests | Canonicalization/validation rules, vectors |
| 2 | trust-protocol Python tests | Capability chain, attenuation, ledger |
| 3 | `node scripts/check-vectors.mjs` | TypeScript matches frozen Python vectors |
| 4 | TypeScript protocol tests | TS implementation parity |
| 5 | Guardian Python tests | 80 tests: gate, policy, autonomy, anchoring, revocation, identity, companion, no-mock, SSRF hardening |
| 6 | `check-brain-boundary.mjs` | No provider SDK/key/all-scope token in Brain source |
| 7 | `check-extension-boundary.mjs` | No privileged strings or APIs in extension source |
| 8 | `check-release-metadata.mjs` | Version alignment, packaging declarations, corpus text and five benchmark metrics |
| 9 | extension manifest check | MV3 permissions/hosts/CSP restricted for both browsers |
| 10 | extension tests | 25 tests: HUD schema, extraction, API client, token boundaries |
| 11 | Brain tests | 36 tests: narrow companion identity, CORS, HUD redaction and Guardian gate |
| 12 | CLI tests | 11 tests: redaction, placeholders, identity, domains, secrets |
| 13 | `e2e-phase1.mjs` | Real Guardian, scoped flows, denial proofs, replay, anchor, UI |
| 14 | `trustbench/runner.mjs` | 10 injections plus benign control; all five metrics emitted and inside gates |

CI also runs `pnpm typecheck`, the Next.js production build and the MV3 build before this suite. Docker build, compose validation, deploy-prod-check and live provider smoke remain separate release checks; see [`RELEASE_READINESS_CHECKLIST.md`](RELEASE_READINESS_CHECKLIST.md).

---

## 5. Adding a provider adapter

1. Implement `ProviderAdapter` in `apps/guardian/guardian/providers/`. At minimum `discover()` and `execute()`.
2. Only override `authorize`, `list_connections`, `get_connection`, `revoke_connection`, `delete_connection` if the adapter genuinely supports them; otherwise the base `NotImplementedError` becomes an explicit `authorization_unsupported:<id>` / `connections_unsupported:<id>` error. Never fake success.
3. Resolve credentials from the Guardian environment only. Never return them from discovery, connection summaries or errors.
4. Send outbound requests through `safe_urlopen` (or the same pinned-connection primitive); it resolves before connect, rejects mixed/private DNS answers and does not follow redirects. Egress firewall rules remain a required deployment control.
5. Register the adapter type in `providers/__init__.py` and add tests with a fake HTTP server (test double) that asserts secrets never leave Guardian.
6. Re-run steps 5, 6 and 12 of the pipeline.

---

## 6. Adding a Guardian route

1. Add the route in `service.py` and map its scope in `required_scope()`. Unknown POST paths fall back to `read` — be explicit.
2. Decide whether the route is verify-only (`GET /ledger/verify`, `GET /anchors/verify` use `verify:read`).
3. Add tests for: correct scope, wrong scope, invalid token, missing identity, and identity mismatch.
4. If the route mutates state, append a ledger entry with no secret values.
5. Update the API section of `TECHNICAL_MANUAL.md` and the PRD traceability table.

---

## 7. Changing protocol code safely

1. Edit **both** Python and TypeScript implementations of `intent-schema` / `trust-protocol`.
2. Regenerate vectors: `python scripts/generate-vectors.py`.
3. Verify no drift: `node scripts/check-vectors.mjs`.
4. Re-run steps 1–4 and 12–13.
5. Never hand-edit `packages/trust-protocol/test-vectors.json`.

---

## 8. Changing the extension safely

1. Keep only `storage`, `activeTab`, `scripting` permissions and localhost/production exact host patterns.
2. Provider host hints are forbidden (composio, github, openai, anthropic, googleapis, slack, telegram, notion).
3. Keep `credentials:"omit"`, `redirect:"error"`, `requireAllowlistedBaseUrl(...)` and response caps.
4. Add no approve/decline/revoke UI or endpoint.
5. Rebuild `dist/` with `pnpm --filter @aegis/extension build`; run manifest check + boundary check + tests.

---

## 9. Production gating rule (new)

Deterministic local tools are a **development convenience**. In identity mode the registry omits them by default (`AEGIS_ALLOW_LOCAL_TOOLS` unset). `test_prod_no_mock.py` enforces this. If you set `AEGIS_ALLOW_LOCAL_TOOLS=true` for a migration, remove it as soon as real adapters are confirmed; leaving it on means a deployment could report a successful side effect that never left the Guardian process.

---

## 10. Review checklist

- [ ] No secret, token, key or credential value in source, tests, docs or logs.
- [ ] Every new route has an explicit scope and identity test.
- [ ] Brain source contains no provider credential or all-scope token reference.
- [ ] Extension source contains no privileged authority string.
- [ ] Protocol changes keep Python/TS vectors in lockstep.
- [ ] Ledger entries contain no raw provider payloads.
- [ ] Failure paths return explicit reasons, never silent success.
- [ ] Docs updated with current status and honest caveats.
- [ ] `node scripts/test-all.mjs` passes.
- [ ] `pnpm typecheck`, Next.js build and extension build pass when touching CI/build code.
- [ ] Release metadata check passes when changing versions, packaging or metric definitions.
- [ ] Changes remain uncommitted unless explicitly authorized.

---

## 11. Known gaps to be honest about

The in-repo metadata, CI, packaging, version, corpus, TrustBench and application-level SSRF gaps have been closed. The following remain external or operational:

- No live provider calls in CI/test-all; no browser-store or VPS deployment validation.
- Real AI Gateway unavailable locally; chat/embeddings relied on a test-only stub.
- Egress firewall and DNS policy must be configured on the target VPS.
- No short-lived OIDC, certificate revocation, monitoring, external anchoring service or restore drill.
- No independent audit or penetration test.

The owner-by-owner pass criteria are in [`RELEASE_READINESS_CHECKLIST.md`](RELEASE_READINESS_CHECKLIST.md).

---

*Guardian-enforced agent governance. Built by David Akpoviroro Oke (MrIridescent), CEO i2sltd.tech.*
