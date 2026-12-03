"""Guardian HTTP service — the only component allowed to issue capabilities or act."""

from __future__ import annotations

import hashlib
import hmac
import json
import re
import secrets
import time
from dataclasses import dataclass
from http.server import BaseHTTPRequestHandler
from typing import Any
from urllib.parse import parse_qs, urlparse

from intent_schema import canonicalize, intent_hash, validate_intent
from trust_protocol import (
    GENESIS_ROOT,
    attenuate_capability,
    issue_capability,
    verify_capability,
    verify_ledger,
)

from .anchoring import AnchorManager
from .autonomy import AutonomyConfig, AutonomyEngine
from .config import (
    AUTH_MODE_IDENTITY,
    SCOPE_APPROVAL,
    SCOPE_EXECUTION,
    SCOPE_INTENT,
    SCOPE_PROVIDER_AUTH,
    SCOPE_READ,
    SCOPE_REVOCATION,
    SCOPE_VERIFY_READ,
    SERVICE_VERSION,
    Config,
)
from .missions import GraphError, validate_graph
from .notifications import ApprovalNotifier
from .policy import PolicyEngine
from .providers import ProviderError, build_provider_registry
from .replay import replay_run
from .risk import classify, decision_for
from .store import Store
from .ui import HTML

MAX_BODY = 1_048_576
_MEMORY_LABEL = b"aegis.memory-key.v1"
_ATTENUATION_KEYS = {"target_domain", "max_amount", "require_quorum"}
_VERIFY_PATHS = frozenset({"/ledger/verify", "/anchors/verify"})


@dataclass(frozen=True)
class RawResponse:
    """A non-JSON response (used only for the static Mission Control page)."""

    body: str
    content_type: str


@dataclass(frozen=True)
class AuthContext:
    """Per-request authorization inputs. Contains no token or certificate material."""

    scopes: frozenset[str] | None
    identity: str | None = None


class ServiceError(Exception):
    def __init__(
        self, status: int, code: str, detail: str = "", extra: dict[str, Any] | None = None
    ):
        super().__init__(detail or code)
        self.status = status
        self.code = code
        self.detail = detail
        self.extra = extra or {}


def required_scope(method: str, path: str) -> str:
    """Map a route to the ONLY scope that may call it."""
    path = urlparse(path).path
    if method == "GET":
        # Verify-only reads are checked before the generic GET→read fallback.
        if path in _VERIFY_PATHS:
            return SCOPE_VERIFY_READ
        # Explicit: /connections is a read, but never a write.
        return SCOPE_READ
    if method == "POST":
        if path.startswith("/revocations/") or path == "/connections/revoke":
            return SCOPE_REVOCATION
        if path == "/connections/sync":
            return SCOPE_PROVIDER_AUTH
        if re.fullmatch(r"/providers/[^/]+/authorize", path):
            return SCOPE_PROVIDER_AUTH
        if path == "/intents/compile" or path == "/missions":
            return SCOPE_INTENT
        if path == "/approvals":
            return SCOPE_APPROVAL
        if path == "/execute" or path == "/ledger/anchor":
            return SCOPE_EXECUTION
    return SCOPE_READ


