"""TrustClaw AEGIS trust protocol: macaroon-style capabilities + Merkle ledger.

This is the enforcement core of the Guardian. Semantic compatibility with the
TypeScript implementation in ../typescript/index.mjs is verified by the shared
vectors in ../test-vectors.json (see scripts/check-contract.mjs).
"""

from __future__ import annotations

import hashlib
import hmac
from typing import Any
from urllib.parse import urlparse

from intent_schema import canonicalize, intent_hash, validate_intent

CAPABILITY_VERSION = 1
ROOT_LABEL = b"aegis.root-key.v1"
GENESIS_ROOT = hashlib.sha256(b"aegis.genesis.v1").hexdigest()

_BASE_CAVEAT_KEYS = (
    "intent_hash",
    "nonce",
    "issued_at",
    "expiry",
    "max_risk",
    "target",
    "run_id",
    "agent_id",
    "single_use",
)
# Extra caveats that may only be ADDED by attenuate_capability(). They narrow
# the capability and are never permitted to loosen a base caveat.
_ATTENUATION_KEYS = ("target_domain", "max_amount", "require_quorum")


def _hmac_sha256(key: bytes, message: str) -> bytes:
    return hmac.new(key, message.encode("utf-8"), hashlib.sha256).digest()


def _sha256_hex(message: str) -> str:
    return hashlib.sha256(message.encode("utf-8")).hexdigest()


def _root_key(master: bytes) -> bytes:
    if len(master) < 32:
        raise ValueError("master secret must be at least 32 bytes")
    return hmac.new(master, ROOT_LABEL, hashlib.sha256).digest()


def _result(ok: bool, reason: str = "ok") -> dict[str, Any]:
    return {"ok": ok, "reason": reason}


def _domain_of(target: Any) -> str:
    """Extract a comparable domain from gmail:, bank:, https:// or bare targets."""
    text = str(target)
    if "@" in text:
        return text.rsplit("@", 1)[1].split("/")[0].lower()
    if "://" in text:
        return (urlparse(text).hostname or "").lower()
    return text.split(":")[-1].split("/")[0].lower()


def _amount_of(intent: dict[str, Any]) -> int | None:
    args = intent.get("args")
    if not isinstance(args, dict):
        return None
    for key in ("amount", "total", "value", "amount_minor"):
        candidate = args.get(key)
        if isinstance(candidate, int) and not isinstance(candidate, bool):
            return candidate
    return None


# --------------------------------------------------------------------------- #
# Capabilities (attenuation-only macaroons)
# --------------------------------------------------------------------------- #


def issue_capability(master: bytes, intent: dict[str, Any]) -> dict[str, Any]:
    """Issue a single-use capability bound to the exact canonical intent."""
    intent = validate_intent(intent)
    digest = intent_hash(intent)
    mac = _hmac_sha256(_root_key(master), digest)
    caveats: list[dict[str, Any]] = [
        {"k": "intent_hash", "v": digest},
        {"k": "nonce", "v": intent["nonce"]},
        {"k": "issued_at", "v": intent["issued_at"]},
        {"k": "expiry", "v": intent["expiry"]},
        {"k": "max_risk", "v": intent["risk"]},
        {"k": "target", "v": intent["target"]},
        {"k": "run_id", "v": intent["run_id"]},
        {"k": "agent_id", "v": intent["agent_id"]},
        {"k": "single_use", "v": True},
    ]
    for caveat in caveats:
        mac = _hmac_sha256(mac, canonicalize(caveat))
    return {
        "v": CAPABILITY_VERSION,
        "identifier": digest,
        "caveats": caveats,
        "signature": mac.hex(),
    }


