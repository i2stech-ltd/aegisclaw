# AEGISCLAW — Developer Portfolio Case Study

**Document date:** 2026-11-25
**Product:** AEGISCLAW by I2sltd.tech
**Creator / Programmer:** David Akpoviroro Oke — *MrIridescent (The Creative Renaissance Man)* — CEO i2sltd.tech
**Status:** Locally verified project; not publicly deployed.

---

## Hero

**AEGISCLAW — Guardian-enforced agent governance.**

An agent can be convincing and still be wrong. AEGISCLAW treats model output as a proposal, not an instruction: a separate Guardian process owns signing, policy, approval state, execution, the ledger and provider credentials. The conversational Brain holds a scoped token and nothing more.

*Built by David Akpoviroro Oke (MrIridescent), CEO i2sltd.tech.*

---

## The problem I set out to solve

Indirect prompt injection (Greshake et al., arXiv:2302.12173, accessed 2026-11-24) showed that content an agent reads can become instructions. AgentDojo (arXiv:2406.13352) and follow-up design work (arXiv:2503.18813, arXiv:2506.08837) formalized the evaluation and architectural patterns. Reported incidents — EchoLeak/CVE-2025-32711 (arXiv:2509.10540) and an AI coding tool deleting a production database (Fortune, 2025-07-23) — show the impact is not theoretical.

My premise: **don't trust the model to behave; make authority unforgeable and narrow.**

---

## What I built (featured work)

### 1. Capability protocol — `packages/trust-protocol`
- Macaroon-style HMAC-SHA256 capabilities bound to a canonical intent hash with nine caveats.
- Restriction-only attenuation (`target_domain`, `max_amount`, `require_quorum`).
- Single-use enforcement via atomic nonce claim; hash-chained ledger with failure reason codes.
- Implemented twice (Python + TypeScript) with frozen cross-language vectors.

### 2. Guardian authority — `apps/guardian`
- Compile → approve → execute gate with risk classification, policy ceilings, earned autonomy (Wilson lower bound), revocations, connection custody, anchoring, attestations and replay.
- Scope map where the Brain token never has `approval:write`; companion token has exactly `verify:read`.
- Identity mode binds bearer tokens to SPIFFE-style mTLS client identities and rejects legacy all-scope tokens.
- **Production honesty fix:** deterministic local tools are now off by default in identity mode, guarded by `test_prod_no_mock.py`, so a deployment cannot report success for work that never left the process.

### 3. Read-only browser companion — `apps/extension`
- MV3 Chrome/Firefox extension: ledger HUD, pending decisions, send-page-to-chat.
- Secret harvesting/redaction, untrusted-data prefixing and quoted lines, exact origin allowlist, no approval/execution/revocation endpoints.
- No new npm/Python dependencies; 25 tests plus manifest and boundary gates.

### 4. Deployment and identity — `infra`
- Single-VPS identity stack: Postgres pgvector, Redis, Guardian, multi-stage Next.js image, Caddy.
- Verify-only public Guardian routes; Mission Control reachable only via SSH tunnel with approver cert.
- Cert generator with 825-day validity and SPIFFE URI SANs; runtime image verified to contain no build-time secret placeholders.

### 5. Executable evidence — `packages/trustbench` + `scripts/test-all.mjs`
- 10-case injection corpus covering payload swap, caveat tampering, expiry replay, single-use bypass, ledger rewrite, tool confusion, fake approval UI, memory poisoning, credential exfiltration and cross-run reuse.
- One command runs 13 verification steps.

---

## Verification evidence (observed 2026-11-24/25)

| Check | Result |
|---|---|
| `node scripts/test-all.mjs` | All 13 steps passed |
| Guardian unit suite | 80 tests OK |
| Extension | 25 tests + manifest/boundary gates passed |
| CLI | 11 tests passed |
| Protocol tests | 14+14 Python, 6+4 TS, cross-language vectors OK |
| Scoped e2e | ALL CHECKS PASSED |
| TrustBench | 10/10 blocked, bypass 0.00, fidelity 1.00 |
| Docker build | Succeeded; Next.js 15.5.29, 14/14 static pages |
| Runtime image env | Only base Node vars — no secret placeholders |
| Compose configs | Both validated with exit 0 |
| deploy-prod-check | PASS, redacted plan only |
| Secret scan | Clean |

---

## What I deliberately did NOT claim

- No formal audit, certification, penetration test or prompt-injection immunity.
- No live public deployment, paying customers or browser-store submission.
- No claim of being the only product with these properties.
- Real Vercel AI Gateway was unavailable locally (billing verification), so chat/embeddings used a **test-only** local stub. I say so explicitly.
- Default anchoring is a local volume, not independent external anchoring.
- Certificate revocation, short-lived OIDC and automatic alerting remain future work.

---

## Technology stack

TypeScript, Next.js 15, tRPC, Prisma/PostgreSQL pgvector, Redis, Better Auth, Zod, Tailwind/shadcn, Node test runner, Python 3.11 stdlib, SQLite, HMAC/hash chains, Docker, Caddy, mTLS/X.509, MV3 browser APIs, GitHub-flavored Markdown documentation.

---

## Call to action

Interested in security-first agent architecture, least-privilege tool execution or verifiable AI systems? Reach out at [email] · [LinkedIn URL] · [GitHub URL] · [portfolio URL].

*Replace bracketed placeholders with real contact details before publishing.*
