"""Connector registry — the ONLY place where a tool can produce a side effect.

Phase 1 ships deterministic local mocks so the full gate path is testable.
Phase 2 replaces the Composio entry with a brokered proxy that still receives
only verified intents and capabilities.
"""

from __future__ import annotations

import hashlib
import json
from typing import Any, Callable

Executor = Callable[[dict[str, Any]], dict[str, Any]]


class ConnectorError(ValueError):
    pass


def _gmail_send(args: dict[str, Any]) -> dict[str, Any]:
    digest = hashlib.sha256(
        json.dumps(args, sort_keys=True, separators=(",", ":")).encode("utf-8")
    ).hexdigest()
    return {"message_id": "msg_" + digest[:12], "status": "sent", "to": args.get("to")}


def _news_latest(args: dict[str, Any]) -> dict[str, Any]:
    return {"headline": "AEGIS Phase 1 gated execution is live", "source": "mock"}


def _state_set(args: dict[str, Any]) -> dict[str, Any]:
    return {"ok": True, **args}


class ConnectorRegistry:
    def __init__(self) -> None:
        self._executors: dict[str, Executor] = {
            "composio.gmail_send_email": _gmail_send,
            "news.get_latest": _news_latest,
            "state.set": _state_set,
        }

    def register(self, tool: str, executor: Executor) -> None:
        self._executors[tool] = executor

    def has(self, tool: str) -> bool:
        return tool in self._executors

    def execute(self, intent: dict[str, Any]) -> dict[str, Any]:
        executor = self._executors.get(intent["tool"])
        if executor is None:
            raise ConnectorError(f"unknown_tool: {intent['tool']}")
        return executor(intent["args"])
