"""Canonical intent contract for TrustClaw AEGIS.

BOTH runtimes (Python Guardian, TypeScript Brain) must produce the exact same
canonical JSON bytes for the same intent. That is the foundation of the
hash-bound capability system. Do not relax these rules without updating the
shared test vectors in packages/trust-protocol/test-vectors.json.

Canonicalization rules:
  * object keys sorted by Unicode code point
  * no insignificant whitespace
  * strings emitted with ensure_ascii=False (raw UTF-8)
  * only integers are allowed for numbers (no floats: avoid float-format drift)
  * no NaN / Infinity / lone surrogates
"""

from __future__ import annotations

import hashlib
import json
import re
from typing import Any

SCHEMA_VERSION = "aegis.intent/v1"
RISK_LEVELS = ("low", "medium", "high", "critical")

FIELDS = (
    "schema_version",
    "run_id",
    "agent_id",
    "tool",
    "action_class",
    "args",
    "target",
    "risk",
    "policy_version",
    "nonce",
    "issued_at",
    "expiry",
)
_REQUIRED_STRINGS = (
    "run_id",
    "agent_id",
    "tool",
    "action_class",
    "target",
    "policy_version",
)
_NONCE_RE = re.compile(r"^[0-9a-f]{32}$")


class ContractError(ValueError):
    """Raised when an intent violates the canonical contract."""


def canonicalize(value: Any) -> str:
    """Serialize value to the AEGIS canonical JSON string."""
    if value is None:
        return "null"
    if value is True:
        return "true"
    if value is False:
        return "false"
    if isinstance(value, int):
        if isinstance(value, bool):  # defensive: handled above
            raise ContractError("booleans are not integers")
        return str(value)
    if isinstance(value, float):
        raise ContractError("floating point numbers are not allowed in canonical values")
    if isinstance(value, str):
        if any(0xD800 <= ord(ch) <= 0xDFFF for ch in value):
            raise ContractError("lone surrogates are not allowed")
        return json.dumps(value, ensure_ascii=False, separators=(",", ":"))
    if isinstance(value, (list, tuple)):
        return "[" + ",".join(canonicalize(item) for item in value) + "]"
    if isinstance(value, dict):
        parts: list[str] = []
        for key in sorted(value.keys()):
            if not isinstance(key, str):
                raise ContractError("object keys must be strings")
            parts.append(
                json.dumps(key, ensure_ascii=False, separators=(",", ":"))
                + ":"
                + canonicalize(value[key])
            )
        return "{" + ",".join(parts) + "}"
    raise ContractError(f"unsupported canonical value type: {type(value).__name__}")


def validate_intent(data: Any) -> dict[str, Any]:
    """Validate and return a normalized intent dict (extra fields rejected)."""
    if not isinstance(data, dict):
        raise ContractError("intent must be an object")

    unknown = set(data.keys()) - set(FIELDS)
    if unknown:
        raise ContractError(f"unknown intent fields: {sorted(unknown)}")
    missing = set(FIELDS) - set(data.keys())
    if missing:
        raise ContractError(f"missing intent fields: {sorted(missing)}")

    if data["schema_version"] != SCHEMA_VERSION:
        raise ContractError(f"schema_version must be {SCHEMA_VERSION!r}")

    for name in _REQUIRED_STRINGS:
        value = data[name]
        if not isinstance(value, str) or not value:
            raise ContractError(f"{name} must be a non-empty string")

    if not isinstance(data["args"], dict):
        raise ContractError("args must be an object")

    if data["risk"] not in RISK_LEVELS:
        raise ContractError(f"risk must be one of {RISK_LEVELS}")

    if not isinstance(data["nonce"], str) or not _NONCE_RE.fullmatch(data["nonce"]):
        raise ContractError("nonce must be 32 lowercase hex characters")

    for name in ("issued_at", "expiry"):
        value = data[name]
        if isinstance(value, bool) or not isinstance(value, int):
            raise ContractError(f"{name} must be an integer")
    if data["expiry"] <= data["issued_at"]:
        raise ContractError("expiry must be greater than issued_at")

    # Force canonicalizability at validation time so hashing can never fail later.
    canonicalize(data)
    return {name: data[name] for name in FIELDS}


def intent_hash(intent: dict[str, Any]) -> str:
    """SHA-256 of the canonical intent, lowercase hex."""
    return hashlib.sha256(canonicalize(validate_intent(intent)).encode("utf-8")).hexdigest()


__all__ = [
    "SCHEMA_VERSION",
    "RISK_LEVELS",
    "FIELDS",
    "ContractError",
    "canonicalize",
    "validate_intent",
    "intent_hash",
]
