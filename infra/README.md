# `infra`

The standalone Guardian still runs without any of these dependencies:

```powershell
python apps/guardian/server.py
```

For a containerised deployment, set the required secrets and bring up the stack:

```powershell
$env:POSTGRES_PASSWORD = "local-dev-only"
$env:AEGIS_MASTER_KEY_HEX = ("61" * 32)
$env:AEGIS_BRAIN_TOKEN = "replace-with-brain-token"
$env:AEGIS_APPROVER_TOKEN = "replace-with-approver-token"
$env:AEGIS_EXECUTOR_TOKEN = "replace-with-executor-token"

# Optional: real Composio adapter
$env:AEGIS_PROVIDERS_JSON = "config/providers.json"
$env:AEGIS_COMPOSIO_API_KEY = "ak_your_real_key"
docker compose -f infra/docker-compose.yml up -d
```

`AEGIS_PROVIDERS_JSON` is optional: without it, only the deterministic mock
adapter is available. The compose file forwards `AEGIS_COMPOSIO_API_KEY` to the
Guardian only. If you configure generic HTTP adapters with a different
`api_key_env`, add a matching `AEGIS_...: ${AEGIS_...:-}` line under the
`guardian` service; Compose does not forward arbitrary host variables.

Postgres uses `pgvector/pgvector:pg17` for a future Brain memory store; Redis backs
resumable streams, dedupe, abort flags and rate limits; Caddy terminates TLS.

The compose file runs the **Guardian** on an internal network only and mounts a
durable SQLite volume plus a local anchor file. It does not publish Guardian to
the host. The production Next.js Brain is a separate service: add it to this
network and give it a route in `Caddyfile`, but never give it the master key,
provider credentials, or `AEGIS_API_TOKEN`.

Mission Control is available at `https://$DOMAIN_NAME/ui` (or
`http://localhost/ui` with Caddy's local default). Paste a scoped bearer token
in the page: a `read` token for dashboards, or an `approval:write` token to
decide pending approvals.
