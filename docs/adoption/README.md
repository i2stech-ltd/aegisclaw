# AEGIS Adoption Library

Evidence-backed documents explaining **why AEGISCLAW — a Composio-based fork of TrustClaw — is a different category from TrustClaw, OpenClaw-style assistants, and conventional agent frameworks** — and where to adopt it first.

> Editorial rule used throughout: claims about TrustClaw and AEGIS are derived from source and tests in this workspace. Claims about products we did not audit are labelled **[PUBLIC INFO — VERIFY]** and describe general architecture, not specific defects.

## Read by role

| You are… | Start here | Then |
|---|---|---|
| Decision maker / investor | [AEGISCLAW_VS_TRUSTCLAW.md](AEGISCLAW_VS_TRUSTCLAW.md) | [EXECUTIVE_BRIEF.md](EXECUTIVE_BRIEF.md) |
| Sales / product marketing | [AEGISCLAW_VS_TRUSTCLAW.md](AEGISCLAW_VS_TRUSTCLAW.md) | [FAQ_OBJECTIONS.md](FAQ_OBJECTIONS.md) |
| CTO / platform lead | [WHY_AEGIS.md](WHY_AEGIS.md) | [COMPETITIVE_ANALYSIS.md](COMPETITIVE_ANALYSIS.md) |
| Engineer evaluating the tech | [SECURITY_AND_PROOF.md](SECURITY_AND_PROOF.md) | [ADOPTION_GUIDE.md](ADOPTION_GUIDE.md) |
| Compliance / risk | [SECURITY_AND_PROOF.md](SECURITY_AND_PROOF.md) §2–3 | [USE_CASES.md](USE_CASES.md) |

## Documents

| File | Purpose |
|---|---|
| `AEGISCLAW_VS_TRUSTCLAW.md` | Shareable fork story and 10 core differentiators vs TrustClaw |
| `EXECUTIVE_BRIEF.md` | One-page case for adoption |
| `WHY_AEGIS.md` | Flagship argument: the structural flaw, our architecture, the proof, the urgency |
| `COMPETITIVE_ANALYSIS.md` | Scored matrix vs TrustClaw (audited), OpenClaw-style assistants and other categories |
| `USE_CASES.md` | Ten concrete deployments with before/after flows and value |
| `ADOPTION_GUIDE.md` | Five-minute start, 30-minute pilot, production rollout and migrations |
| `SECURITY_AND_PROOF.md` | Threat model, what the tests prove, and honest gaps |
| `PHASE2_EVIDENCE.md` | Phase 2 custody-boundary features mapped to commands and observed results |
| `PHASE3_4_EVIDENCE.md` | Current Mission Control, replay, anchoring and deployment proof |
| `FULL_BRAIN_MERGE.md` | Full TrustClaw Next.js app port and credential-boundary change |
| `TRUSTBENCH_REPORT.md` | Reproducible attack metrics generated from the CI runner |
| `COMPETITIVE_LANDSCAPE_2026.md` | Current landscape and evidence-backed positioning limits |
| `FUSED_ARCHITECTURE_RESEARCH.md` | Four-plane research roadmap: claim ledger, current-vs-proposed gaps, threat traceability and gated plan |
| `LIVE_DEPLOYMENT_ROADMAP.md` | What can be proven locally today vs what needs infrastructure |
| `PRODUCTION_DEPLOYMENT.md` | Single-VPS identity-mode deployment with mTLS and the companion gateway |
| `BROWSER_COMPANION.md` | Read-only Chrome/Firefox HUD, send-page-to-chat and threat model |
| `FAQ_OBJECTIONS.md` | Honest answers to the hard questions |
| `TECHNICAL_MANUAL.md` | Simplified step-by-step operator/developer manual |
| `USER_STORIES_AND_JOURNEYS.md` | 12 stories and 8 end-to-end journeys with authority mapping |
| `ENVIRONMENT_AND_SERVER_SPECS.md` | Hardware/server sizing, ports, cert inventory and env names |
| `OPERATIONAL_RUNBOOK.md` | Boot, bootstrap, approvals, anchoring, revocation, rotation, incidents |
| `RESEARCH_BIBLIOGRAPHY.md` | Deep research, numbered citations and literature→code evidence map |
| `USE_CASES_AND_REAL_WORLD_EVENTS.md` | Fictional use cases, reported incidents and threat-to-control matrix |
| `../audits/FORENSIC_AUDIT_AND_READINESS.md` | Hype-vs-reality audit, gap analysis and live-readiness verdict |
| `../product/PRODUCT_REQUIREMENTS_DOCUMENT.md` | PRD with requirements, traceability and out-of-scope list |
| `../development/PRE_PROGRAMMING.md` | Design rationale and threat model |
| `../development/DEVELOPER_WORKFLOW.md` | Contributor pipeline, adapter/route/protocol workflows |
| `../development/POST_PROGRAMMING.md` | Delivery record, verification evidence and residual gaps |
| `../artwork/AEGISCLAW_INFOGRAPHIC.html` | Granular standalone HTML infographic with diagrams and caveats |
| `../career/PORTFOLIO.md`, `RESUME.md`, `COVER_LETTER.md`, `TARGET_CHANNELS.md` | Developer portfolio and job-application materials |

New documents dated 2026-11-25; cited sources accessed 2026-11-24. Branding: **David Akpoviroro Oke — MrIridescent (The Creative Renaissance Man) — CEO i2sltd.tech**, product **AEGISCLAW by I2sltd.tech**. Honest status: locally verified, not publicly deployed, no formal audit.

## The one-sentence version

**TrustClaw and its peers give the model tools; AEGISCLAW gives the model a proposal channel and gives the *system* the tools — so trust is enforced in architecture rather than asserted in documentation.**

## Reproduce the evidence yourself

```powershell
cd trustclaw-aegis
node scripts/test-all.mjs
```

The suite runs unit tests, cross-language byte parity, an 8-check live scoped-token end-to-end proof (Brain self-approval, payload swap and capability replay all denied, plus deterministic replay, anchoring and Mission Control), and 10 executable TrustBench attacks. Current observed counts after the production-readiness pass (Guardian 80 tests OK; full 14-step pipeline green; five TrustBench metrics reported) are recorded in [FORENSIC_AUDIT_AND_READINESS.md](../audits/FORENSIC_AUDIT_AND_READINESS.md). See [PHASE3_4_EVIDENCE.md](PHASE3_4_EVIDENCE.md) for the current feature-to-command map and [PHASE2_EVIDENCE.md](PHASE2_EVIDENCE.md) for the boundary's original proof.
