# `apps/cli` — AEGISCLAW deployment validator (shipped)

AEGISCLAW by I2sltd.tech. This is the dependency-free replacement for the TrustClaw deploy CLI check that
reported the wrong version and provisioned a Brain without a Guardian. It does
**not** create cloud resources or contact Vercel/Neon/Telegram. It validates the
security-relevant environment before a real deployment and prints a redacted
plan; secrets are never logged.

```powershell
node apps/cli/index.mjs init-env
node apps/cli/index.mjs deploy-check --env-file .env.production
node apps/cli/index.mjs deploy-prod-check --env-file infra/.env.production
```

`deploy-check` fails on:

- missing or short `AEGIS_MASTER_KEY_HEX`;
- the legacy all-scopes `AEGIS_API_TOKEN`;
- missing, duplicated or absent scoped Brain/Approver/Executor tokens;
- both anchor modes set at once;
- plaintext HTTP anchor/webhook URLs without an explicit local override;
- a non-loopback bind without any bearer token.

It warns when anchoring is disabled or when the anchor key is derived from the
master key. `deploy-prod-check` adds the single-VPS identity-mode contract: distinct
scoped tokens, a verify-only companion token, exact extension origins, a real
AI-gateway credential, URL-safe secrets and an https URL on the configured domain.
Both commands print redacted plans only. The reported version is read from this
package's `package.json`, so the old `0.4.0` vs `0.1.0` mismatch cannot recur.

Deterministic local tools are off by default in identity mode. The generated
template leaves `AEGIS_ALLOW_LOCAL_TOOLS` unset; setting it to `true` is a
controlled migration opt-in only.

Container scaffolding is in `infra/docker-compose.yml`, with the production
identity-mode stack in `infra/docker-compose.prod.yml`; the real Next.js Brain
and vendor-specific provisioning remain outside this repository.
