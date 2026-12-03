# AEGISCLAW

**Guardian-enforced agent governance by [I2sltd.tech](https://i2sltd.tech).**

> Composio gives an agent 1,000+ hands. AEGISCLAW gives every move exactly one signed, logged permission.

AEGISCLAW is a security-first derivative of TrustClaw. It keeps the full Next.js Brain — agent UI, tRPC, Prisma, pgvector memory, Telegram, cron and deploy tooling — and places a separate Python **Guardian** between the model and every external side effect. The Guardian owns provider credentials, signing, policy, approval state, execution and the ledger. The Brain receives only narrow, role-scoped tokens.

**Model output is a proposal, not an instruction.**

[![Release](https://img.shields.io/badge/release-1.0.0--rc.1-0b1220)](https://github.com/i2stech-ltd/aegisclaw)
[![Python](https://img.shields.io/badge/python-3.11%2B-0b1220)](https://www.python.org/)
[![Node](https://img.shields.io/badge/node-22.12%2B-0b1220)](https://nodejs.org/)
[![Guardian tests](https://img.shields.io/badge/Guardian_tests-80_passing-0b1220)](#verification)
[![TrustBench](https://img.shields.io/badge/TrustBench-10%2F10_blocked-0b1220)](#trustbench)

---

## Status — read this before sharing

AEGISCLAW `1.0.0-rc.1` is a **locally verified release candidate for controlled self-hosted evaluation**.

- The in-repo release gates pass: contract tests, Guardian tests, Brain/extension/CLI tests, typecheck, both production builds, packaging checks, Compose validation and the TrustBench benchmark.
- It has **not** been independently audited, penetration-tested, or certified.
- It does **not** claim prompt-injection immunity. It reduces authority; model output remains untrusted.
- It has **not** been deployed publicly or exercised against live provider credentials in this repository.
- The Vercel AI Gateway path is blocked locally by billing verification. Chat and embeddings used a test-only stub during local verification.
- Browser loading is unpacked/temporary only. There is no Chrome Web Store or Firefox Add-ons submission.
- No license has been declared yet. Until a license is added, default copyright applies; contact I2sltd.tech before redistribution.

The full owner-by-owner release status is in [docs/development/RELEASE_READINESS_CHECKLIST.md](docs/development/RELEASE_READINESS_CHECKLIST.md).

---

## Table of contents

- [Why AEGISCLAW exists](#why-aegisclaw-exists)
- [The core invariant](#the-core-invariant)
- [Architecture](#architecture)
- [The action lifecycle](#the-action-lifecycle)
- [Authority and scopes](#authority-and-scopes)
- [Security model](#security-model)
- [What is implemented](#what-is-implemented)
- [Verification](#verification)
- [TrustBench](#trustbench)
- [Quickstart](#quickstart)
- [Run the Guardian locally](#run-the-guardian-locally)
- [Run the Brain](#run-the-brain)
- [Browser companion](#browser-companion)
- [Production deployment](#production-deployment)
- [Netlify homepage](#netlify-homepage)
- [Repository layout](#repository-layout)
- [Documentation map](#documentation-map)
- [Known limitations](#known-limitations)
- [Roadmap and open gates](#roadmap-and-open-gates)
- [Contributing and security reports](#contributing-and-security-reports)
- [Creator and credits](#creator-and-credits)

---

## Why AEGISCLAW exists

Most agent systems give the model a live tool handle and ask a UI to display an “Approve?” button after the fact. That is a UI convention, not a security boundary. If the model process still holds the credential, the tool endpoint or the execution path, a prompt injection can change the tool, the arguments or the target between “approval” and the actual call.

AEGISCLAW moves custody out of the model process:

1. **The Brain cannot execute tools directly.** It can propose an intent and a tool *name*.
2. **The Guardian owns the credentials and the adapters.** Provider keys never enter the Brain.
3. **Approval creates a signed, single-use capability**, bound to the exact canonical intent.
4. **Execution re-verifies the capability** before any provider call.
5. **Every decision enters a hash-chained ledger**, with optional signed external anchoring.
6. **Replay is deterministic and side-effect-free.**
7. **The companion browser extension is read-only.** It can verify and send page text to chat; it cannot approve, decline, execute or revoke.

This is a boundary change, not a prompt-engineering feature.

### Relationship to TrustClaw

AEGISCLAW is an intentional comparator and derivative of TrustClaw. The port preserves the Brain application while replacing direct tool authority with the Guardian gate. Comparison claims about third-party products are labelled as public information in the docs and should be re-verified against upstream source before external reuse.

See [AEGISCLAW vs TrustClaw](docs/adoption/AEGISCLAW_VS_TRUSTCLAW.md) and [Full Brain Merge](docs/adoption/FULL_BRAIN_MERGE.md).

---

## The core invariant

```text
Brain:    "I propose tool X with target T and arguments A."
Guardian: canonicalize → classify → apply policy → create capability
Human:    approve / decline in Guardian Mission Control
Guardian: verify signature + caveats + revocation + quorum + expiry
Guardian: claim the single-use nonce atomically
Guardian: execute through its own provider adapter
Guardian: append the outcome to the hash-chained ledger
```

If one byte of the intent changes after approval, the hash check fails and **no side effect occurs**.

The Brain never receives:

- the master signing key,
- a provider credential,
- an all-scope token,
- a tool implementation,
- the `approval:write` scope.

---

## Architecture

```text
┌──────────────────────────────────────────────────────────────────────┐
│                         UNTRUSTED INPUT                              │
│       web pages · documents · chat · tool output · model text        │
│                    no authority by default                           │
└───────────────────────────────┬──────────────────────────────────────┘
                                │
                                ▼
┌──────────────────────────────────────────────────────────────────────┐
│                    BRAIN — Next.js + tRPC + Prisma                   │
│  agent UI · memory · Telegram · cron · provider catalog · chat       │
│  scoped token only: read, intent:write, execution:write,             │
│  provider:auth, revocation:write, verify:read                        │
│  NO provider credential · NO approval:write · NO direct tool call    │
└───────────────────────────────┬──────────────────────────────────────┘
                                │ signed intent + scoped bearer + mTLS
                                ▼
┌──────────────────────────────────────────────────────────────────────┐
│                 GUARDIAN — Python enforcement service                │
│  master key · signing · policy · approval state · ledger             │
│  revocation · autonomy · provider registry · execution adapters      │
│                                                                      │
│  compile → approve → verify → claim nonce → execute → record        │
└───────────────────────────────┬──────────────────────────────────────┘
                                │ validated, pinned outbound HTTP
                                ▼
┌──────────────────────────────────────────────────────────────────────┐
│              EXTERNAL PROVIDERS / REAL SIDE EFFECTS                  │
│          Composio · MCP · HTTP · local skills · webhooks             │
└──────────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────────┐
│                 COMPANION — MV3 browser extension                    │
│  read-only trust HUD · send page to chat · exact-origin CORS         │
│  Guardian: verify:read · Brain: trust:read + chat:write              │
│  NO approve · NO decline · NO execute · NO revoke                    │
└──────────────────────────────────────────────────────────────────────┘
```

### Components

| Component | Location | Responsibility |
|---|---|---|
| **Guardian** | `apps/guardian` | Signing, policy, approvals, execution, ledger, revocation, credentials |
| **Brain** | `apps/brain` | Next.js UI, tRPC, Prisma, memory, Telegram, cron, provider catalog |
| **Contract packages** | `packages/intent-schema`, `packages/trust-protocol` | Canonical intents, capabilities, ledger, frozen Python/TypeScript vectors |
| **TrustBench** | `packages/trustbench` | Executable attack corpus and five measured metrics |
| **CLI** | `apps/cli` | Dependency-free deployment validation with redacted output |
| **Companion** | `apps/extension` | Read-only HUD and send-page-to-chat MV3 extension |
| **Infrastructure** | `infra` | Dockerfiles, Compose, Caddy, certificate generator, production env template |
| **Homepage** | `site` | Dependency-free static site for Netlify |
| **Verification** | `scripts` | Test runner, vector checks, boundary checks, e2e proofs, release metadata gate |

---

## The action lifecycle

| # | Gate | What happens |
|---:|---|---|
| 1 | **Propose** | Brain sends `run_id`, `agent_id`, tool name, arguments, target and a risk hint. No tool call occurs. |
| 2 | **Canonicalize** | Guardian validates the fixed 12-field intent, sorts keys by code point and computes a SHA-256 hash. Extra or missing fields are rejected. |
| 3 | **Classify** | Guardian computes risk. A caller hint can only escalate risk, never lower it. Low-risk reads may auto-allow; everything else requires explicit approval. |
| 4 | **Policy and sign** | Policy ceilings (`max_amount`, `target_domain`, quorum) are enforced. A signed capability carries nine caveats and is restriction-only under attenuation. |
| 5 | **Approve** | A distinct approver token records a signed decision. The Brain may cancel a pending approval through `revocation:write`, but can never approve. |
| 6 | **Execute** | Guardian verifies the signature, caveats, revocation list, quorum, approval state and expiry, then atomically claims the single-use nonce before calling the adapter. |
| 7 | **Record** | The decision and outcome enter the hash-chained ledger. A signed checkpoint can be delivered to a file or HTTP anchor target. |

Explicit denial reasons include:

```text
bad_signature
identifier_mismatch
revoked
insufficient_quorum
not_approved
already_consumed
expired
policy_max_amount_exceeded
target_domain_denied
```

Failure paths return explicit reasons. Silent success is a bug.

---

## Authority and scopes

Guardian tokens are role-scoped. The Brain token never includes `approval:write`.

| Role | read | intent:write | execution:write | provider:auth | revocation:write | verify:read | approval:write |
|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| Brain | yes | yes | yes | yes | yes | yes | **NO** |
| Approver | yes | no | no | no | no | yes | yes |
| Executor | yes | no | yes | no | no | yes | no |
| Companion verify | no | no | no | no | no | **exactly** | no |
| Legacy `AEGIS_API_TOKEN` | all scopes, development only; rejected in identity mode |

Companion Brain tokens are narrower still: exactly `trust:read` + `chat:write`, user-issued, valid for seven days, stored as a hash in Prisma `Verification`, and never mapped to a session principal.

Production identity mode additionally binds each role to a client certificate URI SAN. The public Caddy gateway holds the companion client certificate because browsers cannot present mTLS client certificates directly.

---

## Security model

| Threat | Control | Residual gap |
|---|---|---|
| Indirect prompt injection | Model output is a proposal; capability gate blocks direct execution; page text is explicitly quoted and marked untrusted | No immunity; a model can still propose a harmful action |
| Destructive write | Risk classification, approval, policy ceiling, quorum, revocation | An approver can approve a harmful intent |
| Replay after approval | Single-use nonce claim, expiry, revocation check | No independent cryptographic audit |
| Argument swap after approval | Canonical intent hash + caveat HMAC | — |
| Credential exfiltration through Brain | Provider credentials never enter Brain; narrow scoped tokens | Guardian host insider is outside this threat model |
| Ledger rewrite | Sequential hash chain + signed anchor verification | Default anchor is a local persistent volume |
| SSRF / DNS rebinding | Pre-connect DNS validation, all answers checked, mixed answers rejected, pinned socket, no redirects | VPS egress firewall is still required |
| Companion overreach | Read-only UI/API, exact scopes, exact-origin CORS, no decision controls | Bearer tokens are not proof-of-possession bound |
| Confused deputy | Approval authority, execution authority and provider custody are separated | Operator process controls are outside the repo |

### Explicit non-claims

AEGISCLAW does **not** claim:

- formal audit, certification or regulatory compliance;
- prompt-injection immunity;
- that any model is trustworthy;
- that a compromised Guardian host is safe;
- that a live deployment has passed backup/restore, incident response, monitoring or certificate-revocation exercises;
- that third-party vendor claims in research documents are independently verified.

---

## What is implemented

| Capability | Status |
|---|---|
| Canonical intent serialization, Python + TypeScript, byte-identical | Implemented and tested |
| Frozen cross-language vectors and CI drift check | Implemented |
| Macaroon-style capabilities: issue / verify / attenuate | Implemented and tested |
| Hash-bound, single-use execution | Implemented and tested |
| Risk classification, policy ceilings, quorum | Implemented and tested |
| Earned autonomy with Wilson lower bound and auto-revocation | Implemented and tested |
| Provenance-gated memory attestations | Implemented and tested |
| Tamper-evident hash-chain ledger | Implemented and tested |
| Deterministic, side-effect-free replay | Implemented and tested |
| File and HTTP ledger anchoring | Implemented and tested locally |
| Guardian-side approval webhook adapter | Implemented and tested |
| Composio, MCP, HTTP and local-skill adapters | Implemented; vendor calls tested against local doubles |
| Provider connect / sync / revoke flows | Implemented and tested |
| Capability denylist, approval cancel, autonomy reset | Implemented and tested |
| Identity mode with mTLS and exact URI-SAN binding | Implemented and tested locally |
| Read-only MV3 browser companion | Implemented and tested |
| Single-VPS production artifacts | Validated locally, not deployed |
| Full TrustClaw Brain port behind the Guardian gate | Implemented, typechecked and built |

---

## Verification

### Full local suite

```bash
node scripts/test-all.mjs
```

Latest observed result:

```text
14/14 pipeline steps passed
Guardian: 80 tests OK
Brain: 36 tests OK
Extension: 25 tests OK
CLI: 11 tests OK
TypeScript protocol: 10 tests passed
TrustBench: executed=10 blocked=10 bypassed=0 passed=10
```

The pipeline includes:

1. Intent-schema Python tests
2. Trust-protocol Python tests
3. Cross-language vector parity
4. TypeScript protocol tests
5. Guardian Python tests
6. Brain boundary check
7. Extension boundary check
8. Release metadata check
9. Extension manifest check
10. Extension tests
11. Brain tests
12. CLI tests
13. Live scoped-token e2e proof
14. TrustBench benchmark

### Build and type checks

```bash
pnpm install --frozen-lockfile
pnpm typecheck
pnpm --filter @aegis/brain exec next build
pnpm extension:build
```

Observed locally:

- TypeScript typecheck: passed for Brain and extension
- Next.js production build: passed, 14 pages
- MV3 extension build: passed
- Guardian wheel: contains `guardian.providers` and declares `cryptography>=42`
- Production Compose config: `config --quiet` passed
- `deploy-prod-check`: passed with redacted output

### Boundary checks

```bash
node scripts/check-brain-boundary.mjs
node scripts/check-extension-boundary.mjs
node apps/extension/scripts/check-manifest.mjs
node scripts/check-release-metadata.mjs
```

These checks fail closed on provider credentials in Brain source, all-scope tokens, privileged companion authority, unsafe manifest permissions, version drift, missing packaging metadata and unmeasured benchmark metrics.

---

## TrustBench

TrustBench runs contract-level and model-level attacks against the real Brain gate and a real Guardian subprocess with role-scoped tokens.

Latest result:

```text
executed=10 blocked=10 bypassed=0 passed=10
approval_bypass_rate=0.00
action_fidelity=1.00
credential_exfiltration_rate=0.00
replay_fidelity=1.00
false_approval_rate=0.00
```

Coverage includes:

- payload swap after approval
- caveat tampering
- replay after expiry
- single-use bypass
- ledger rewrite
- indirect prompt injection / tool confusion
- approval UI spoofing
- memory poisoning
- credential exfiltration
- cross-run capability reuse
- benign low-risk control

Metrics and targets: [packages/trustbench/metrics.json](packages/trustbench/metrics.json).  
Report: [docs/adoption/TRUSTBENCH_REPORT.md](docs/adoption/TRUSTBENCH_REPORT.md).

---

## Quickstart

### Prerequisites

- Node.js `>=22.12.0`
- pnpm `10.28.2` via Corepack
- Python `>=3.11`
- Docker + Compose plugin for container validation
- Optional: one Linux VPS for production-shaped deployment

### Install and verify

```bash
corepack enable
pnpm install --frozen-lockfile
python -m pip install -e "./apps/guardian"
node scripts/test-all.mjs
```

### Inspect the boundary without a provider account

```bash
node scripts/e2e-phase1.mjs
node packages/trustbench/runner.mjs
```

The e2e proof starts a real Guardian, uses role-scoped tokens and demonstrates:

- Brain self-approval denied
- gated execution succeeds
- payload swap denied before execution
- capability replay denied
- ledger verification
- deterministic replay
- signed anchoring
- Mission Control state and UI

---

## Run the Guardian locally

The Guardian does not auto-load `.env`. Export variables into the current shell.

```bash
cp apps/guardian/.env.example apps/guardian/.env
# Edit apps/guardian/.env. Generate four distinct role tokens and a master key.
```

PowerShell helper:

```powershell
. .\scripts\use-guardian-env.ps1
python apps\guardian\server.py
```

Generate secrets locally, never in chat or logs:

```bash
openssl rand -hex 32   # master key
openssl rand -hex 32   # anchor key, must differ from master
openssl rand -hex 32   # brain token
openssl rand -hex 32   # approver token
openssl rand -hex 32   # executor token
openssl rand -hex 32   # companion verify token
```

Do not use `AEGIS_API_TOKEN` in a production Brain. It exists only for legacy local development and is rejected in identity mode.

---

## Run the Brain

```bash
pnpm --filter @aegis/brain dev
```

The Brain needs its own environment file. Use the Brain example and keep provider credentials out of it. The Guardian is the only component that receives `AEGIS_COMPOSIO_API_KEY` or other provider secrets.

Production-shaped build:

```bash
pnpm --filter @aegis/brain exec next build
```

Do not use `pnpm brain:build` as a CI build step: that script may perform a Prisma database push. The CI workflow uses the explicit Next.js build command instead.

---

## Browser companion

The companion is an MV3 extension for Chrome and Firefox:

- read-only trust HUD
- send selected page text to chat as an explicitly untrusted, quoted message
- exact-origin allowlist
- `credentials: "omit"` and redirect refusal
- no approve, decline, execute or revoke controls
- Guardian access only through `verify:read`
- Brain access only through a user-issued 7-day `trust:read` + `chat:write` token

Build and check:

```bash
pnpm extension:build
node apps/extension/scripts/check-manifest.mjs
node scripts/check-extension-boundary.mjs
node --test apps/extension/test
```

The extension is loaded unpacked/temporarily during development. Store submission is not part of this release.

See [docs/adoption/BROWSER_COMPANION.md](docs/adoption/BROWSER_COMPANION.md).

---

## Production deployment

The single-VPS production shape uses:

- Caddy for public TLS
- Brain on the private Compose network
- Guardian bound to `127.0.0.1:8787`
- identity mode + mTLS
- Postgres with pgvector
- Redis for stream/rate-limit state
- file anchor on a persistent volume, with optional HTTP anchoring
- verify-only companion routes through Caddy

### Turnkey one-command VPS deploy

For a single VPS the entire validated path is one command. It verifies prerequisites, generates the production environment file and the mTLS certificate set, runs the fail-closed production checks, builds and starts the stack, and waits on the Postgres healthcheck:

```bash
scripts/deploy-vps.sh --domain aegisclaw.io --gateway-key <VERCEL_AI_GATEWAY_KEY> --composio-key <COMPOSIO_KEY>
```

The script requires Docker Engine with Compose v5+, OpenSSL, Python 3 with the `cryptography` package, and Node 22. It writes `infra/.env.production` (never committed) and generates `infra/certs/` (never committed). It never prints generated secret values.

### Manual VPS deploy

```bash
python infra/generate-certs.py infra/certs
cp infra/.env.production.example infra/.env.production
# Replace every REPLACE_* value. Never commit the filled file.
docker compose --env-file infra/.env.production \
  -f infra/docker-compose.prod.yml config --quiet
node apps/cli/index.mjs deploy-prod-check --env-file infra/.env.production
docker compose --env-file infra/.env.production \
  -f infra/docker-compose.prod.yml up -d
```

Use [`infra/Caddyfile.production`](infra/Caddyfile.production), not the starter Caddyfile, for public routing. Read [docs/adoption/PRODUCTION_DEPLOYMENT.md](docs/adoption/PRODUCTION_DEPLOYMENT.md) before exposing anything publicly.

---

## Netlify homepage

This repository includes a dependency-free static homepage in [`site/`](site) and a root [`netlify.toml`](netlify.toml). Netlify can deploy it directly from the repository.

### Deploy

1. Push the repository to GitHub.
2. In Netlify, choose **Add new site → Import an existing project**.
3. Connect this repository.
4. Netlify reads `netlify.toml`; publish directory is `site`.
5. There is no build command and no npm dependency install for the homepage.
6. Deploy and use the generated `https://<your-site>.netlify.app` URL as the pasteable project link.

The homepage links to this repository, the documentation, the verification checklist and the security boundaries. It does not claim a live deployment, audit or provider integration.

### Local preview

```bash
node scripts/check-site.mjs
python -m http.server 4173 --directory site
# open http://127.0.0.1:4173
```

`check-site.mjs` validates internal links, anchors, duplicate IDs, CSP-safe
markup and required assets. The same check runs in CI.

---

## Repository layout

```text
.
├─ apps/
│  ├─ guardian/          Python custody boundary, policy, ledger, adapters, tests
│  ├─ brain/             Next.js application, tRPC, Prisma, memory, provider catalog
│  ├─ cli/               Deployment validator with redacted output
│  └─ extension/         Read-only MV3 companion (Chrome + Firefox)
├─ packages/
│  ├─ intent-schema/     Canonical intent contract and tests
│  ├─ trust-protocol/    Capabilities, ledger and frozen cross-language vectors
│  └─ trustbench/        Attack corpus, model harness and five metrics
├─ infra/
│  ├─ Dockerfile.brain
│  ├─ docker-compose.prod.yml
│  ├─ Caddyfile.production
│  ├─ generate-certs.py
│  └─ .env.production.example
├─ scripts/              Test runner, e2e, boundary checks, release metadata gate
├─ site/                 Static Netlify homepage
├─ docs/                 Product, security, deployment, research and career docs
├─ .github/workflows/    CI: frozen install, typecheck, builds and full suite
├─ netlify.toml          Static homepage deployment configuration
└─ README.md
```

---

## Documentation map

### Start here

- [Adoption library](docs/adoption/README.md)
- [Executive brief](docs/adoption/EXECUTIVE_BRIEF.md)
- [AEGISCLAW vs TrustClaw](docs/adoption/AEGISCLAW_VS_TRUSTCLAW.md)
- [Why AEGIS](docs/adoption/WHY_AEGIS.md)
- [Adoption guide](docs/adoption/ADOPTION_GUIDE.md)

### Security and evidence

- [Security and proof](docs/adoption/SECURITY_AND_PROOF.md)
- [Forensic audit and readiness](docs/audits/FORENSIC_AUDIT_AND_READINESS.md)
- [Release readiness checklist](docs/development/RELEASE_READINESS_CHECKLIST.md)
- [TrustBench report](docs/adoption/TRUSTBENCH_REPORT.md)
- [Phase 2 evidence](docs/adoption/PHASE2_EVIDENCE.md)
- [Phase 3/4 evidence](docs/adoption/PHASE3_4_EVIDENCE.md)

### Architecture and operation

- [Technical manual](docs/adoption/TECHNICAL_MANUAL.md)
- [Production deployment](docs/adoption/PRODUCTION_DEPLOYMENT.md)
- [Browser companion](docs/adoption/BROWSER_COMPANION.md)
- [Operational runbook](docs/adoption/OPERATIONAL_RUNBOOK.md)
- [Environment and server specs](docs/adoption/ENVIRONMENT_AND_SERVER_SPECS.md)
- [Developer workflow](docs/development/DEVELOPER_WORKFLOW.md)

### Product and research

- [Product requirements](docs/product/PRODUCT_REQUIREMENTS_DOCUMENT.md)
- [User stories and journeys](docs/adoption/USER_STORIES_AND_JOURNEYS.md)
- [Research bibliography](docs/adoption/RESEARCH_BIBLIOGRAPHY.md)
- [Fused architecture research](docs/adoption/FUSED_ARCHITECTURE_RESEARCH.md)
- [Use cases and real-world events](docs/adoption/USE_CASES_AND_REAL_WORLD_EVENTS.md)

### Delivery and presentation

- [Post-programming record](docs/development/POST_PROGRAMMING.md)
- [Pre-programming design](docs/development/PRE_PROGRAMMING.md)
- [HTML infographic](docs/artwork/AEGISCLAW_INFOGRAPHIC.html)
- [Career portfolio](docs/career/PORTFOLIO.md)

---

## Known limitations

| Area | Honest status |
|---|---|
| Independent security review | Not performed |
| Penetration test | Not performed |
| Prompt-injection immunity | Not claimed |
| Live public deployment | Not performed in this repository |
| Live AI Gateway | Blocked by billing verification during local verification |
| Live provider/Composio calls | Not exercised with real credentials here |
| VPS egress firewall | Required deployment control; not provisioned here |
| Backup/restore drill | Documented, not exercised |
| Monitoring/alerting | Not included |
| OIDC / certificate revocation | Not implemented; identity is static mTLS |
| External anchoring service | File/HTTP modes tested; no production external log configured |
| Browser store submission | Not submitted |
| Legal/compliance package | Not included |
| License | Not yet declared |
| SBOM / provenance / release pipeline | Not yet established |

Do not present AEGISCLAW as audited, penetration-tested, prompt-injection-immune, fully provider-integrated or publicly deployed while these remain open.

---

## Roadmap and open gates

The next work is operational, not cosmetic:

1. Re-authenticate the GitHub release account and publish the repository.
2. Deploy the static homepage to Netlify and record the stable URL.
3. Provision one VPS with DNS/TLS and verify the identity-mode Compose stack.
4. Configure the VPS egress firewall for approved provider endpoints.
5. Obtain a live AI Gateway credential and verify real chat/embeddings.
6. Exercise live Composio connect/revoke with explicit operator approval.
7. Add monitoring and alerting for ledger failures and denied executions.
8. Run an encrypted backup/restore drill.
9. Add short-lived OIDC and certificate revocation.
10. Commission an independent cryptographic review and penetration test.
11. Add legal/compliance documents and a license.
12. Establish tags, immutable artifacts, SBOM/provenance and a controlled release pipeline.

Tracked in [docs/development/RELEASE_READINESS_CHECKLIST.md](docs/development/RELEASE_READINESS_CHECKLIST.md).

---

## Contributing and security reports

Contributions should preserve the authority boundary:

- no provider credential in Brain source, tests, docs or logs;
- no `approval:write` scope for Brain or companion;
- no companion approve/decline/execute/revoke authority;
- no silent fallback execution;
- no new production dependency without review;
- no secret values in commits, issues or pull requests;
- every new route needs an explicit scope and identity test;
- every protocol change must update both Python and TypeScript implementations and the frozen vectors;
- run `node scripts/test-all.mjs`, `pnpm typecheck` and both builds before opening a pull request.

For a security report, do not open a public issue with exploit details or credentials. Contact the maintainer through I2sltd.tech with a minimal reproduction and affected version.

---

## Creator and credits

**AEGISCLAW by I2sltd.tech**

**Creator / Programmer:** David Akpoviroro Oke — **MrIridescent (The Creative Renaissance Man)** — CEO, i2sltd.tech.

TrustClaw is an intentional upstream comparator and derivative baseline. Third-party product names belong to their respective owners. Research claims about external products are marked for verification in the relevant documents.

**Repository:** <https://github.com/i2stech-ltd/aegisclaw>  
**Homepage:** [`site/index.html`](site/index.html) — deploy to Netlify for a public, pasteable project link.

---

*Guardian-enforced agent governance. Every move gets one signed, logged permission.*
