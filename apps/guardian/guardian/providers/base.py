"""Provider adapter contract and shared SSRF guard."""

from __future__ import annotations

import ipaddress
from dataclasses import dataclass, field
from typing import Any
from urllib.parse import urlparse


class ProviderError(Exception):
    """Raised before any side effect when a provider call is not permitted."""


@dataclass(frozen=True)
class ToolSpec:
    name: str
    description: str
    action_class: str
    risk_hint: str
    parameters: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class ProviderConfig:
    id: str
    type: str
    base_url: str = ""
    discover_path: str = ""
    execute_path: str = ""
    api_key_env: str = ""
    api_key_header: str = "X-API-Key"
    allow_private: bool = False
    timeout: float = 5.0
    manifest: str = ""
    extra_headers: dict[str, str] = field(default_factory=dict)


def assert_safe_url(url: str, *, allow_private: bool = False) -> str:
    """Block obvious SSRF targets before any provider request is sent."""
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https"):
        raise ProviderError(f"unsafe_scheme:{parsed.scheme}")
    host = parsed.hostname
    if not host:
        raise ProviderError("missing_host")
    try:
        address = ipaddress.ip_address(host)
    except ValueError:
        # Hostnames require DNS resolution; deployments should pair this with
        # egress firewall rules. We reject the obvious literal targets here.
        if host.lower() in {"localhost", "metadata.google.internal"}:
            if not allow_private:
                raise ProviderError("private_address_blocked")
        return url
    if (
        address.is_private
        or address.is_loopback
        or address.is_link_local
        or address.is_reserved
        or address.is_multicast
        or address.is_unspecified
    ):
        if not allow_private:
            raise ProviderError("private_address_blocked")
    return url


class ProviderAdapter:
    id: str = "base"
    # Only adapters that can verify provider-side accounts may take part in
    # connection custody. Destructure calls are never attempted by default.
    supports_connections: bool = False

    def discover(self) -> list[ToolSpec]:
        raise NotImplementedError

    def execute(self, tool: str, args: dict[str, Any], ctx: dict[str, Any]) -> dict[str, Any]:
        raise NotImplementedError

    def authorize(
        self, toolkit: str, user_id: str, ctx: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        """Return a hosted Connect Link. Credentials stay in this process."""
        raise NotImplementedError

    def configured(self) -> bool:
        return True

    def list_connections(self, agent_id: str, toolkit: str) -> list[dict[str, Any]]:
        """Return verified, secret-free connected-account summaries."""
        raise NotImplementedError

    def get_connection(self, connected_account_id: str) -> dict[str, Any] | None:
        """Return one verified account summary, or None when it is not found."""
        raise NotImplementedError

    def revoke_connection(self, connected_account_id: str) -> dict[str, Any]:
        """Best-effort provider-side revoke; must not expose raw errors."""
        raise NotImplementedError

    def delete_connection(self, connected_account_id: str) -> dict[str, Any]:
        """Delete a verified account, revoking on delete at the provider."""
        raise NotImplementedError
