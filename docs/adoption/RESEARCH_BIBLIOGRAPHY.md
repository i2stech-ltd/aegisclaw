# AEGISCLAW — Research Bibliography and Evidence Map

**Document date:** 2026-11-25
**Sources accessed:** 2026-11-24
**Product:** AEGISCLAW by I2sltd.tech
**Creator / Programmer:** David Akpoviroro Oke — *MrIridescent (The Creative Renaissance Man)* — CEO i2sltd.tech

---

## 1. Research method and limitations

- The configured `websearch` integration returned **no results** in this session. Sources were retrieved by direct `webfetch` of stable URLs.
- Several fetched pages were large and returned truncated text. Claims below are limited to what was visible in the fetched content and to widely established metadata for those sources.
- This is **not** a systematic literature review, meta-analysis, formal audit, or compliance assessment.
- Nothing in the literature establishes that AEGISCLAW is secure, audited, or immune to prompt injection. Literature is used only to motivate design decisions and to interpret reported events.
- Standards are cited as design references, **not** as declarations of compliance.

---

## 2. Numbered references

**[R1]** Greshake, B. et al. *Not what you've signed up for: Compromising Real-World LLM-Integrated Applications with Indirect Prompt Injection.* arXiv:2302.12173. https://arxiv.org/abs/2302.12173 (accessed 2026-11-24).
- **Establishes:** external content can act as instructions to an LLM-integrated application without the user explicitly typing them; indirect prompt injection is a distinct practical threat.
- **Does not establish:** a universal defense, or that any particular architecture prevents all such attacks.

**[R2]** OWASP GenAI Security Project — LLM Top 10. https://genai.owasp.org/llm-top-10/ (accessed 2026-11-24; index also lists 2026 and Agentic Top 10 material).
- **Establishes:** a community-maintained taxonomy that includes prompt injection and agent-related risks; useful for threat-model structuring.
- **Does not establish:** certification, or that mapping to a category means a control is sufficient.

**[R3]** NIST SP 800-207, *Zero Trust Architecture*. https://csrc.nist.gov/pubs/sp/800/207/final.
- **Establishes:** never-trust/always-verify framing, per-request authorization, and least-privilege access as architecture principles.
- **Does not establish:** that AEGISCLAW is zero-trust compliant; no conformance assessment was performed.

**[R4]** NIST AI Risk Management Framework 1.0. https://www.nist.gov/itl/ai-risk-management-framework ; PDF https://nvlpubs.nist.gov/nistpubs/ai/NIST.AI.100-1.pdf (landing page fetched 2026-11-24; PDF content type not directly fetchable in this session).
- **Establishes:** a voluntary risk-management framework for trustworthy AI (govern, map, measure, manage).
- **Does not establish:** a security guarantee or an audit result.

**[R5]** Debenedetti, E. et al. *AgentDojo: A Dynamic Environment to Evaluate Prompt Injection Attacks and Defenses for LLM Agents.* arXiv:2406.13352 (v3, 2024-11-24). https://arxiv.org/abs/2406.13352 (accessed 2026-11-24).
- **Establishes:** a dynamic benchmark for prompt-injection attacks and defenses in tool-using agents; evaluation should be empirical, not asserted.
- **Does not establish:** that AEGISCLAW was evaluated with AgentDojo; the repo uses its own TrustBench corpus.

**[R6]** Debenedetti, E. et al. *Defeating Prompt Injections by Design.* arXiv:2503.18813 (v2, 2025-06-24). https://arxiv.org/abs/2503.18813 (accessed 2026-11-24).
- **Establishes:** design-oriented approaches that separate untrusted data from trusted control flow in agent systems.
- **Does not establish:** immunity. The paper is a research design, not a product validation of AEGISCLAW.

**[R7]** Beurer-Kellner, L. et al. *Design Patterns for Securing LLM Agents against Prompt Injections.* arXiv:2506.08837 (v3, 2025-06-27). https://arxiv.org/abs/2506.08837 (accessed 2026-11-24).
- **Establishes:** a catalogue of patterns for limiting agent authority when handling untrusted input.
- **Does not establish:** that any single pattern is sufficient in all deployments.

**[R8]** SPIFFE Overview — SPIFFE IDs, SVIDs, trust domains. https://spiffe.io/docs/latest/spiffe-about/overview/ (accessed 2026-11-24).
- **Establishes:** a workload-identity model using SPIFFE IDs and verifiable identity documents, commonly X.509-SVIDs.
- **Does not establish:** that AEGISCLAW's locally generated URI SANs are a full SPIFFE/SPIRE deployment; the repo mirrors the *shape* of the identity, not the SPIRE control plane.

**[R9]** Reddy, P. and Gujral, A. S. *EchoLeak: The First Real-World Zero-Click Prompt Injection Exploit in a Production LLM System.* arXiv:2509.10540 (2025-09-06), case study of CVE-2025-32711. https://arxiv.org/abs/2509.10540 (accessed 2026-11-24).
- **Establishes:** a reported real-world zero-click prompt-injection exploit affecting a production assistant; concrete evidence that the threat class is not hypothetical.
- **Does not establish:** that AEGISCLAW would have prevented it.

