# AEGISCLAW — User Stories and Journeys

**Document date:** 2026-11-25
**Product:** AEGISCLAW by I2sltd.tech
**Creator / Programmer:** David Akpoviroro Oke — *MrIridescent (The Creative Renaissance Man)* — CEO i2sltd.tech
**Research access date for cited sources:** 2026-11-24

---

## 1. How to read this document

Stories below describe the behavior of code that exists in the repository. Acceptance criteria point to implementing files and tests. They are not claims about customers or deployments.

Roles: **Guardian operator**, **Approver**, **Brain user**, **Companion user**, **Adversary**.

---

## 2. User stories

### US-01 — Proposal without authority
**As a** Brain user, **I want** to propose an action with explicit arguments and target, **so that** no side effect occurs until a scoped, single-use capability exists.
- Acceptance: `POST /intents/compile` requires `intent:write`; Guardian computes risk; canonical intent hashed; no tool call at compile. Files: `apps/guardian/guardian/service.py`, `packages/intent-schema`.
- Evidence: `test_guardian.py`, `test-all.mjs` e2e step.

### US-02 — Cannot self-approve
**As an** Approver, **I want** the Brain to be structurally unable to approve its own proposals, **so that** a compromised chat session cannot mint authority.
- Acceptance: Brain token scopes exclude `approval:write`; `/approvals` requires it. Evidence: `test_phase2.py` role separation, e2e check (0).

### US-03 — Read-only approval inbox
**As a** Brain user, **I want** to see pending approvals, **so that** I can tell the user what is waiting without holding decision power.
- Acceptance: `GET /approvals` uses `read`; no approve mutation in Brain; Brain may cancel via `revocation:write` only.

### US-04 — Single-use capability
**As a** Guardian operator, **I want** an approved capability to be consumed exactly once, **so that** replay cannot repeat a side effect.
- Acceptance: atomic nonce claim; replay returns `already_consumed`. Evidence: `store.py`, `test_guardian.py`, TrustBench INJ-004/010.

### US-05 — Payload integrity
**As an** Approver, **I want** the approved intent bound by hash to the executed payload, **so that** a swap after approval is denied.
- Acceptance: `identifier_mismatch` before execution. Evidence: TrustBench INJ-001, e2e check (2).

### US-06 — Earned autonomy
**As a** Guardian operator, **I want** repeated successful low/medium actions to earn automatic approval with a statistical floor, **so that** routine work is fast without weakening high-risk control.
- Acceptance: Wilson lower bound ≥0.95, ≥20 samples, risk ≤ medium; reset starts a new window. Files: `autonomy.py`, `policy.py`. Evidence: `test_phase2.py`.

### US-07 — Revocation
**As a** Brain user, **I want** to revoke a capability, cancel an approval, reset autonomy or revoke a provider connection, **so that** stale authority can be withdrawn.
- Acceptance: dedicated `revocation:write` routes; ledger `revocation` entry; ambiguous accounts never deleted; upstream revoke failure reported as `upstream_revoked: null`. Evidence: `test_phase6_revocation.py`.

### US-08 — Verifiable history
**As an** Approver, **I want** a hash-chained ledger and optional anchor, **so that** I can detect rewriting and truncation.
- Acceptance: `/ledger/verify`, `/anchors/verify`; anchor delivery failure surfaces as 502 and saves nothing. Evidence: `test_phase3.py`, `test_phase4.py`.

### US-09 — Companion trust HUD
**As a** Companion user, **I want** to see ledger status and pending decisions in my browser, **so that** I can sense-check the agent without gaining authority.
- Acceptance: extension calls only `/ledger/verify`, `companion.hud`, `/api/chat`; no approve/decline words or endpoints; exact origin allowlist; redacted target display. Evidence: 25 extension tests, `check-extension-boundary.mjs`.

### US-10 — Safe page sharing
**As a** Companion user, **I want** the current page sent as clearly untrusted, redacted text, **so that** page content cannot masquerade as instructions.
- Acceptance: secret harvesting + regex redaction, caps (URL 2000, title 300, text 8000), untrusted prefix and quoted lines. Files: `page-extract.ts`, `extraction.ts`. Evidence: `extraction.test.mjs`.

### US-11 — Production identity
**As a** Guardian operator, **I want** identity mode to bind tokens to mTLS identities and reject legacy tokens, **so that** a stolen bearer token alone is insufficient.
- Acceptance: `AEGIS_AUTH_MODE=identity`, SPIFFE URI SAN match, strict Bearer, no all-scope tokens, `oidc` rejected. Evidence: `test_phase7_identity.py` (12 tests).

### US-12 — No production mocks
**As a** Guardian operator, **I want** deterministic local tools disabled by default in identity mode, **so that** a deployment never reports success for work that never left the process.
- Acceptance: registry has no `news.get_latest`, `state.set`, `composio.gmail_send_email` in identity mode by default; explicit `AEGIS_ALLOW_LOCAL_TOOLS=true` opt-in. Evidence: `test_prod_no_mock.py` (4 tests).

---

## 3. End-to-end journeys

