# AEGISCLAW — Pre-Programming Design Document

**Document date:** 2026-11-25
**Product:** AEGISCLAW by I2sltd.tech
**Creator / Programmer:** David Akpoviroro Oke — *MrIridescent (The Creative Renaissance Man)* — CEO i2sltd.tech

> **Authorship note:** This document was written on 2026-11-25 to reconstruct the design rationale that preceded the existing implementation. It is a design record, not a claim that the file existed before the first line of code.

---

## 1. Problem framing

An LLM agent that can call tools is a confused deputy: it receives untrusted input (web pages, documents, chat) and can act with the user's authority. Research on indirect prompt injection (Greshake et al., arXiv:2302.12173, accessed 2026-11-24) showed that embedded content can steer an assistant without the user typing a malicious instruction. AgentDojo (arXiv:2406.13352) and "Defeating Prompt Injections by Design" (arXiv:2503.18813) later formalized evaluation and design patterns for this class of problem.

Design premise: **do not try to make the model trustworthy. Make the authority unforgeable and narrow.**

## 2. Threat model (pre-implementation)

| Threat | Description | Intended countermeasure |
|---|---|---|
| Indirect prompt injection | Untrusted page/document instructs the agent to act | Tool calls require a signed capability; untrusted text is quoted and prefixed; companion has no decision power |
| Confused deputy | Agent uses user authority without informed consent | Approval state in a separate Guardian; Brain cannot approve |
| Capability replay | Reuse an approved capability | Single-use nonce claimed atomically |
| Payload swap | Change args after approval | Capability bound to canonical intent hash |
| Caveat tampering | Relax target/amount/quorum | HMAC chain over caveats; only restriction-only attenuation |
| Credential exfiltration | Persuade agent to reveal provider keys | Provider credentials never enter Brain |
| Approval UI spoofing | Fake "approved" text | Approval is a signed Guardian state, not a message |
| Ledger rewriting / truncation | Hide an action | Hash chain + anchored head |
| Memory poisoning | Inject persistent instructions | Provenance attestation; untrusted memory quarantined |
| SSRF | Reach metadata/internal services | URL validation in provider adapters; egress firewall still required |
| All-scope token theft | Legacy token grants everything | Identity mode rejects it; role tokens are scoped |

## 3. Design principles

1. **Separate authority from execution.** Guardian owns signing, policy, approval state, ledger and provider adapters.
2. **Least privilege by role.** Every route maps to an explicit scope; tokens never carry more.
3. **Single-use, hash-bound capabilities.** A capability is a proposal's authority, exactly once.
4. **Restriction-only attenuation.** A holder can narrow a capability, never widen it.
5. **Deterministic verification.** Canonical bytes, frozen cross-language vectors, replayable traces.
6. **Fail closed in production.** Identity mode requires mTLS + identity binding; no all-scope token; no local mocks.
7. **Evidence over claims.** Tests, vectors and e2e proofs; no formal-audit or immunity language.
8. **Read-only companion.** Trust HUD only.

## 4. Trust-boundary sketch (intended)

```
 [Untrusted web content]  -->  [Brain / chat]  -->  proposal only
                                     |
                                     | scoped Brain token + mTLS
                                     v
                       [Guardian: policy + approval + sign + ledger]
                                     |
                                     | provider adapter (credentials stay here)
                                     v
                              [External provider]

 [Companion extension] -- verify:read --> [Caddy gateway] --> /ledger/verify
                     -- trust:read/chat:write --> Brain HUD/chat (no authority)
```

## 5. Decisions and rejected alternatives

| Decision | Why | Rejected alternative |
|---|---|---|
| HMAC macaroon-style capabilities | Deterministic, no public-key infrastructure in v1 | JWT with embedded claims (harder to bind caveats cleanly) |
| Guardian computes risk | Caller-supplied risk could be downgraded | Trust model's own risk label |
| Brain cannot approve | Prevents self-authorization | Letting a chat command approve |
| `mtls` only identity source | Concrete, checkable peer identity | OIDC — explicitly rejected and rejected at startup |
| Caddy holds companion client cert | Browsers cannot present mTLS client certs | Browser-presented cert (impossible) |
| Local deterministic tools in dev only | Gate path testable offline | Always-on mocks (would falsely report side effects) |
| Invite-only signup by default | Prevent open enrollment | Always-open signup |
| File anchor default | Simple, self-hosted | Public transparency log (not available in scope) |

## 6. Success criteria (measurable)

- Canonical intent vectors identical across Python and TypeScript.
- Payload swap, replay, caveat tampering, ledger rewrite all denied in e2e.
- Brain cannot approve; companion cannot approve/execute/revoke.
- Identity mode fails closed with wrong/no cert and with legacy token.
- Production identity registry contains no deterministic local tools by default.
- Runtime image has no build-time secret placeholders.
- One command runs the whole contract suite.

These criteria are realized in the current `scripts/test-all.mjs`, `test_prod_no_mock.py`, `test_phase7_identity.py`, `test_phase8_companion.py`, and extension boundary checks.

## 7. Assumptions and risks accepted

- Single VPS, single Guardian process; no HA/failover.
- No formal cryptographic review; HMAC construction is straightforward but unaudited.
- Provider revocation is best-effort and toolkit-dependent.
- Local verification used a test-only AI Gateway stub because real billing verification was unavailable.
- No independent external anchoring by default.
- No certificate revocation or short-lived credentials.
- No automatic monitoring/alerting.

## 8. Regulatory / standards alignment considered (not compliance)

- NIST AI RMF 1.0 (https://www.nist.gov/itl/ai-risk-management-framework, accessed 2026-11-24) — risk-management framing, not certification.
- NIST SP 800-207 Zero Trust (https://csrc.nist.gov/pubs/sp/800/207/final) — never trust, always verify; per-request authorization.
- OWASP GenAI LLM Top 10 (https://genai.owasp.org/llm-top-10/, accessed 2026-11-24) — prompt injection and agent risk categories.
- SPIFFE IDs/SVIDs (https://spiffe.io/docs/latest/spiffe-about/overview/, accessed 2026-11-24) — workload identity model mirrored by URI SANs.

No claim of compliance or certification is made.

---

*Guardian-enforced agent governance. Built by David Akpoviroro Oke (MrIridescent), CEO i2sltd.tech.*
