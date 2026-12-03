"""Deterministic local tools retained from Phase 1."""

from __future__ import annotations

from typing import Any

from ..connectors import ConnectorError, ConnectorRegistry
from .base import ProviderAdapter, ProviderError, ToolSpec

_LOCAL_TOOLS: dict[str, tuple[str, str, str]] = {
    "composio.gmail_send_email": ("Send an email (local deterministic adapter)", "external_write", "high"),
    "news.get_latest": ("Read the latest headline", "read", "low"),
    "state.set": ("Set a local state key", "mutate", "medium"),
}


class MockAdapter(ProviderAdapter):
    id = "local"

    def __init__(self) -> None:
        self.connectors = ConnectorRegistry()

    def discover(self) -> list[ToolSpec]:
        return [
            ToolSpec(
                name=name,
                description=description,
                action_class=action_class,
                risk_hint=risk_hint,
                parameters={"type": "object", "properties": {"args": {"type": "object"}}},
            )
            for name, (description, action_class, risk_hint) in _LOCAL_TOOLS.items()
        ]

    def execute(self, tool: str, args: dict[str, Any], ctx: dict[str, Any]) -> dict[str, Any]:
        try:
            return self.connectors.execute({"tool": tool, "args": args})
        except ConnectorError as exc:
            raise ProviderError(str(exc)) from exc
