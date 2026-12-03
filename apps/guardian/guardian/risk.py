"""Deterministic risk classification.

The Guardian assigns risk itself — it never trusts the risk hint supplied by the
Brain. A compromised Brain can only escalate risk here, never downgrade it.
Phase 2 replaces the rule table with the statistical autonomy engine, but the
`classify()` interface stays the same.
"""

from __future__ import annotations

from typing import Any

from intent_schema import RISK_LEVELS

_ORDER = {level: index for index, level in enumerate(RISK_LEVELS)}

_CRITICAL_TOKENS = ("payment", "transfer", "refund", "delete_account", "wire_")
_HIGH_TOKENS = (
    "send_email",
    "post_",
    "publish",
    "create_",
    "update_",
    "delete",
    "execute",
    "trade",
)
_READ_TOKENS = ("get_", "list_", "search_", "read_", "fetch_", "query_")

_CRITICAL_ACTIONS = {"payment", "destructive"}
_HIGH_ACTIONS = {"external_write", "publish", "mutate"}
_LOW_ACTIONS = {"read", "search"}


def classify(intent: dict[str, Any]) -> str:
    tool = str(intent.get("tool", "")).lower()
    action = str(intent.get("action_class", "")).lower()
    hint = str(intent.get("risk", "low")).lower()

    if hint not in _ORDER:
        hint = "medium"

    if any(token in tool for token in _CRITICAL_TOKENS) or action in _CRITICAL_ACTIONS:
        base = "critical"
    elif any(token in tool for token in _HIGH_TOKENS) or action in _HIGH_ACTIONS:
        base = "high"
    elif tool.startswith(_READ_TOKENS) or action in _LOW_ACTIONS:
        base = "low"
    else:
        base = "medium"

    return max(base, hint, key=lambda level: _ORDER[level])


def decision_for(risk: str) -> str:
    """low → auto-allow; everything else requires an explicit human approval."""
    return "allow" if risk == "low" else "require_approval"
