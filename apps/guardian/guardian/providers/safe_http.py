"""SSRF-resistant outbound HTTP for Guardian-owned network calls.

The hostname is resolved immediately before connection and the socket is
pinned to the validated address. That closes the check/connect DNS-rebinding
gap. Redirects are deliberately not followed: each new URL must be validated
by the caller as a separate request.
"""

from __future__ import annotations

import http.client
import ipaddress
import socket
import ssl
import urllib.error
from typing import Any
from urllib.parse import urlsplit

from .base import ProviderError, assert_safe_url


def _is_blocked(address: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    return (
        address.is_private
        or address.is_loopback
        or address.is_link_local
        or address.is_reserved
        or address.is_multicast
        or address.is_unspecified
    )


def resolve_endpoint(
    url: str, *, allow_private: bool = False
) -> tuple[str, int, str, str]:
    """Return (hostname, port, pinned_ip, scheme) after validating every answer."""
    assert_safe_url(url, allow_private=allow_private)
    parsed = urlsplit(url)
    if parsed.username or parsed.password:
        raise ProviderError("url_credentials_forbidden")
    host = parsed.hostname
    if not host:
        raise ProviderError("missing_host")
    scheme = parsed.scheme.lower()
    default_port = 443 if scheme == "https" else 80
    try:
        port = parsed.port or default_port
    except ValueError as exc:
        raise ProviderError("invalid_port") from exc

    try:
        answers = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    except (socket.gaierror, ValueError, OSError) as exc:
        raise ProviderError("dns_resolution_failed") from exc

    allowed: list[str] = []
    blocked_seen = False
    for answer in answers:
        answer_address = answer[4][0]
        ip_text = str(answer_address).split("%", 1)[0]
        try:
            address = ipaddress.ip_address(ip_text)
        except ValueError as exc:
            raise ProviderError("invalid_dns_answer") from exc
        if _is_blocked(address) and not allow_private:
            blocked_seen = True
        elif ip_text not in allowed:
            allowed.append(ip_text)

    if blocked_seen:
        # A mixed answer is rejected in full: an attacker must not get to pick
        # which address the client uses after validation.
        raise ProviderError("mixed_dns_answer_blocked" if allowed else "private_address_blocked")
    if not allowed:
        raise ProviderError("no_public_address")
    return host, port, allowed[0], scheme


class PinnedHTTPConnection(http.client.HTTPConnection):
    def __init__(
        self,
        host: str,
        port: int | None = None,
        *,
        address: str,
        timeout: float = 5.0,
    ) -> None:
        super().__init__(host, port, timeout=timeout)
        self._pinned_address = address

    def connect(self) -> None:
        self.sock = socket.create_connection(
            (self._pinned_address, self.port), self.timeout
        )


class PinnedHTTPSConnection(http.client.HTTPSConnection):
    def __init__(
        self,
        host: str,
        port: int | None = None,
        *,
        address: str,
        timeout: float = 5.0,
        context: ssl.SSLContext | None = None,
    ) -> None:
        super().__init__(host, port, timeout=timeout, context=context)
        self._pinned_address = address

    def connect(self) -> None:
        self.sock = socket.create_connection(
            (self._pinned_address, self.port), self.timeout
        )
        if self._tunnel_host:
            self._tunnel()
        # SNI and certificate verification use the original hostname even
        # though the TCP connection is pinned to the validated IP.
        self.sock = self._context.wrap_socket(self.sock, server_hostname=self.host)


class SafeResponse:
    """Small context-managed facade matching the urllib response usage in adapters."""

    def __init__(self, response: http.client.HTTPResponse, connection: Any) -> None:
        self._response = response
        self._connection = connection

    @property
    def status(self) -> int:
        return self._response.status

    def read(self, *args: Any, **kwargs: Any) -> bytes:
        return self._response.read(*args, **kwargs)

    def __enter__(self) -> "SafeResponse":
        return self

    def __exit__(self, *exc_info: Any) -> None:
        self._response.close()
        self._connection.close()


def safe_urlopen(
    url: str,
    *,
    method: str = "GET",
    body: bytes | None = None,
    headers: dict[str, str] | None = None,
    timeout: float = 5.0,
    allow_private: bool = False,
) -> SafeResponse:
    """Send one validated, pinned request. Never follows redirects."""
    host, port, address, scheme = resolve_endpoint(url, allow_private=allow_private)
    parsed = urlsplit(url)
    target = parsed.path or "/"
    if parsed.query:
        target = f"{target}?{parsed.query}"

    if scheme == "https":
        connection: Any = PinnedHTTPSConnection(
            host,
            port,
            address=address,
            timeout=timeout,
            context=ssl.create_default_context(),
        )
    else:
        connection = PinnedHTTPConnection(host, port, address=address, timeout=timeout)

    try:
        connection.request(method, target, body=body, headers=headers or {})
        response = connection.getresponse()
        if response.status >= 300:
            status = response.status
            reason = response.reason
            headers = response.msg
            response.close()
            connection.close()
            error = urllib.error.HTTPError(url, status, reason, headers, None)
            error.close()
            raise error
        return SafeResponse(response, connection)
    except urllib.error.HTTPError:
        raise
    except (OSError, http.client.HTTPException) as exc:
        connection.close()
        raise ProviderError(f"provider_unreachable:{type(exc).__name__}") from exc
    except Exception:
        connection.close()
        raise


__all__ = [
    "PinnedHTTPConnection",
    "PinnedHTTPSConnection",
    "SafeResponse",
    "resolve_endpoint",
    "safe_urlopen",
]
