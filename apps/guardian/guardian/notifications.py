"""Guardian-side approval notifications (webhook adapter for Telegram bridges).

The Guardian never puts a bot token or webhook secret in the Brain process. A
Telegram deployment can point this adapter at a small bridge that translates the
signed JSON payload into a Telegram message; no direct Telegram dependency is
required here.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import os
from dataclasses import dataclass
from typing import Any

from intent_schema import canonicalize

from .providers import assert_safe_url
from .providers.safe_http import safe_urlopen

_NOTIFY_LABEL = b"aegis.approval-webhook.v1"


@dataclass(frozen=True)
class WebhookConfig:
    url: str
    token: str | None = None
    allow_private: bool = False

    @classmethod
    def from_env(cls) -> "WebhookConfig | None":
        url = os.environ.get("AEGIS_APPROVAL_WEBHOOK_URL")
        if not url:
            return None
        return cls(
            url=url,
            token=os.environ.get("AEGIS_APPROVAL_WEBHOOK_TOKEN") or None,
            allow_private=os.environ.get("AEGIS_APPROVAL_WEBHOOK_ALLOW_PRIVATE", "").lower()
            in {"1", "true", "yes", "on"},
        )


class ApprovalNotifier:
    def __init__(self, master: bytes, config: WebhookConfig | None):
        self.key = hmac.new(master, _NOTIFY_LABEL, hashlib.sha256).digest()
        self.config = config

    def notify(self, summary: dict[str, Any]) -> dict[str, Any]:
        if self.config is None:
            return {"ok": True, "reason": "disabled", "delivered": False}
        payload = {
            "type": "approval_required",
            "summary": summary,
            "signature": hmac.new(
                self.key, canonicalize(summary).encode("utf-8"), hashlib.sha256
            ).hexdigest(),
        }
        encoded = canonicalize(payload).encode("utf-8")
        try:
            safe_url = assert_safe_url(
                self.config.url, allow_private=self.config.allow_private
            )
            headers = {"Content-Type": "application/json"}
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
                    raise RuntimeError(f"webhook returned {response.status}")
        except Exception as exc:
            return {"ok": False, "reason": "webhook_failed", "delivered": False, "detail": str(exc)}
        return {"ok": True, "reason": "ok", "delivered": True, "bytes": len(encoded)}


__all__ = ["ApprovalNotifier", "WebhookConfig"]
