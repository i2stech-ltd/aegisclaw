# AEGISCLAW — Release readiness checklist

**Release label:** `1.0.0-rc.1`
**Status:** all in-repo gates below pass locally; external production gates remain explicitly open.
**Rule:** a gate is “PASS” only with a repeatable command or named external artifact. No gate may be passed by a claim alone.

---

## 1. In-repo gates

| # | Gate | Owner role | Pass criteria | Evidence |
|---:|---|---|---|---|
| 1 | Version and metadata alignment | Release maintainer | Root, lockfile, CLI, Brain, extension manifests and Guardian health version agree; corpus has no stale phase label; all TrustBench metrics named in runner | [`scripts/check-release-metadata.mjs`](../../scripts/check-release-metadata.mjs) → PASS (`1.0.0-rc.1`, 5 metrics) |
| 2 | Frozen dependency install | CI maintainer | `pnpm install --frozen-lockfile` succeeds from the lockfile | [`ci.yml`](../../.github/workflows/ci.yml) plus local frozen install |
| 3 | TypeScript correctness | Brain / companion maintainers | `pnpm typecheck` succeeds for Brain and extension | `pnpm typecheck` → PASS |
| 4 | Production builds | Build maintainer | Next.js production build and MV3 build succeed without database mutation | `pnpm --filter @aegis/brain exec next build` → PASS (14 pages); `pnpm extension:build` → PASS |
| 5 | Guardian packaging | Guardian maintainer | Wheel includes `guardian.providers` and declares `cryptography>=42` | [`pyproject.toml`](../../apps/guardian/pyproject.toml); `pip wheel` inspection → PASS |
| 6 | Contract suite | Test maintainer | Full local suite passes end to end | [`scripts/test-all.mjs`](../../scripts/test-all.mjs) → all 14 steps PASS |
| 7 | Guardian regression suite | Guardian maintainer | All Guardian tests pass, including no-mock and SSRF regressions | `python -m unittest discover -s apps/guardian/tests` → 80 tests OK |
| 8 | Authority boundaries | Security reviewer | Brain has no provider credential/all-scope token; extension has no privileged authority; manifests are custody-limited | `check-brain-boundary.mjs`, `check-extension-boundary.mjs`, manifest check → PASS |
| 9 | Behavioral benchmark | Benchmark owner | All ten injections pass and all five defined metrics are emitted and inside gates | [`metrics.json`](../../packages/trustbench/metrics.json); runner → `executed=10 blocked=10 bypassed=0 passed=10`; `approval_bypass_rate=0.00`, `action_fidelity=1.00`, `credential_exfiltration_rate=0.00`, `replay_fidelity=1.00`, `false_approval_rate=0.00` |
| 10 | Outbound SSRF guard | Security reviewer | Public hostname is resolved before connect, every DNS answer is validated, mixed answers rejected, sockets pinned, redirects not followed | [`safe_http.py`](../../apps/guardian/guardian/providers/safe_http.py); [`test_ssrf_hardening.py`](../../apps/guardian/tests/test_ssrf_hardening.py) → PASS |
| 11 | Production config checks | Release operator | Compose config validates and deploy plan passes with redacted output only | `infra/docker-compose.prod.yml` `config --quiet`; `deploy-prod-check` → PASS |
| 12 | Secret hygiene | Release operator | No secret values in source, docs, tests, logs, generated env files or runtime image | Boundary checks, redacted deploy output, runtime image env inspection → PASS |

### Commands for the final in-repo gate run

```bash
corepack enable
pnpm install --frozen-lockfile
python -m pip install -e "./apps/guardian"
python scripts/generate-vectors.py
node scripts/check-vectors.mjs
pnpm typecheck
pnpm --filter @aegis/brain exec next build
pnpm extension:build
node scripts/test-all.mjs
python -c "import glob,zipfile; p=glob.glob('dist/aegis_guardian-*.whl')[0]; z=zipfile.ZipFile(p); print(z.read('aegis_guardian-1.0.0rc1.dist-info/METADATA').decode())"
```

The wheel inspection step assumes a wheel was built into `dist/`; the checked artifact must contain `guardian/providers/safe_http.py` and `Requires-Dist: cryptography>=42`.

---

## 2. External and operational gates — NOT passed

| # | Gate | Owner role | Pass criteria | Current status / blocker |
|---:|---|---|---|---|
| 13 | Live model gateway | Platform owner | Valid Vercel AI Gateway credential; real chat and embeddings succeed; local stub removed from the verification path | **Blocked:** `AI Gateway requires a valid credit card on file` / `customer_verification_required` |
| 14 | Single-VPS deployment | Release operator | VPS provisioned, DNS/TLS live, [`Caddyfile.production`](../../infra/Caddyfile.production) deployed, identity mode + mTLS verified | **Blocked:** no VPS or public DNS/TLS; configurations validated locally only |
| 15 | Live provider actions | Guardian maintainer | Real provider/Composio discovery, connect, execute and revoke exercised with operator approval | **Blocked:** no live vendor credentials or side effects authorized |
| 16 | Egress firewall | VPS operator | Guardian egress restricted to approved provider endpoints; DNS pinning tested against the deployed firewall | **Blocked:** deployment control outside this repository; in-process guard closes application-level rebinding but is not a replacement for egress policy |
| 17 | Backup and restore drill | Operations owner | Encrypted off-host backup restored into a clean stack; ledger, DB and certs verified | **Blocked:** procedure documented in [`PRODUCTION_DEPLOYMENT.md`](../adoption/PRODUCTION_DEPLOYMENT.md), drill not performed |
| 18 | Monitoring and alerting | Operations owner | Ledger verification failures, denied executions, webhook failures and health checks page an operator | **Blocked:** no monitoring stack in repo |
| 19 | Identity lifecycle | Security owner | Short-lived OIDC issuance, automated rotation and certificate revocation exercised | **Blocked:** static tokens/certs are documented; no issuer or CRL |
| 20 | External anchoring proof | Security owner | Independent transparency-log double receives and verifies signed anchors | **Blocked:** HTTP/file anchors tested locally; no external service configured |
| 21 | Independent security review | Security owner | Cryptographic review and penetration test completed with findings resolved or accepted | **Blocked:** self-audit only; see [`FORENSIC_AUDIT_AND_READINESS.md`](../audits/FORENSIC_AUDIT_AND_READINESS.md) |
| 22 | Legal and compliance package | Program owner | Privacy policy, terms, DPA, retention/TTL policy, incident-response exercise | **Blocked:** not present in repository |
| 23 | Browser store submission | Companion maintainer | Store review passed for Chrome and Firefox builds | **Blocked:** unpacked/temporary loading only; no store submission |
| 24 | Release publication | Release maintainer | Git repository, tag, immutable artifact, SBOM/provenance and publication pipeline | **Blocked:** workspace is not a git repository; no tag, SBOM, provenance or publish step |

---

## 3. Release decision rule

- `1.0.0-rc.1` may be shared as a **locally verified release candidate for self-hosted evaluation** when gates 1–12 pass.
- Do **not** call it audited, penetration-tested, prompt-injection-immune, publicly deployed, fully provider-integrated, or a published browser-store product while any gate in section 2 remains open.
- `approval:write` remains outside every Brain and companion scope; any change that grants it is a release-blocking design change.
- Keep all changes uncommitted unless release publication is explicitly authorized.

---

*Guardian-enforced agent governance. Built by David Akpoviroro Oke (MrIridescent), CEO i2sltd.tech.*