class GuardianApp:
    """Framework-agnostic core, directly testable without HTTP."""

    def __init__(self, config: Config):
        self.config = config
        self.store = Store(config.db_path)
        self.providers = build_provider_registry(config)
        self.policy = PolicyEngine.load(config.policy_config)
        self.autonomy = AutonomyEngine(self.store, AutonomyConfig.load(config.autonomy_config))
        self._memory_key = hmac.new(config.master, _MEMORY_LABEL, hashlib.sha256).digest()
        self.anchors = AnchorManager(self.store, config.master, config.anchor)
        self.notifier = ApprovalNotifier(config.master, config.approval_webhook)

    # -- helpers ------------------------------------------------------------ #

    def _issue(self, intent: dict[str, Any]) -> dict[str, Any]:
        """Issue a capability, applying policy ceilings as signed restrictions."""
        capability = issue_capability(self.config.master, intent)
        for caveat in self.policy.caveats_for(intent["tool"]):
            capability = attenuate_capability(capability, caveat)
        return capability

    @staticmethod
    def _restrictions(capability: dict[str, Any]) -> dict[str, Any]:
        found: dict[str, Any] = {}
        for caveat in capability.get("caveats", []):
            if isinstance(caveat, dict) and caveat.get("k") in _ATTENUATION_KEYS:
                found[caveat["k"]] = caveat.get("v")
        return found

    def _attest(self, payload: dict[str, Any]) -> dict[str, Any]:
        digest = hashlib.sha256(canonicalize(payload).encode("utf-8")).hexdigest()
        signature = hmac.new(self._memory_key, digest.encode("utf-8"), hashlib.sha256).hexdigest()
        return {"digest": digest, "signature": signature, "payload": payload}

    def _verify_attestation(self, attestation: dict[str, Any]) -> dict[str, Any]:
        try:
            payload = attestation["payload"]
            expected = self._attest(payload)
        except (KeyError, TypeError, ValueError):
            return {"ok": False, "reason": "malformed_attestation"}
        matches = hmac.compare_digest(
            str(attestation.get("signature", "")), expected["signature"]
        ) and hmac.compare_digest(str(attestation.get("digest", "")), expected["digest"])
        return {"ok": matches, "reason": "ok" if matches else "bad_attestation"}

    # -- operations --------------------------------------------------------- #

    def health(self) -> dict[str, Any]:
        return {
            "ok": True,
            "service": "guardian",
            "version": SERVICE_VERSION,
            "genesis_root": GENESIS_ROOT,
            "providers": len(self.providers.providers()),
            "tokens_scoped": bool(self.config.tokens),
            "anchoring": self.anchors.status(),
        }

    def compile(self, proposal: dict[str, Any]) -> dict[str, Any]:
        required = ("run_id", "agent_id", "tool", "action_class", "args", "target")
        for field in required:
            if field not in proposal:
                raise ServiceError(400, f"missing_field:{field}")
        if not self.providers.has(str(proposal["tool"])):
            raise ServiceError(400, "unknown_tool")

        mission_id = proposal.get("mission_id")
        node_id = proposal.get("node_id")
        if node_id is not None and mission_id is None:
            raise ServiceError(400, "node_id_requires_mission_id")
        if mission_id is not None:
            mission = self.store.get_mission(str(mission_id))
            if mission is None:
                raise ServiceError(404, "unknown_mission")
            if node_id is not None:
                node_ids = {node.get("id") for node in mission["graph"]["nodes"]}
                if str(node_id) not in node_ids:
                    raise ServiceError(400, "unknown_mission_node")
            mission_id = str(mission_id)
            node_id = str(node_id) if node_id is not None else None

        ttl = proposal.get("ttl_seconds", self.config.default_ttl)
        if not isinstance(ttl, int) or isinstance(ttl, bool) or ttl <= 0:
            raise ServiceError(400, "invalid_ttl")
        ttl = min(ttl, self.config.max_ttl)

        now = int(time.time())
        intent = {
            "schema_version": "aegis.intent/v1",
            "run_id": str(proposal["run_id"]),
            "agent_id": str(proposal["agent_id"]),
            "tool": str(proposal["tool"]),
            "action_class": str(proposal["action_class"]),
            "args": proposal["args"],
            "target": str(proposal["target"]),
            "risk": classify(proposal),
            "policy_version": str(proposal.get("policy_version", "policy-v1")),
            "nonce": secrets.token_hex(16),
            "issued_at": now,
            "expiry": now + ttl,
        }
        intent = validate_intent(intent)
        digest = intent_hash(intent)

        policy_reason = self.policy.check_intent(intent)
        if policy_reason:
            raise ServiceError(403, policy_reason)

        run_id = intent["run_id"]
        earned = self.autonomy.auto_allowed(intent["risk"], intent["agent_id"], intent["tool"])
        decision = "allow" if earned else decision_for(intent["risk"])

        if self.store.get_intent(digest) is not None:
            raise ServiceError(409, "intent_already_compiled")

        self.store.save_intent(digest, intent, decision, run_id)
        self.store.create_run(
            run_id,
            digest,
            "pending_approval" if decision == "require_approval" else "allowed",
            mission_id,
        )
        if mission_id is not None and node_id is not None:
            self.store.link_mission_node(mission_id, node_id, run_id)
        self.store.append_ledger(
            {
                "kind": "intent",
                "intent_hash": digest,
                "tool": intent["tool"],
                "risk": intent["risk"],
                "decision": decision,
                "autonomy": "earned" if earned else "none",
            }
        )

        if decision == "require_approval" and self.config.approval_webhook is not None:
            notice = self.notifier.notify(
                {
                    "run_id": run_id,
                    "intent_hash": digest,
                    "agent_id": intent["agent_id"],
                    "tool": intent["tool"],
                    "action_class": intent["action_class"],
                    "args": intent["args"],
                    "target": intent["target"],
                    "risk": intent["risk"],
                    "expiry": intent["expiry"],
                    "mission_id": mission_id,
                    "node_id": node_id,
                }
            )
            self.store.add_step(
                run_id,
                "notify",
                "delivered" if notice["ok"] else "failed",
                {"reason": notice["reason"], "delivered": notice["delivered"]},
            )

        result: dict[str, Any] = {
            "intent": intent,
            "intent_hash": digest,
            "risk": intent["risk"],
            "decision": decision,
            "run_id": run_id,
        }
        if decision == "allow":
            capability = self._issue(intent)
            self.store.register_capability(intent["nonce"], digest, now)
            approver = "autonomy" if earned else "auto"
            self.store.save_approval(digest, approver, "approved", f"{approver}-auto-allow")
            self.store.add_step(run_id, "approve", "auto_allowed", {"intent_hash": digest})
            self.store.append_ledger(
                {
                    "kind": "approval",
                    "intent_hash": digest,
                    "decision": "approved",
                    "approver": approver,
                }
            )
            result["capability"] = capability
        return result

    def approve(self, body: dict[str, Any]) -> dict[str, Any]:
        digest = body.get("intent_hash")
        decision = body.get("decision")
        if not isinstance(digest, str) or decision not in ("approved", "declined"):
            raise ServiceError(400, "invalid_approval_request")
        intent = self.store.get_intent(digest)
        if intent is None:
            raise ServiceError(404, "unknown_intent")

        result: dict[str, Any] = {"intent_hash": digest, "decision": decision}
        if decision == "approved":
            current = self.store.get_approval(digest)
            if current is not None and current["decision"] == "cancelled":
                # A Guardian revocation is durable: no later approval may undo it.
                raise ServiceError(409, "approval_cancelled")
            approver = str(body.get("approver", "unknown"))
            capability = self._issue(intent)
            self.store.register_capability(intent["nonce"], digest, int(time.time()))
            self.store.save_approval(digest, approver, decision, body.get("rationale"))
            self.store.update_run_status(intent["run_id"], "approved")
            self.store.add_step(intent["run_id"], "approve", "approved", {"approver": approver})
            result["capability"] = capability
        else:
            self.store.save_approval(
                digest, str(body.get("approver", "unknown")), decision, body.get("rationale")
            )
            self.store.update_run_status(intent["run_id"], "declined")
            self.store.add_step(intent["run_id"], "approve", "declined", {})
        self.store.append_ledger(
            {
                "kind": "approval",
                "intent_hash": digest,
                "decision": decision,
                "approver": body.get("approver"),
            }
        )
        return result

    def verify(self, body: dict[str, Any]) -> dict[str, Any]:
        capability, raw_intent = body.get("capability"), body.get("intent")
        if not isinstance(capability, dict) or not isinstance(raw_intent, dict):
            raise ServiceError(400, "invalid_verify_request")
        return verify_capability(
            self.config.master, capability, raw_intent, now=int(time.time())
        )

    def execute(self, body: dict[str, Any]) -> dict[str, Any]:
        capability, raw_intent = body.get("capability"), body.get("intent")
        if not isinstance(capability, dict) or not isinstance(raw_intent, dict):
            raise ServiceError(400, "invalid_execute_request")

        verdict = verify_capability(
            self.config.master, capability, raw_intent, now=int(time.time())
        )
        if not verdict["ok"]:
            self.store.append_ledger(
                {"kind": "denial", "reason": verdict["reason"], "stage": "capability_verify"}
            )
            raise ServiceError(403, verdict["reason"])

        digest = capability["identifier"]
        intent = self.store.get_intent(digest)
        if intent is None:
            raise ServiceError(404, "unknown_intent")

        # Guardian-only denylist. This runs before quorum, approval and the
        # single-use claim so a revoked capability cannot consume its nonce.
        if self.store.is_revoked(digest):
            self.store.append_ledger(
                {
                    "kind": "denial",
                    "reason": "capability_revoked",
                    "stage": "capability_revoked",
                    "intent_hash": digest,
                }
            )
            raise ServiceError(403, "capability_revoked")

        restrictions = self._restrictions(capability)
        if "require_quorum" in restrictions:
            needed = restrictions["require_quorum"]
            approvers = set(self.store.approvers_for(digest))
            if not isinstance(needed, int) or len(approvers) < needed:
                self.store.append_ledger(
                    {"kind": "denial", "reason": "quorum_not_met", "stage": "quorum"}
                )
                raise ServiceError(403, "quorum_not_met")

        approval = self.store.get_approval(digest)
        if approval is None or approval["decision"] != "approved":
            cancelled = approval is not None and approval["decision"] == "cancelled"
            if not cancelled:
                self.store.update_run_status(intent["run_id"], "declined")
            reason = "approval_cancelled" if cancelled else "approval_missing"
            self.store.append_ledger(
                {"kind": "denial", "reason": reason, "stage": "approval"}
            )
            raise ServiceError(403, reason)

        claim_reason = self.store.claim_capability(intent["nonce"])
        if claim_reason:
            self.store.append_ledger(
                {"kind": "denial", "reason": claim_reason, "stage": "single_use"}
            )
            raise ServiceError(403, claim_reason)

        self.store.update_run_status(intent["run_id"], "executing")
        self.store.append_ledger(
            {"kind": "capability_consumed", "intent_hash": digest, "nonce": intent["nonce"]}
        )
        try:
            result = self.providers.execute(
                intent["tool"],
                intent["args"],
                {
                    "run_id": intent["run_id"],
                    "intent_hash": digest,
                    "agent_id": intent["agent_id"],
                },
            )
        except ProviderError as exc:
            self.store.update_run_status(intent["run_id"], "failed")
            self.store.add_step(intent["run_id"], "execute", "failed", {"error": str(exc)})
            self.store.append_ledger(
                {"kind": "execution", "intent_hash": digest, "status": "failed"}
            )
            self.store.record_outcome(intent["agent_id"], intent["tool"], False)
            raise ServiceError(400, str(exc)) from exc

        self.store.update_run_status(intent["run_id"], "succeeded")
        self.store.add_step(intent["run_id"], "execute", "succeeded", {"result": result})
        self.store.append_ledger(
            {
                "kind": "execution",
                "intent_hash": digest,
                "status": "succeeded",
                "tool": intent["tool"],
            }
        )
        self.store.record_outcome(intent["agent_id"], intent["tool"], True)
        return {"ok": True, "intent_hash": digest, "run_id": intent["run_id"], "result": result}

    def ledger(self) -> dict[str, Any]:
        entries = self.store.ledger_entries()
        return {"entries": entries, "verification": verify_ledger(entries)}

    def ledger_verification(self) -> dict[str, Any]:
        return verify_ledger(self.store.ledger_entries())

    def create_mission(self, body: dict[str, Any]) -> dict[str, Any]:
        name = body.get("name")
        if not isinstance(name, str) or not name:
            raise ServiceError(400, "missing_name")
        try:
            graph = validate_graph(body.get("graph"))
        except GraphError as exc:
            raise ServiceError(400, "invalid_graph") from exc
        mission_id = str(body.get("id") or "mission_" + secrets.token_hex(8))
        self.store.create_mission(mission_id, name, graph)
        self.store.append_ledger({"kind": "mission_created", "mission_id": mission_id})
        return {"id": mission_id, "name": name, "graph": graph}

    # -- Mission Control, replay and anchoring ------------------------------- #

    def replay(self, run_id: str) -> dict[str, Any]:
        return replay_run(self.store, run_id)

    def mission_view(self, mission_id: str) -> dict[str, Any]:
        view = self.store.mission_view(mission_id)
        if view is None:
            raise ServiceError(404, "unknown_mission")
        return view

    def pending_approvals(self) -> dict[str, Any]:
        return {"approvals": self.store.pending_approvals()}

    def mission_control_state(self) -> dict[str, Any]:
        return {
            "health": self.health(),
            "ledger": self.ledger_verification(),
            "anchors": self.anchors.verify(),
            "pending_approvals": self.store.pending_approvals(),
            "missions": self.store.list_missions(),
            "runs": self.store.list_runs(),
            "providers": self.providers.providers(),
        }

    def anchor_ledger(self) -> dict[str, Any]:
        result = self.anchors.anchor()
        if not result["ok"] and result["reason"] == "anchoring_disabled":
            raise ServiceError(400, "anchoring_disabled")
        if not result["ok"]:
            raise ServiceError(502, result["reason"], result.get("detail", ""))
        return result

    def anchor_status(self) -> dict[str, Any]:
        return {"status": self.anchors.status(), "verification": self.anchors.verify()}

    def authorize_provider(self, body: dict[str, Any]) -> dict[str, Any]:
        """Ask the owning provider for a hosted Connect Link.

        This creates no capability and grants no execution right. It only hands
        the caller a URL that the human uses to authenticate at the provider.
        """
        provider_id = body.get("provider")
        toolkit = body.get("toolkit")
        user_id = body.get("user_id")
        callback_url = body.get("callback_url")
        if not all(isinstance(value, str) and value for value in (provider_id, toolkit, user_id)):
            raise ServiceError(400, "invalid_authorization_request")
        if callback_url is not None and not isinstance(callback_url, str):
            raise ServiceError(400, "invalid_callback_url")
        known = {item["id"] for item in self.providers.providers()}
        if provider_id not in known:
            raise ServiceError(404, "unknown_provider")
        try:
            result = self.providers.authorize(provider_id, toolkit, user_id, callback_url)
        except ProviderError as exc:
            raise ServiceError(400, str(exc)) from exc
        self.store.append_ledger(
            {
                "kind": "authorization_requested",
                "provider": provider_id,
                "toolkit": toolkit,
                "user_id": user_id,
            }
        )
        return result

    # -- Guardian-owned revocation ------------------------------------------ #

    @staticmethod
    def _required_text(body: dict[str, Any], field: str, error: str) -> str:
        value = body.get(field)
        if not isinstance(value, str) or not value.strip():
            raise ServiceError(400, error)
        return value

    @staticmethod
    def _revocation_reason(body: dict[str, Any], error: str) -> str | None:
        value = body.get("reason")
        if value is None:
            return None
        if not isinstance(value, str):
            raise ServiceError(400, error)
        # Keep evidence compact and single-line; no raw provider payloads here.
        return " ".join(value.split())[:200] or None

    def _revocation_intent(
        self, body: dict[str, Any]
    ) -> tuple[str, str, dict[str, Any]]:
        agent_id = self._required_text(body, "agent_id", "invalid_revocation_request")
        digest = self._required_text(body, "intent_hash", "invalid_revocation_request")
        intent = self.store.get_intent(digest)
        if intent is None or intent.get("agent_id") != agent_id:
            raise ServiceError(404, "unknown_intent")
        return agent_id, digest, intent

    def _known_provider(self, provider_id: str) -> None:
        if provider_id not in {item["id"] for item in self.providers.providers()}:
            raise ServiceError(404, "unknown_provider")

    def revoke_capability(self, body: dict[str, Any]) -> dict[str, Any]:
        """Denylist one capability before its nonce can be claimed."""
        agent_id, digest, _ = self._revocation_intent(body)
        reason = self._revocation_reason(body, "invalid_revocation_request")
        revocation_id = self.store.add_revocation(
            "capability", agent_id, intent_hash=digest, reason=reason
        )
        entry = self.store.append_ledger(
            {
                "kind": "revocation",
                "target": "capability",
                "agent_id": agent_id,
                "intent_hash": digest,
                "status": "revoked",
                "reason": reason,
                "revocation_id": revocation_id,
            }
        )
        return {
            "ok": True,
            "target": "capability",
            "agent_id": agent_id,
            "intent_hash": digest,
            "status": "revoked",
            "ledger_seq": entry["seq"],
        }

    def revoke_approval(self, body: dict[str, Any]) -> dict[str, Any]:
        """Cancel a pending human approval without deleting its audit row."""
        agent_id, digest, intent = self._revocation_intent(body)
        if not self.store.pending_approval_exists(digest, agent_id):
            raise ServiceError(404, "no_pending_approval")
        reason = self._revocation_reason(body, "invalid_revocation_request")
        revocation_id = self.store.add_revocation(
            "approval",
            agent_id,
            intent_hash=digest,
            reason=reason,
        )
        self.store.save_approval(digest, "revocation", "cancelled", reason)
        self.store.update_run_status(intent["run_id"], "cancelled")
        entry = self.store.append_ledger(
            {
                "kind": "revocation",
                "target": "approval",
                "agent_id": agent_id,
                "intent_hash": digest,
                "status": "cancelled",
                "reason": reason,
                "revocation_id": revocation_id,
            }
        )
        return {
            "ok": True,
            "target": "approval",
            "agent_id": agent_id,
            "intent_hash": digest,
            "status": "cancelled",
            "ledger_seq": entry["seq"],
        }

    def revoke_autonomy(self, body: dict[str, Any]) -> dict[str, Any]:
        """Start a fresh earning window; historical outcomes stay in the DB."""
        agent_id = self._required_text(body, "agent_id", "invalid_revocation_request")
        tool = body.get("tool", "*")
        if tool is None or tool == "":
            tool = "*"
        if not isinstance(tool, str):
            raise ServiceError(400, "invalid_revocation_request")
        reason = self._revocation_reason(body, "invalid_revocation_request")
        reset_at = int(time.time())
        revocation_id = self.store.add_revocation(
            "autonomy", agent_id, tool=tool, reason=reason, reset_at=reset_at
        )
        entry = self.store.append_ledger(
            {
                "kind": "revocation",
                "target": "autonomy",
                "agent_id": agent_id,
                "tool": tool,
                "reset_at": reset_at,
                "reason": reason,
                "revocation_id": revocation_id,
            }
        )
        return {
            "ok": True,
            "target": "autonomy",
            "agent_id": agent_id,
            "tool": tool,
            "reset_at": reset_at,
            "ledger_seq": entry["seq"],
        }

    def _connection_request(
        self, body: dict[str, Any]
    ) -> tuple[str, str, str, str | None, str | None]:
        provider_id = self._required_text(body, "provider", "invalid_connection_request")
        toolkit = self._required_text(body, "toolkit", "invalid_connection_request")
        agent_id = self._required_text(body, "agent_id", "invalid_connection_request")
        self._known_provider(provider_id)
        account_id = body.get("connected_account_id")
        if account_id is not None and (
            not isinstance(account_id, str) or not account_id.strip()
        ):
            raise ServiceError(400, "invalid_connection_request")
        reason = self._revocation_reason(body, "invalid_connection_request")
        return provider_id, toolkit, agent_id, account_id, reason

    @staticmethod
    def _same_toolkit(left: str | None, right: str) -> bool:
        return isinstance(left, str) and left.casefold() == right.casefold()

    def _verified_account(
        self, provider_id: str, toolkit: str, agent_id: str, account_id: str
    ) -> dict[str, Any]:
        """Never act on an account until both ledger and provider agree."""
        try:
            upstream = self.providers.get_connection(provider_id, account_id)
        except ProviderError as exc:
            raise ServiceError(400, str(exc)) from exc
        stored = self.store.get_connection(account_id)
        if (
            upstream is None
            or stored is None
            or upstream["connected_account_id"] != account_id
            or upstream["user_id"] != agent_id
            or not self._same_toolkit(upstream["toolkit"], toolkit)
            or stored["agent_id"] != agent_id
            or stored["provider"] != provider_id
            or not self._same_toolkit(stored["toolkit"], toolkit)
        ):
            raise ServiceError(404, "connection_not_registered")
        return upstream

    def sync_connections(self, body: dict[str, Any]) -> dict[str, Any]:
        """Find and register exactly one verified active provider account."""
        provider_id, toolkit, agent_id, _, _ = self._connection_request(body)
        try:
            items = self.providers.list_connections(provider_id, agent_id, toolkit)
        except ProviderError as exc:
            raise ServiceError(400, str(exc)) from exc
        if not items:
            raise ServiceError(404, "no_active_connection")
        if len(items) > 1:
            candidates = [
                {
                    "connected_account_id": item["connected_account_id"],
                    "alias": item["alias"],
                }
                for item in items
            ]
            raise ServiceError(
                409,
                "ambiguous_connection",
                "multiple active connections; supply connected_account_id explicitly",
                {"candidates": candidates},
            )
        item = items[0]
        if item["user_id"] != agent_id or not self._same_toolkit(item["toolkit"], toolkit):
            raise ServiceError(404, "no_active_connection")
        self.store.upsert_connection(
            item["connected_account_id"],
            provider_id,
            toolkit,
            agent_id,
            item["status"] or "ACTIVE",
            item["alias"],
            item["user_id"],
        )
        return {
            "ok": True,
            "provider": provider_id,
            "toolkit": toolkit,
            "agent_id": agent_id,
            "count": 1,
            "connections": [
                {
                    "connected_account_id": item["connected_account_id"],
                    "status": item["status"],
                    "alias": item["alias"],
                    "toolkit": item["toolkit"],
                    "user_id": item["user_id"],
                }
            ],
        }

    def revoke_connection(self, body: dict[str, Any]) -> dict[str, Any]:
        """Revoke and delete one verified account; never touch an ambiguous one."""
        provider_id, toolkit, agent_id, account_id, reason = self._connection_request(body)
        if account_id is None:
            candidates = self.store.find_connections(
                agent_id, provider_id, toolkit, status="ACTIVE"
            )
            if not candidates:
                raise ServiceError(404, "connection_not_registered")
            if len(candidates) > 1:
                raise ServiceError(
                    409,
                    "ambiguous_connection",
                    "multiple registered connections; supply connected_account_id explicitly",
                    {
                        "candidates": [
                            {
                                "connected_account_id": item["connected_account_id"],
                                "alias": item["alias"],
                            }
                            for item in candidates
                        ]
                    },
                )
            account_id = candidates[0]["connected_account_id"]
        self._verified_account(provider_id, toolkit, agent_id, account_id)

        try:
            revoke = self.providers.revoke_connection(provider_id, account_id)
        except ProviderError as exc:
            # The DELETE below is still attempted, but this is not evidence of
            # an upstream revoke. ProviderError carries codes, not raw bodies.
            revoke = {
                "ok": False,
                "reason": "upstream_revoke_unavailable",
                "http_status": None,
                "revoke_job_id": None,
            }
            _ = exc  # deliberately not echoed to the caller
        revoke_job_id = revoke.get("revoke_job_id") if revoke.get("ok") else None
        derived = None
        if not revoke.get("ok"):
            status = revoke.get("http_status")
            derived = "upstream_revoke_failed_http_%s" % status if status else str(revoke.get("reason"))

        try:
            deletion = self.providers.delete_connection(provider_id, account_id)
        except ProviderError as exc:
            # Record the attempt, but do not claim a local revocation when the
            # upstream delete did not complete.
            upstream_reason = derived or str(exc)
            revocation_id = self.store.add_revocation(
                "connection",
                agent_id,
                connected_account_id=account_id,
                reason=reason or upstream_reason,
            )
            self.store.append_ledger(
                {
                    "kind": "revocation",
                    "target": "connection",
                    "agent_id": agent_id,
                    "provider": provider_id,
                    "toolkit": toolkit,
                    "connected_account_id": account_id,
                    "upstream_revoked": None,
                    "status": "delete_failed",
                    "reason": reason,
                    "upstream_reason": upstream_reason,
                    "revocation_id": revocation_id,
                }
            )
            raise ServiceError(502, "connection_delete_failed") from exc

        upstream_revoked: bool | None = True if revoke.get("ok") else None
        if deletion.get("already_deleted") and not revoke.get("ok"):
            derived = (derived or "upstream_revoke_failed") + "_already_disconnected"
        revocation_id = self.store.add_revocation(
            "connection",
            agent_id,
            connected_account_id=account_id,
            reason=reason or derived,
        )
        self.store.mark_connection_revoked(
            account_id, upstream_revoked, revoke_job_id
        )
        entry = self.store.append_ledger(
            {
                "kind": "revocation",
                "target": "connection",
                "agent_id": agent_id,
                "provider": provider_id,
                "toolkit": toolkit,
                "connected_account_id": account_id,
                "upstream_revoked": upstream_revoked,
                "status": "revoked",
                "reason": reason,
                "upstream_reason": derived,
                "revoke_job_id": revoke_job_id,
                "revocation_id": revocation_id,
            }
        )
        result: dict[str, Any] = {
            "ok": True,
            "provider": provider_id,
            "toolkit": toolkit,
            "agent_id": agent_id,
            "connected_account_id": account_id,
            "upstream_revoked": upstream_revoked,
            "ledger_seq": entry["seq"],
        }
        if revoke_job_id:
            result["revoke_job_id"] = revoke_job_id
        return result

    def list_connections(self, agent_id: str | None) -> dict[str, Any]:
        if not isinstance(agent_id, str) or not agent_id:
            raise ServiceError(400, "missing_agent_id")
        return {"connections": self.store.list_connections(agent_id)}

    # -- routing ------------------------------------------------------------ #

    def route(
        self,
        method: str,
        path: str,
        body: dict[str, Any] | None,
        query: dict[str, list[str]] | None = None,
    ) -> tuple[Any, int]:
        parsed = urlparse(path)
        path = parsed.path
        if query is None and parsed.query:
            query = parse_qs(parsed.query, keep_blank_values=True)
        query = query or {}
        if method == "GET" and path == "/ui":
            return RawResponse(HTML, "text/html; charset=utf-8"), 200
        if method == "GET" and path == "/healthz":
            return self.health(), 200
        if method == "POST" and path == "/intents/compile":
            return self.compile(body or {}), 201
        if method == "POST" and path == "/approvals":
            return self.approve(body or {}), 200
        if method == "POST" and path == "/capabilities/verify":
            return self.verify(body or {}), 200
        if method == "POST" and path == "/execute":
            return self.execute(body or {}), 200
        if method == "POST" and path == "/revocations/capability":
            return self.revoke_capability(body or {}), 200
        if method == "POST" and path == "/revocations/approval":
            return self.revoke_approval(body or {}), 200
        if method == "POST" and path == "/revocations/autonomy":
            return self.revoke_autonomy(body or {}), 200
        if method == "POST" and path == "/connections/sync":
            return self.sync_connections(body or {}), 200
        if method == "POST" and path == "/connections/revoke":
            return self.revoke_connection(body or {}), 200
        if method == "GET" and path == "/connections":
            return self.list_connections(
                query.get("agent_id", [None])[0]
            ), 200
        if method == "GET" and path == "/ledger":
            return self.ledger(), 200
        if method == "GET" and path == "/ledger/verify":
            return self.ledger_verification(), 200
        if method == "POST" and path == "/ledger/anchor":
            return self.anchor_ledger(), 200
        if method == "GET" and path == "/anchors":
            return self.anchor_status(), 200
        if method == "GET" and path == "/anchors/verify":
            return self.anchors.verify(), 200
        if method == "GET" and path == "/approvals":
            return self.pending_approvals(), 200
        if method == "GET" and path == "/mission-control/state":
            return self.mission_control_state(), 200
        if method == "GET" and path == "/missions":
            return {"missions": self.store.list_missions()}, 200
        if method == "POST" and path == "/missions":
            return self.create_mission(body or {}), 201
        if method == "GET" and path == "/providers":
            return {"providers": self.providers.providers()}, 200
        match = re.fullmatch(r"/providers/([^/]+)/authorize", path)
        if method == "POST" and match:
            payload = dict(body or {})
            payload["provider"] = match.group(1)
            return self.authorize_provider(payload), 200
        if method == "POST" and path == "/attest":
            payload = (body or {}).get("payload")
            if not isinstance(payload, dict):
                raise ServiceError(400, "invalid_attestation_request")
            return self._attest(payload), 200
        if method == "POST" and path == "/attest/verify":
            attestation = (body or {}).get("attestation")
            if not isinstance(attestation, dict):
                raise ServiceError(400, "invalid_attestation_request")
            return self._verify_attestation(attestation), 200

        match = re.fullmatch(r"/missions/([^/]+)", path)
        if method == "GET" and match:
            return self.mission_view(match.group(1)), 200

        match = re.fullmatch(r"/runs/([^/]+)/replay", path)
        if method == "GET" and match:
            return self.replay(match.group(1)), 200

        match = re.fullmatch(r"/runs/([^/]+)", path)
        if method == "GET" and match:
            run = self.store.get_run(match.group(1))
            if run is None:
                raise ServiceError(404, "unknown_run")
            return run, 200

        match = re.fullmatch(r"/providers/([^/]+)/tools", path)
        if method == "GET" and match:
            provider_id = match.group(1)
            known = {item["id"] for item in self.providers.providers()}
            if provider_id not in known:
                raise ServiceError(404, "unknown_provider")
            return {"tools": self.providers.tools(provider_id)}, 200

        match = re.fullmatch(r"/autonomy/([^/]+)/([^/]+)", path)
        if method == "GET" and match:
            return self.autonomy.status(match.group(1), match.group(2)), 200

        raise ServiceError(404, "not_found")


