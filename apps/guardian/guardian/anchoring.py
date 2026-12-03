"""External ledger anchoring primitives.

An anchor is a signed checkpoint of a Merkle head. It can be delivered to a
local append-only file (useful on a laptop) or to an HTTP transparency-log
double (useful in a deployment). A separate 32-byte anchor key is recommended;
if it is absent the Guardian derives one from the master key, which is weaker
and is reported as such in the status output.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import time
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING, Any

from intent_schema import canonicalize
from trust_protocol import verify_ledger

from .providers import assert_safe_url
from .providers.safe_http import safe_urlopen

if TYPE_CHECKING:  # pragma: no cover - typing only
    from .store import Store

_ANCHOR_LABEL = b"aegis.anchor-key.v1"
_ANCHOR_VERSION = 1


@dataclass(frozen=True)
class AnchorConfig:
    enabled: bool
    mode: str
    target: str | None = None
    key_hex: str | None = None
    token: str | None = None
    allow_private: bool = False

    @property
    def derived_key(self) -> bool:
        return not self.key_hex

    @classmethod
    def from_env(cls) -> "AnchorConfig | None":
        path = os.environ.get("AEGIS_ANCHOR_PATH")
        url = os.environ.get("AEGIS_ANCHOR_URL")
        if not path and not url:
            return None
        if path and url:
            raise RuntimeError("set either AEGIS_ANCHOR_PATH or AEGIS_ANCHOR_URL, not both")
        raw_key = os.environ.get("AEGIS_ANCHOR_KEY_HEX") or None
        if raw_key:
            try:
                key = bytes.fromhex(raw_key)
            except ValueError as exc:
                raise RuntimeError("AEGIS_ANCHOR_KEY_HEX must be hexadecimal") from exc
            if len(key) < 32:
                raise RuntimeError("AEGIS_ANCHOR_KEY_HEX must be at least 32 bytes")
            raw_key = key.hex()
        return cls(
            enabled=True,
            mode="file" if path else "http",
            target=path or url,
            key_hex=raw_key,
            token=os.environ.get("AEGIS_ANCHOR_TOKEN") or None,
            allow_private=os.environ.get("AEGIS_ANCHOR_ALLOW_PRIVATE", "").lower()
            in {"1", "true", "yes", "on"},
        )


class AnchorManager:
    def __init__(self, store: "Store", master: bytes, config: AnchorConfig | None):
        self.store = store
        self.config = config
        if config is None:
            self.key = b""
        elif config.key_hex:
            self.key = bytes.fromhex(config.key_hex)
        else:
            self.key = hmac.new(master, _ANCHOR_LABEL, hashlib.sha256).digest()

    def status(self) -> dict[str, Any]:
        anchors = self.store.anchors()
        return {
            "enabled": self.config is not None,
            "mode": self.config.mode if self.config else None,
            "count": len(anchors),
            "last_seq": anchors[-1]["seq"] if anchors else 0,
            "key_source": "derived_from_master" if self.config and self.config.derived_key else (
                "separate_key" if self.config else "none"
            ),
        }

    def _signature(self, payload: dict[str, Any]) -> str:
        return hmac.new(
            self.key, canonicalize(payload).encode("utf-8"), hashlib.sha256
        ).hexdigest()

    def _deliver(self, record: dict[str, Any]) -> None:
        assert self.config and self.config.target
        encoded = canonicalize(record).encode("utf-8")
        if self.config.mode == "file":
            path = Path(self.config.target).expanduser()
            if not path.is_absolute():
                path = Path.cwd() / path
            path.parent.mkdir(parents=True, exist_ok=True)
            with path.open("ab") as handle:
                handle.write(encoded + b"\n")
                handle.flush()
                os.fsync(handle.fileno())
            return
        if self.config.mode == "http":
            safe_url = assert_safe_url(
                self.config.target, allow_private=self.config.allow_private
            )
            headers = {
                "Content-Type": "application/json",
                "X-AEGIS-ANCHOR-SIGNATURE": record["signature"],
            }
            if self.config.token:
                headers["Authorization"] = f"Bearer {self.config.token}"
            with safe_urlopen(
                safe_url,
                method="POST",
                body=encoded,
                headers=headers,
                timeout=5,
                allow_private=self.config.allow_private,
            ) as response:
                if response.status >= 400:
                    raise RuntimeError(f"anchor endpoint returned {response.status}")
            return
        raise RuntimeError(f"unsupported anchor mode: {self.config.mode}")

    def anchor(self) -> dict[str, Any]:
        if self.config is None:
            return {"ok": False, "reason": "anchoring_disabled", "delivered": False}
        entries = self.store.ledger_entries()
        verification = verify_ledger(entries)
        if not verification["ok"]:
            return {"ok": False, "reason": f"ledger_{verification['reason']}", "delivered": False}

        existing = self.store.anchors()
        sequence = len(existing) + 1
        payload = {
            "v": _ANCHOR_VERSION,
            "seq": sequence,
            "ledger_head": verification["head"],
            "ledger_length": verification["length"],
            "prev_anchor": existing[-1]["signature"] if existing else "genesis",
            "created_at": int(time.time()),
        }
        record = {"payload": payload, "signature": self._signature(payload), "seq": sequence}
        try:
            self._deliver(record)
        except Exception as exc:  # delivery failure must not create a local-only anchor
            return {
                "ok": False,
                "reason": "anchor_delivery_failed",
                "delivered": False,
                "detail": str(exc),
            }
        self.store.save_anchor(record)
        return {"ok": True, "reason": "ok", "delivered": True, "anchor": record}

    def verify(self) -> dict[str, Any]:
        anchors = self.store.anchors()
        if self.config is None:
            return {
                "ok": True,
                "reason": "disabled",
                "enabled": False,
                "count": 0,
                "verified": 0,
            }

        previous = "genesis"
        for index, record in enumerate(anchors, start=1):
            payload = record.get("payload")
            if not isinstance(payload, dict) or record.get("seq") != index:
                return self._verify_failure("anchor_sequence_mismatch", anchors, index)
            if payload.get("prev_anchor") != previous:
                return self._verify_failure("anchor_chain_broken", anchors, index)
            if not hmac.compare_digest(str(record.get("signature", "")), self._signature(payload)):
                return self._verify_failure("bad_anchor_signature", anchors, index)
            previous = str(record["signature"])

        entries = self.store.ledger_entries()
        ledger_verification = verify_ledger(entries)
        if not ledger_verification["ok"]:
            return {
                "ok": False,
                "reason": f"ledger_{ledger_verification['reason']}",
                "enabled": True,
                "count": len(anchors),
                "verified": len(anchors),
            }
        if anchors:
            latest = anchors[-1]["payload"]
            length = latest.get("ledger_length")
            if not isinstance(length, int) or length < 1 or length > len(entries):
                return self._verify_failure("anchored_ledger_truncated", anchors, len(anchors))
            prefix = verify_ledger(entries[:length])
            if not prefix["ok"]:
                return self._verify_failure(
                    f"anchored_ledger_{prefix['reason']}", anchors, len(anchors)
                )
            if prefix["head"] != latest.get("ledger_head"):
                return self._verify_failure("anchored_head_mismatch", anchors, len(anchors))

        return {
            "ok": True,
            "reason": "ok",
            "enabled": True,
            "count": len(anchors),
            "verified": len(anchors),
            "last_anchor_head": anchors[-1]["payload"]["ledger_head"] if anchors else None,
            "current_head": ledger_verification["head"],
            "head_is_current": bool(anchors)
            and anchors[-1]["payload"]["ledger_head"] == ledger_verification["head"],
        }

    @staticmethod
    def _verify_failure(
        reason: str, anchors: list[dict[str, Any]], index: int
    ) -> dict[str, Any]:
        return {
            "ok": False,
            "reason": reason,
            "enabled": True,
            "count": len(anchors),
            "verified": max(0, index - 1),
        }


__all__ = ["AnchorConfig", "AnchorManager"]
