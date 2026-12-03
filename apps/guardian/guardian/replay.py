"""Deterministic, side-effect-free replay of recorded Guardian runs.

The replay is a verifier, not an executor: it never calls a provider and never
changes a nonce, approval or ledger entry. It reconstructs the expected run from
the stored intent, approval, capability state and ledger, then returns a stable
trace hash that can be compared across environments.
"""

from __future__ import annotations

import hashlib
from typing import TYPE_CHECKING, Any

from intent_schema import canonicalize, intent_hash, validate_intent
from trust_protocol import verify_ledger

if TYPE_CHECKING:  # pragma: no cover - typing only
    from .store import Store


def _failure(reason: str, **extra: Any) -> dict[str, Any]:
    return {
        "ok": False,
        "reason": reason,
        "dry_run": True,
        "executed": False,
        **extra,
    }


def replay_run(store: "Store", run_id: str) -> dict[str, Any]:
    """Verify that a recorded run matches its ledger and return a replay trace."""
    run = store.get_run(run_id)
    if run is None:
        return _failure("unknown_run", run_id=run_id)

    digest = run["intent_hash"]
    intent = store.get_intent(digest)
    if intent is None:
        return _failure("missing_intent", run_id=run_id, intent_hash=digest)

    try:
        validated = validate_intent(intent)
    except (TypeError, ValueError):
        return _failure("invalid_intent", run_id=run_id, intent_hash=digest)
    recomputed = intent_hash(validated)
    if recomputed != digest:
        return _failure("intent_hash_mismatch", run_id=run_id, intent_hash=digest)

    ledger = store.ledger_entries()
    verification = verify_ledger(ledger)
    if not verification["ok"]:
        return _failure(f"ledger_{verification['reason']}", run_id=run_id, intent_hash=digest)

    linked = [
        entry
        for entry in ledger
        if isinstance(entry.get("payload"), dict)
        and entry["payload"].get("intent_hash") == digest
    ]
    kinds = [entry["payload"].get("kind") for entry in linked]
    approval_seen = "approval" in kinds
    # A Guardian approval cancellation is recorded as a revocation, never as an
    # approval, so replay must still recognise the resulting approval row.
    cancellation_seen = any(
        entry["payload"].get("kind") == "revocation"
        and entry["payload"].get("target") == "approval"
        for entry in linked
    )
    consumed_seen = "capability_consumed" in kinds
    executions = [entry for entry in linked if entry["payload"].get("kind") == "execution"]
    execution_status = executions[-1]["payload"].get("status") if executions else None

    # Notification steps are operational side channels, not state transitions.
    actual_steps = [step["name"] for step in run["steps"] if step["name"] != "notify"]
    expected_steps = ["compile"]
    if approval_seen:
        expected_steps.append("approve")
    if execution_status is not None:
        expected_steps.append("execute")
    if actual_steps != expected_steps:
        return _failure(
            "step_sequence_mismatch",
            run_id=run_id,
            intent_hash=digest,
            expected=expected_steps,
            actual=actual_steps,
        )

    approval = store.get_approval(digest)
    if approval_seen and approval is None:
        return _failure("approval_record_missing", run_id=run_id, intent_hash=digest)
    if execution_status is not None and approval is None:
        return _failure("approval_missing", run_id=run_id, intent_hash=digest)
    if approval is not None and not (approval_seen or cancellation_seen):
        return _failure("approval_ledger_missing", run_id=run_id, intent_hash=digest)

    capability_state = store.capability_state(validated["nonce"])
    expected_capability = "consumed" if consumed_seen else "registered"
    if execution_status is not None and capability_state != "consumed":
        return _failure(
            "capability_state_mismatch",
            run_id=run_id,
            intent_hash=digest,
            expected=expected_capability,
            actual=capability_state,
        )

    if execution_status == "succeeded":
        expected_run_status = "succeeded"
    elif execution_status == "failed":
        expected_run_status = "failed"
    elif approval is not None and approval["decision"] == "declined":
        expected_run_status = "declined"
    elif approval is not None and approval["decision"] == "cancelled":
        expected_run_status = "cancelled"
    elif approval is not None and approval["decision"] == "approved":
        expected_run_status = "approved"
    else:
        expected_run_status = "pending_approval"
    if run["status"] != expected_run_status:
        return _failure(
            "run_status_mismatch",
            run_id=run_id,
            intent_hash=digest,
            expected=expected_run_status,
            actual=run["status"],
        )

    trace = {
        "run_id": run_id,
        "intent_hash": digest,
        "status": run["status"],
        "steps": [
            {"name": step["name"], "status": step["status"]} for step in run["steps"]
        ],
        "ledger_kinds": kinds,
        "capability_state": capability_state,
        "ledger_head": verification["head"],
    }
    trace_hash = hashlib.sha256(canonicalize(trace).encode("utf-8")).hexdigest()
    return {
        "ok": True,
        "reason": "ok",
        "dry_run": True,
        "executed": False,
        "run_id": run_id,
        "intent_hash": digest,
        "status": run["status"],
        "steps": trace["steps"],
        "ledger_head": verification["head"],
        "trace_hash": trace_hash,
    }


__all__ = ["replay_run"]