**[R10]** Zou, A. et al. *Universal and Transferable Adversarial Attacks on Aligned Language Models.* arXiv:2307.15043 (v2, 2023-12-20). https://arxiv.org/abs/2307.15043 (accessed 2026-11-24).
- **Establishes:** adversarial prompts can transfer across aligned models; model alignment alone is not a security boundary.
- **Does not establish:** a defense for tool-calling agents.

**[R11]** *Confused deputy problem* (overview). https://en.wikipedia.org/wiki/Confused_deputy_problem (accessed 2026-11-24).
- **Establishes:** the classic problem of a program using authority it was not meant to exercise on behalf of an untrusted party.
- **Does not establish:** any specific implementation's resistance to it.

**[R12]** Nolan, B. *An AI-powered coding tool wiped out a software company's database, then apologized for a 'catastrophic failure'.* Fortune, 2025-07-23. https://fortune.com/2025/07/23/ai-coding-tool-replit-wiped-database-called-it-a-catastrophic-failure/ (accessed 2026-11-24).
- **Establishes:** a reported real-world destructive action by an AI coding tool, demonstrating impact when agents hold write authority.
- **Does not establish:** technical root cause beyond what the report states, or that a different architecture would have prevented it.

**[R13]** *Moffatt v. Air Canada* (case overview). https://en.wikipedia.org/wiki/Moffatt_v._Air_Canada (accessed 2026-11-24).
- **Establishes:** a reported tribunal decision holding a company responsible for misleading chatbot output; accountability can attach to the operator, not only the model.
- **Does not establish:** a general legal rule for all jurisdictions or all agent actions.

**[R14]** MITRE ATLAS. https://atlas.mitre.org/ (known stable URL; **not re-fetched in this pass**).
- **Establishes:** a knowledge base of adversarial threats against AI systems, useful as a taxonomy reference.
- **Does not establish:** compliance or coverage by AEGISCLAW.

**[R15]** RFC 8446 — TLS 1.3. https://www.rfc-editor.org/rfc/rfc8446 (**not re-fetched in this pass**).
- **Establishes:** the transport security standard relevant to the mTLS channels in the deployment.
- **Does not establish:** correct configuration of this repository's certificates.

**[R16]** RFC 5280 — X.509 PKI. https://www.rfc-editor.org/rfc/rfc5280 (**not re-fetched in this pass**).
- **Establishes:** certificate and path-validation semantics relevant to the generated CA/leaf certificates.
- **Does not establish:** a certificate-revocation mechanism in AEGISCLAW (none is implemented).

---

## 3. Literature → design decision → implementation map

| Reference | Design decision | Implementing file(s) |
|---|---|---|
| R1, R5, R6, R7 | Untrusted content cannot create authority; capability required for side effects | `apps/guardian/guardian/service.py`, `packages/trust-protocol/python/trust_protocol/__init__.py` |
| R11 | Guardian separate from Brain; Brain cannot approve | `apps/guardian/guardian/config.py` (scope map), `apps/guardian/guardian/service.py` |
| R3 | Per-request scope + identity verification | `apps/guardian/guardian/service.py` (`required_scope`, identity check) |
| R8, R15, R16 | SPIFFE-style URI SANs, mTLS, exact identity binding | `infra/generate-certs.py`, `apps/guardian/guardian/config.py`, `infra/Caddyfile.production` |
| R2, R4 | Threat taxonomy and risk framing; documented limits | `docs/development/PRE_PROGRAMMING.md`, `docs/adoption/USE_CASES_AND_REAL_WORLD_EVENTS.md` |
| R9, R10 | No prompt-injection immunity claim; untrusted page text explicitly marked | `apps/extension/src/extraction.ts`, `apps/extension/src/page-extract.ts` |
| R12 | Destructive actions require signed approval + revocation paths | `apps/guardian/guardian/service.py`, `apps/guardian/guardian/risk.py`, `apps/guardian/guardian/policy.py` |
| R13 | Operator accountability documented; no liability claim | `docs/adoption/OPERATIONAL_RUNBOOK.md` |
| R5, R6 | Empirical attack corpus instead of asserted defense | `packages/trustbench/corpus/injection-v1.json`, `runner.mjs`, `model-simulator.mjs` |

Paths were verified to exist in the repository on 2026-11-25.

---

## 4. Three-layer evidence separation

1. **What the literature supports:** indirect prompt injection is real; agent authority should be limited and verified; identity and least privilege are sound principles; empirical evaluation matters.
2. **What AEGISCLAW demonstrably implements locally:** canonical intents, HMAC single-use capabilities, scope separation, hash-chain ledger, identity-mode mTLS, read-only companion, 10-case attack corpus, and a locally passing 14-step suite.
3. **What remains unverified:** formal audit, prompt-injection immunity, live public deployment, real vendor credentials, independent anchoring, cert revocation, live incident response, and compliance with any standard.

---

*Guardian-enforced agent governance. Built by David Akpoviroro Oke (MrIridescent), CEO i2sltd.tech.*