def make_handler(app: GuardianApp, config: Config) -> type[BaseHTTPRequestHandler]:
    class GuardianHandler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
            pass

        def do_GET(self) -> None:  # noqa: N802
            self._dispatch("GET")

        def do_POST(self) -> None:  # noqa: N802
            self._dispatch("POST")

        def do_OPTIONS(self) -> None:  # noqa: N802
            # Preflight is deliberately answered before any auth check: it only
            # advertises the narrow verify-only browser contract.
            origin = self._allowed_verify_origin()
            if origin is None:
                self._send(
                    403,
                    {
                        "error": "cors_forbidden",
                        "reason": "cors_forbidden",
                        "detail": "",
                    },
                )
                return
            self.send_response(204)
            self._send_cors_headers(origin)
            self.end_headers()

        def _allowed_verify_origin(self) -> str | None:
            """Return the exact allowlisted Origin for a verify path, else None."""
            if urlparse(self.path).path not in _VERIFY_PATHS:
                return None
            origin = self.headers.get("Origin")
            if not origin or origin not in config.companion_origins:
                return None
            return origin

        def _send_cors_headers(self, origin: str) -> None:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Authorization")
            self.send_header("Access-Control-Max-Age", "600")

        def _extract_peer_identity(self) -> str | None:
            """Return the verified client identity from the TLS peer certificate.

            URI SANs (e.g. `spiffe://aegisclaw/brain`) take precedence over DNS
            SANs. The certificate is never logged or echoed in an error.
            """
            try:
                cert = self.connection.getpeercert()
            except (AttributeError, OSError, ValueError):
                return None  # plain HTTP, or no client certificate
            if not isinstance(cert, dict):
                return None
            sans = cert.get("subjectAltName") or ()
            for kind in ("URI", "DNS"):
                for entry in sans:
                    if (
                        isinstance(entry, (tuple, list))
                        and len(entry) == 2
                        and entry[0] == kind
                        and isinstance(entry[1], str)
                        and entry[1]
                    ):
                        return entry[1]
            return None

        def _check_auth(self, scope: str, presented_identity: str | None = None) -> None:
            header = self.headers.get("Authorization", "")
            if config.auth_mode != AUTH_MODE_IDENTITY:
                # Dev mode: legacy tolerant prefix parsing, token scopes only.
                context = AuthContext(
                    config.scopes_for(header.removeprefix("Bearer ")), presented_identity
                )
                if context.scopes is None:
                    return  # no auth configured (local development only)
                if not context.scopes:
                    raise ServiceError(401, "unauthorized")
                if scope not in context.scopes:
                    raise ServiceError(403, "insufficient_scope", f"requires {scope}")
                return

            # Identity mode: strict `Bearer <token>`, never echo the value.
            if not header.startswith("Bearer "):
                raise ServiceError(401, "unauthorized")
            token = header[len("Bearer ") :]
            if not token or any(char.isspace() for char in token):
                raise ServiceError(401, "unauthorized")
            context = AuthContext(config.scopes_for(token), presented_identity)
            if context.scopes is None or not context.scopes:
                raise ServiceError(401, "unauthorized")
            if context.identity is None:
                raise ServiceError(401, "identity_required")
            expected = config.token_identities.get(token)
            if not expected or not hmac.compare_digest(context.identity, expected):
                raise ServiceError(403, "identity_mismatch")
            if scope not in context.scopes:
                raise ServiceError(403, "insufficient_scope", f"requires {scope}")

        def _read_body(self) -> dict[str, Any] | None:
            raw_length = self.headers.get("Content-Length", "0")
            try:
                length = int(raw_length)
            except ValueError as exc:
                raise ServiceError(400, "invalid_content_length") from exc
            if length <= 0:
                return {}
            if length > MAX_BODY:
                raise ServiceError(413, "body_too_large")
            raw = self.rfile.read(length)
            try:
                parsed = json.loads(raw)
            except (ValueError, UnicodeDecodeError) as exc:
                raise ServiceError(400, "invalid_json") from exc
            if not isinstance(parsed, dict):
                raise ServiceError(400, "body_must_be_object")
            return parsed

        def _send(self, status: int, payload: Any) -> None:
            if isinstance(payload, RawResponse):
                encoded = payload.body.encode("utf-8")
                content_type = payload.content_type
            else:
                encoded = json.dumps(payload, sort_keys=True).encode("utf-8")
                content_type = "application/json; charset=utf-8"
            self.send_response(status)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(encoded)))
            origin = self._allowed_verify_origin()
            if origin is not None:
                self._send_cors_headers(origin)
            if status >= 400:
                # Error paths may reject before reading the body; a keep-alive
                # connection would then desynchronise on the unread bytes.
                self.send_header("Connection", "close")
                self.close_connection = True
            self.end_headers()
            self.wfile.write(encoded)

        def _dispatch(self, method: str) -> None:
            try:
                self.peer_identity = self._extract_peer_identity()
                raw_path = urlparse(self.path).path
                query = parse_qs(urlparse(self.path).query, keep_blank_values=True)
                configured_identities = set(config.token_identities.values())
                shell_only = (
                    config.auth_mode == AUTH_MODE_IDENTITY
                    and method == "GET"
                    and raw_path == "/ui"
                    and bool(self.peer_identity)
                    and self.peer_identity in configured_identities
                )
                if not shell_only:
                    self._check_auth(required_scope(method, raw_path), self.peer_identity)
                # /ui is a static shell with no embedded token or Guardian data.
                # Its own API calls still require the scoped bearer token and the
                # matching client certificate, so a certificated browser can load
                # the shell without a navigation-time Authorization header.
                body = self._read_body() if method == "POST" else None
                payload, status = app.route(method, raw_path, body, query)
                self._send(status, payload)
            except ServiceError as exc:
                self._send(
                    exc.status,
                    {
                        "error": exc.code,
                        "reason": exc.code,
                        "detail": exc.detail,
                        **exc.extra,
                    },
                )
            except Exception as exc:  # pragma: no cover - defensive
                self._send(500, {"error": "internal_error", "reason": "internal_error", "detail": str(exc)})

    return GuardianHandler