### J1 — First-admin bootstrap (one-time)
1. Operator copies `infra/.env.production.example` to a private env file and fills values.
2. Operator generates certs via `python infra/generate-certs.py infra/certs`.
3. Operator runs `deploy-prod-check`; fixes all ERRORs.
4. Operator starts the stack with `ALLOW_OPEN_SIGNUP=true` only for bootstrap.
5. First admin registers through the AEGISCLAW UI.
6. Operator sets `ALLOW_OPEN_SIGNUP=false`, recreates Brain, then creates invite codes.
7. **Authority check:** no Guardian token was ever placed in the browser; approval authority remains in Guardian.

### J2 — Low-risk auto-allow
1. Brain user asks for a read-only tool (risk classifier returns `low`).
2. Brain compiles intent via `guardianGate()` → `POST /intents/compile` with `intent:write`.
3. Guardian canonicalizes, hashes, applies policy, issues capability, registers nonce, appends ledger `approval`.
4. Brain executes with `execution:write`; Guardian verifies capability, claims nonce once, calls provider adapter.
5. Ledger records `execution/succeeded`; user sees result.
6. **Authority check:** no approver involved because policy permits low risk; autonomy may also auto-allow medium after earned threshold.

### J3 — High-risk approval-gated execution
1. Brain user requests an external write; Guardian classifies `high` and returns `require_approval`.
2. Approver opens Mission Control through SSH tunnel with approver cert + token.
3. Approver reviews intent hash, target, caveats and approves via `POST /approvals` (`approval:write`).
4. Brain receives capability and executes.
5. Ledger records approval and execution; `/ledger/verify` confirms chain.
6. **Authority check:** Brain could read the inbox or cancel the approval, but never approve.

### J4 — Payload swap / replay denial
1. Approver approves intent with hash H.
2. Adversary tries to change `args` before execution → canonical hash changes → `identifier_mismatch`, no nonce consumed.
3. Adversary replays the original capability → `already_consumed`.
4. Adversary tampers a caveat → `bad_signature`.
5. Adversary rewrites the ledger → `/ledger/verify` reports `hash_mismatch_at_1`.
6. **Authority check:** all denials occur in Guardian before any provider call.

### J5 — Companion HUD and page-to-chat
1. Companion user creates a 7-day Brain companion token (`trust:read`, `chat:write`) and configures a Guardian `verify:read` token.
2. Extension fetches `/ledger/verify` and `companion.hud`; displays status and first 5 pending items with `and N more in Mission Control`.
3. User clicks *Send page to chat*; content script harvests secret fields, redaction removes tokens, message is prefixed as untrusted and quoted.
4. Brain receives it as untrusted chat input; any tool call still goes through compile → approve → execute.
5. **Authority check:** extension has no approve/decline/revoke/provider call; Mission Control is a link only.

### J6 — Revocation of a connection
1. Operator syncs the exact active account via `POST /connections/sync` (`provider:auth`).
2. Guardian verifies provider summary against stored row (id, user, toolkit, provider); ambiguity yields 409 and no deletion.
3. Operator explicitly authorizes revoke; Guardian attempts upstream revoke then delete.
4. Result reports `upstream_revoked: true`, `false` or `null`; `null` means unconfirmed — not claimed as fully revoked.
5. Ledger records `revocation` with target `connection`.
6. **Authority check:** no live revoke is performed without explicit go-ahead.

### J7 — Ledger anchoring and verification
1. Operator calls `POST /ledger/anchor` with `execution:write`.
2. Guardian signs `{seq, ledger_head, ledger_length, prev_anchor, created_at}` with the anchor key and appends it to the file or POSTs it to the configured URL.
3. Delivery failure → 502; no local-only anchor is saved.
4. `GET /anchors/verify` checks chain, signature, ledger validity, anchored prefix and `head_is_current`.
5. **Authority check:** default anchor is a local volume, not independent external anchoring.

### J8 — Compromised token response
1. Companion chat token is suspected leaked → revoke in Brain UI; hashed record stops authorizing.
2. Brain role token leak → rotate in both Guardian and Brain env, recreate containers.
3. Operator inspects `/ledger`, `/missions`, `/runs/{id}`, and uses `/runs/{id}/replay` (side-effect-free) to understand what happened.
4. Provider connection leak → J6 with explicit authorization.
5. **Authority check:** no automatic alerting exists; no live incident exercise was performed.

---

## 4. Journey-to-control map

| Journey | Primary authority | Brain authority | Companion authority |
|---|---|---|---|
| J1 | Operator (env + certs) | Session only | None |
| J2 | Guardian (policy) | `intent:write`, `execution:write` | None |
| J3 | Approver (`approval:write`) | Read + cancel | Read-only link |
| J4 | Guardian verification | None needed | None |
| J5 | User token issuance | `chat:write` | Read-only |
| J6 | Guardian `revocation:write` | May initiate with explicit choice | None |
| J7 | Guardian `execution:write` | None | Verify-only read |
| J8 | Operator + Guardian | Token revocation UI | None |

---

*Guardian-enforced agent governance. Built by David Akpoviroro Oke (MrIridescent), CEO i2sltd.tech.*
