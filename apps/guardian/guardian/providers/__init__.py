"""Provider adapters — the ONLY code allowed to call external tools.

Every adapter exposes metadata (discover) and a gated execution primitive
(execute). Credentials are resolved from the Guardian process environment and
never cross the wire to the Brain.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from .base import ProviderAdapter, ProviderConfig, ProviderError, ToolSpec, assert_safe_url
from .composio import ComposioAdapter
from .http import HttpProviderAdapter
from .mcp import McpAdapter
from .mock import MockAdapter
from .safe_http import resolve_endpoint, safe_urlopen
from .skill import SkillAdapter


def build_provider_registry(config: Any) -> "ProviderRegistry":
    """Build the registry from optional AEGIS_PROVIDERS_JSON configuration."""
    registry = ProviderRegistry()
    # Deterministic local tools are a dev/test convenience, not a production
    # capability. Identity mode defaults them to off so a deployment cannot
    # silently report success for work that never left the Guardian process.
    if getattr(config, "allow_local_tools", True):
        registry.add(MockAdapter())

    raw_path = getattr(config, "providers_config", None)
    if raw_path is None:
        return registry

    path = Path(raw_path)
    document = json.loads(path.read_text(encoding="utf-8"))
    entries = document.get("providers", []) if isinstance(document, dict) else document
    for entry in entries:
        provider = ProviderConfig(**entry)
        if provider.type == "composio":
            registry.add(ComposioAdapter(provider))
        elif provider.type == "mcp":
            registry.add(McpAdapter(provider))
        elif provider.type == "skill":
            registry.add(SkillAdapter(provider))
        elif provider.type == "http":
            registry.add(HttpProviderAdapter(provider))
        else:
            raise ProviderError(f"unknown_provider_type:{provider.type}")
    return registry


class ProviderRegistry:
    def __init__(self) -> None:
        self._adapters: dict[str, ProviderAdapter] = {}
        self._owner: dict[str, str] = {}

    def add(self, adapter: ProviderAdapter) -> None:
        if adapter.id in self._adapters:
            raise ProviderError(f"duplicate_provider:{adapter.id}")
        self._adapters[adapter.id] = adapter
        for spec in adapter.discover():
            if spec.name in self._owner:
                raise ProviderError(f"duplicate_tool:{spec.name}")
            self._owner[spec.name] = adapter.id

    def has(self, tool: str) -> bool:
        return tool in self._owner

    def providers(self) -> list[dict[str, Any]]:
        return [
            {
                "id": adapter.id,
                "type": type(adapter).__name__,
                "configured": adapter.configured(),
                "tools": len([n for n, p in self._owner.items() if p == adapter.id]),
            }
            for adapter in self._adapters.values()
        ]

    def tools(self, provider_id: str | None = None) -> list[dict[str, Any]]:
        result: list[dict[str, Any]] = []
        for adapter in self._adapters.values():
            if provider_id is not None and adapter.id != provider_id:
                continue
            for spec in adapter.discover():
                result.append(
                    {
                        "name": spec.name,
                        "provider": adapter.id,
                        "description": spec.description,
                        "action_class": spec.action_class,
                        "risk_hint": spec.risk_hint,
                        "parameters": spec.parameters,
                    }
                )
        return result

    def execute(self, tool: str, args: dict[str, Any], ctx: dict[str, Any]) -> dict[str, Any]:
        owner = self._owner.get(tool)
        if owner is None:
            raise ProviderError(f"unknown_tool:{tool}")
        return self._adapters[owner].execute(tool, args, ctx)

    def authorize(
        self,
        provider_id: str,
        toolkit: str,
        user_id: str,
        callback_url: str | None = None,
    ) -> dict[str, Any]:
        adapter = self._adapters.get(provider_id)
        if adapter is None:
            raise ProviderError(f"unknown_provider:{provider_id}")
        try:
            return adapter.authorize(toolkit, user_id, {"callback_url": callback_url})
        except NotImplementedError as exc:
            raise ProviderError(f"authorization_unsupported:{provider_id}") from exc

    # -- connection custody (Guardian-side credentials only) ---------------- #

    def _connection_adapter(self, provider_id: str) -> ProviderAdapter:
        adapter = self._adapters.get(provider_id)
        if adapter is None:
            raise ProviderError(f"unknown_provider:{provider_id}")
        if not getattr(adapter, "supports_connections", False):
            raise ProviderError(f"connections_unsupported:{provider_id}")
        return adapter

    def list_connections(
        self, provider_id: str, agent_id: str, toolkit: str
    ) -> list[dict[str, Any]]:
        adapter = self._connection_adapter(provider_id)
        try:
            return adapter.list_connections(agent_id, toolkit)
        except NotImplementedError as exc:
            raise ProviderError(f"connections_unsupported:{provider_id}") from exc

    def get_connection(self, provider_id: str, connected_account_id: str) -> dict[str, Any] | None:
        adapter = self._connection_adapter(provider_id)
        try:
            return adapter.get_connection(connected_account_id)
        except NotImplementedError as exc:
            raise ProviderError(f"connections_unsupported:{provider_id}") from exc

    def revoke_connection(self, provider_id: str, connected_account_id: str) -> dict[str, Any]:
        adapter = self._connection_adapter(provider_id)
        try:
            return adapter.revoke_connection(connected_account_id)
        except NotImplementedError as exc:
            raise ProviderError(f"connections_unsupported:{provider_id}") from exc

    def delete_connection(self, provider_id: str, connected_account_id: str) -> dict[str, Any]:
        adapter = self._connection_adapter(provider_id)
        try:
            return adapter.delete_connection(connected_account_id)
        except NotImplementedError as exc:
            raise ProviderError(f"connections_unsupported:{provider_id}") from exc


__all__ = [
    "ProviderAdapter",
    "ProviderConfig",
    "ProviderError",
    "ProviderRegistry",
    "ToolSpec",
    "assert_safe_url",
    "build_provider_registry",
]
