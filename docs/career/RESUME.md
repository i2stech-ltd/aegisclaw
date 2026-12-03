# David Akpoviroro Oke — Resume Draft

**Document date:** 2026-11-25
** branding:** MrIridescent (The Creative Renaissance Man) · CEO i2sltd.tech
**Project:** AEGISCLAW by I2sltd.tech

> **Before sending:** replace every `[bracketed placeholder]` with verified personal information. Do not submit this draft with placeholders. No employers, dates of employment, degrees, certifications or contact details have been invented.

---

## [Full legal name] — [Target job title]

[City, Country] · [email] · [phone] · [LinkedIn URL] · [GitHub URL] · [Portfolio URL]

---

### Summary

Security-minded full-stack engineer and product builder focused on AI agent governance: separating authority from execution so that conversational systems cannot approve, sign or exfiltrate on their own. Creator of AEGISCLAW, a Guardian-enforced agent platform with single-use hash-bound capabilities, a verifiable ledger, identity-bound mTLS, and a read-only browser companion. Comfortable across TypeScript/Next.js and Python systems programming, with an evidence-first documentation habit.

---

### Selected project — AEGISCLAW by I2sltd.tech

**Role:** Creator / Programmer / CEO, i2sltd.tech · [start date] – present

- Designed and implemented a split authority model: Guardian owns signing keys, provider credentials, policy, approval state, execution and ledger; Brain holds only a scoped role token.
- Built HMAC-SHA256 macaroon-style capabilities with restriction-only attenuation and atomic single-use nonce enforcement in both Python and TypeScript, verified by frozen cross-language vectors.
- Implemented risk classification, policy ceilings, earned autonomy via Wilson lower bound, and revocation of capabilities, approvals, autonomy and connections.
- Added identity mode: mTLS + SPIFFE-style identity binding, no all-scope tokens, `oidc` rejected fail-closed, companion token limited to `verify:read`.
- Built an MV3 Chrome/Firefox read-only companion with secret redaction, exact origin allowlists and no decision authority — 25 tests plus manifest and boundary gates.
- Delivered a single-VPS production-shaped stack (Postgres pgvector, Redis, multi-stage Next.js image, Caddy verify-only gateway) and a redacted deploy validator.
- **Verification:** 80 Guardian tests OK; 14-step pipeline green; 25 extension tests; 11 CLI tests; 10/10 TrustBench attack cases blocked and all five metrics passing; typecheck and both builds green; Docker build and both compose configs validated; secret scan clean.
- **Forensic fix:** identified that deterministic local mock tools were always registered and gated them off by default in production identity mode with a dedicated guard test.
- Documented honest limits: no formal audit, no prompt-injection immunity, no public deployment, no live vendor credentials; test-only AI gateway stub where billing was unavailable.

---

### Skills (derived from technologies actually present in the project)

- **Languages / runtimes:** TypeScript, JavaScript, Python 3.11, Node.js 22
- **Frameworks / data:** Next.js 15, tRPC, React, Prisma, PostgreSQL + pgvector, Redis, Zod, Better Auth, Tailwind CSS, shadcn/ui
- **Security:** HMAC capabilities, canonicalization, hash-chain ledgers, mTLS/X.509, SPIFFE-style identity, CORS allowlists, least-privilege scopes, secret redaction
- **Tooling:** pnpm, Docker + Compose, Caddy, Node test runner, Python unittest, MV3 browser extension APIs
- **Practices:** threat modeling, evidence-backed documentation, reproducible verification pipelines, honest limitation reporting

---

### Other materials

- Technical manual: `docs/adoption/TECHNICAL_MANUAL.md`
- PRD: `docs/product/PRODUCT_REQUIREMENTS_DOCUMENT.md`
- Research bibliography: `docs/adoption/RESEARCH_BIBLIOGRAPHY.md`
- Operational runbook: `docs/adoption/OPERATIONAL_RUNBOOK.md`
- Portfolio case study: `docs/career/PORTFOLIO.md`

---

### [Work experience]

- [Employer / role / dates — supply verified facts only]
- [Employer / role / dates — supply verified facts only]

### [Education]

- [Degree / institution / year]

### [Certifications]

- [Certification / issuer / year]

---

*Guardian-enforced agent governance. Built by David Akpoviroro Oke (MrIridescent), CEO i2sltd.tech.*