def verify_capability(
    master: bytes,
    capability: dict[str, Any],
    intent: dict[str, Any],
    *,
    now: int,
) -> dict[str, Any]:
    """Verify signature, caveats, expiry and exact intent binding."""
    if not isinstance(capability, dict) or capability.get("v") != CAPABILITY_VERSION:
        return _result(False, "unsupported_capability_version")

    caveats = capability.get("caveats")
    identifier = capability.get("identifier")
    signature = capability.get("signature")
    if not isinstance(caveats, list) or not isinstance(identifier, str) or not isinstance(signature, str):
        return _result(False, "malformed_capability")

    mac = _hmac_sha256(_root_key(master), identifier)
    values: dict[str, Any] = {}
    restrictions: dict[str, Any] = {}
    for caveat in caveats:
        if not isinstance(caveat, dict) or set(caveat.keys()) != {"k", "v"}:
            return _result(False, "malformed_caveat")
        key = caveat["k"]
        if key in _BASE_CAVEAT_KEYS:
            if key in values:
                return _result(False, "duplicate_or_unknown_caveat")
            values[key] = caveat["v"]
        elif key in _ATTENUATION_KEYS:
            if key in restrictions:
                return _result(False, "duplicate_or_unknown_caveat")
            restrictions[key] = caveat["v"]
        else:
            return _result(False, "duplicate_or_unknown_caveat")
        mac = _hmac_sha256(mac, canonicalize(caveat))

    if not hmac.compare_digest(mac.hex(), signature):
        return _result(False, "bad_signature")

    try:
        validated = validate_intent(intent)
    except ValueError:
        return _result(False, "invalid_intent")

    expected = intent_hash(validated)
    if identifier != expected:
        return _result(False, "identifier_mismatch")

    expected_values: dict[str, Any] = {
        "intent_hash": expected,
        "nonce": validated["nonce"],
        "issued_at": validated["issued_at"],
        "expiry": validated["expiry"],
        "max_risk": validated["risk"],
        "target": validated["target"],
        "run_id": validated["run_id"],
        "agent_id": validated["agent_id"],
        "single_use": True,
    }
    for key, value in expected_values.items():
        if key not in values or values[key] != value:
            return _result(False, f"caveat_mismatch:{key}")

    if values["expiry"] < now:
        return _result(False, "expired")

    # Attenuation restrictions are now ENFORCED, not merely signed.
    if "max_amount" in restrictions:
        limit = restrictions["max_amount"]
        amount = _amount_of(validated)
        if (
            not isinstance(limit, int)
            or isinstance(limit, bool)
            or amount is None
            or amount > limit
        ):
            return _result(False, "caveat_mismatch:max_amount")
    if "target_domain" in restrictions:
        allowed = str(restrictions["target_domain"]).lower().lstrip(".")
        domain = _domain_of(validated["target"])
        if not allowed or not domain or not (domain == allowed or domain.endswith("." + allowed)):
            return _result(False, "caveat_mismatch:target_domain")
    if "require_quorum" in restrictions:
        needed = restrictions["require_quorum"]
        if not isinstance(needed, int) or isinstance(needed, bool) or needed < 2:
            return _result(False, "caveat_mismatch:require_quorum")
        # The stateful distinct-approver check is performed by Guardian.execute.

    return _result(True)


def attenuate_capability(
    capability: dict[str, Any], caveat: dict[str, Any]
) -> dict[str, Any]:
    """Add a restriction without the master secret. Restrictions only."""
    if set(caveat.keys()) != {"k", "v"}:
        raise ValueError("caveat must have exactly k and v")
    if caveat["k"] not in _ATTENUATION_KEYS:
        raise ValueError("only restriction caveats may be added by attenuation")
    mac = _hmac_sha256(bytes.fromhex(capability["signature"]), canonicalize(caveat))
    return {
        "v": capability["v"],
        "identifier": capability["identifier"],
        "caveats": [*capability["caveats"], caveat],
        "signature": mac.hex(),
    }


# --------------------------------------------------------------------------- #
# Tamper-evident ledger
# --------------------------------------------------------------------------- #


def _entry_hash(entry: dict[str, Any]) -> str:
    return _sha256_hex(
        canonicalize(
            {
                "seq": entry["seq"],
                "prev_root": entry["prev_root"],
                "payload": entry["payload"],
            }
        )
    )


def _next_root(prev_root: str, digest: str) -> str:
    return _sha256_hex(f"{prev_root}:{digest}")


def append_entry(
    entries: list[dict[str, Any]], payload: dict[str, Any]
) -> list[dict[str, Any]]:
    """Append a payload and return the new immutable entry list."""
    seq = len(entries) + 1
    prev_root = entries[-1]["root"] if entries else GENESIS_ROOT
    digest = _entry_hash({"seq": seq, "prev_root": prev_root, "payload": payload})
    entry = {
        "seq": seq,
        "prev_root": prev_root,
        "payload": payload,
        "hash": digest,
        "root": _next_root(prev_root, digest),
    }
    return [*entries, entry]


def verify_ledger(entries: list[dict[str, Any]]) -> dict[str, Any]:
    """Recompute every hash and root; detect tampering, gaps and reordering."""
    prev_root = GENESIS_ROOT
    for index, entry in enumerate(entries, start=1):
        if entry.get("seq") != index:
            return _result(False, f"seq_mismatch_at_{index}")
        if entry.get("prev_root") != prev_root:
            return _result(False, f"broken_chain_at_{index}")
        digest = _entry_hash(entry)
        if entry.get("hash") != digest:
            return _result(False, f"hash_mismatch_at_{index}")
        root = _next_root(prev_root, digest)
        if entry.get("root") != root:
            return _result(False, f"root_mismatch_at_{index}")
        prev_root = root
    return {"ok": True, "reason": "ok", "head": prev_root, "length": len(entries)}


__all__ = [
    "CAPABILITY_VERSION",
    "GENESIS_ROOT",
    "issue_capability",
    "verify_capability",
    "attenuate_capability",
    "append_entry",
    "verify_ledger",
]
