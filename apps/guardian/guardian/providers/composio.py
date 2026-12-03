"""Composio adapter — dynamic tool discovery with the API key kept in Guardian.

The endpoint shape mirrors Composio's REST tool discovery/execution model. It is
exercised in CI against a local fake Composio server (real HTTP, real adapter),
so the credential boundary is tested without needing a live account.
"""

from __future__ import annotations

import re
import urllib.parse
from typing import Any

from .base import ProviderConfig, ProviderError, assert_safe_url
from .http import HttpProviderAdapter

_CONNECTION_ID = re.compile(r"^[A-Za-z0-9_.:-]{1,128}$")


def _http_status(exc: ProviderError) -> int | None:
    match = re.fullmatch(r"provider_http_(\d{3})", str(exc))
    return int(match.group(1)) if match else None


def _string(value: Any) -> str | None:
    if not isinstance(value, str) or not value:
        return None
    return value


def _summary(row: Any) -> dict[str, Any] | None:
    """Reduce a provider account record to identity fields, never credentials."""
    if not isinstance(row, dict):
        return None
    toolkit = row.get("toolkit")
    toolkit_slug = None
    if isinstance(toolkit, dict):
        toolkit_slug = _string(toolkit.get("slug") or toolkit.get("name"))
    if toolkit_slug is None:
        toolkit_slug = _string(row.get("toolkit_slug"))
    user_id = row.get("user_id")
    if isinstance(user_id, dict):
        user_id = user_id.get("id") or user_id.get("external_id")
    account_id = _string(
        row.get("id") or row.get("nanoid") or row.get("connected_account_id")
    )
    if not account_id or not toolkit_slug:
        return None
    status = _string(row.get("status"))
    return {
        "connected_account_id": account_id,
        "status": status.upper() if status else None,
        "alias": _string(row.get("alias") or row.get("name")),
        "toolkit": toolkit_slug,
        "user_id": _string(user_id or row.get("userId") or row.get("external_user_id")),
    }


def _items(payload: Any) -> list[dict[str, Any]]:
    if not isinstance(payload, dict):
        return []
    candidates: list[Any] = [
        payload.get("items"),
        payload.get("connected_accounts"),
        payload.get("data"),
        payload.get("item"),
    ]
    data = payload.get("data")
    if isinstance(data, dict):
        candidates.extend([data.get("items"), data.get("connected_accounts"), data])
    for candidate in candidates:
        if isinstance(candidate, list):
            return [row for row in candidate if isinstance(row, dict)]
        if isinstance(candidate, dict) and candidate is not payload:
            return [candidate]
    return []


def _single_row(payload: Any) -> Any:
    """Unwrap the common single-account envelopes from v3.1."""
    if not isinstance(payload, dict):
        return None
    for key in ("item", "connected_account", "data", "account"):
        value = payload.get(key)
        if isinstance(value, dict):
            return value
        if isinstance(value, list) and value and isinstance(value[0], dict):
            return value[0]
    return payload


def _job_id(payload: Any) -> str | None:
    if not isinstance(payload, dict):
        return None
    data = payload.get("data") if isinstance(payload.get("data"), dict) else payload
    return _string(data.get("job_id") or data.get("revoke_job_id"))


class ComposioAdapter(HttpProviderAdapter):
    """Composio REST v3.1 discovery, execution and connection custody."""

    SESSION_PATH = "/api/v3.1/tool_router/session"
    LINK_PATH = "/api/v3.1/tool_router/session/{session_id}/link"
    EXECUTE_PATH = "/api/v3.1/tool_router/session/{session_id}/execute"
    CONNECTIONS_PATH = "/api/v3.1/connected_accounts"

    supports_connections = True

    def __init__(self, config: ProviderConfig):
        merged = ProviderConfig(
            id=config.id,
            type="composio",
            base_url=config.base_url or "https://api.composio.dev",
            discover_path=config.discover_path or "/api/v1/tools",
            execute_path=config.execute_path or "/api/v1/tools/{tool}/execute",
            api_key_env=config.api_key_env or "AEGIS_COMPOSIO_API_KEY",
            api_key_header=config.api_key_header or "x-api-key",
            allow_private=config.allow_private,
            timeout=config.timeout,
            extra_headers=config.extra_headers,
        )
        super().__init__(merged)

    def authorize(
        self, toolkit: str, user_id: str, ctx: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        """Create a Connect Link for one toolkit without exporting credentials.

        The Brain supplies a stable user id and a toolkit slug; Guardian supplies
        the API key. Only the resulting redirect URL crosses the boundary.
        """
        if not toolkit or not user_id:
            raise ProviderError("invalid_authorization_request")

        session = self._request(self.SESSION_PATH, {"user_id": user_id})
        session_id = session.get("session_id")
        if not isinstance(session_id, str) or not session_id:
            raise ProviderError("provider_invalid_session")

        link_body: dict[str, Any] = {"toolkit": toolkit}
        callback_url = (ctx or {}).get("callback_url")
        if callback_url:
            link_body["callback_url"] = callback_url
        path = self.LINK_PATH.format(session_id=urllib.parse.quote(session_id, safe=""))
        link = self._request(path, link_body)

        redirect_url = link.get("redirect_url")
        if not isinstance(redirect_url, str) or not redirect_url:
            raise ProviderError("provider_invalid_auth_link")
        parsed = urllib.parse.urlparse(redirect_url)
        if parsed.scheme not in ("http", "https"):
            raise ProviderError("invalid_auth_link_scheme")
        if parsed.scheme == "http" and not self.config.allow_private:
            raise ProviderError("insecure_auth_link")
        assert_safe_url(redirect_url, allow_private=self.config.allow_private)

        return {
            "provider": self.id,
            "toolkit": toolkit,
            "redirect_url": redirect_url,
            "expires_at": link.get("expires_at"),
        }

    def _uses_v3_router(self) -> bool:
        return self.config.discover_path.startswith("/api/v3.1/")

    def execute(
        self, tool: str, args: dict[str, Any], ctx: dict[str, Any]
    ) -> dict[str, Any]:
        """Execute through a v3.1 tool-router session when using the v3.1 catalog.

        Legacy local-double configurations keep the generic HTTP execute path so
        existing contract tests remain valid.
        """
        if not self._uses_v3_router():
            return super().execute(tool, args, ctx)

        slug = tool[len(self.id) + 1 :] if tool.startswith(f"{self.id}.") else tool
        user_id = ctx.get("agent_id") or ctx.get("user_id") or "aegis-agent"
        session = self._request(self.SESSION_PATH, {"user_id": user_id})
        session_id = session.get("session_id")
        if not isinstance(session_id, str) or not session_id:
            raise ProviderError("provider_invalid_session")

        body: dict[str, Any] = {"tool_slug": slug, "arguments": args}
        account = ctx.get("connection_id") or ctx.get("account")
        if isinstance(account, str) and account:
            body["account"] = account
        path = self.EXECUTE_PATH.format(
            session_id=urllib.parse.quote(session_id, safe="")
        )
        return self._request(path, body)

    # -- connected-account custody ------------------------------------------ #

    @staticmethod
    def _account_path(connected_account_id: str) -> str:
        if not isinstance(connected_account_id, str) or not _CONNECTION_ID.fullmatch(
            connected_account_id
        ):
            raise ProviderError("invalid_connection_id")
        return "%s/%s" % (
            ComposioAdapter.CONNECTIONS_PATH,
            urllib.parse.quote(connected_account_id, safe=""),
        )

    def list_connections(self, agent_id: str, toolkit: str) -> list[dict[str, Any]]:
        """List ACTIVE accounts for exactly this user and toolkit.

        Repeated-key encoding is official v3.1 form; the bracket form is a
        compatibility fallback for deployments that proxy the query differently.
        """
        if not agent_id or not toolkit:
            raise ProviderError("invalid_connection_query")
        filters = (
            ("user_ids", agent_id),
            ("toolkit_slugs", toolkit),
            ("statuses", "ACTIVE"),
            ("account_type", "ALL"),
        )
        plain = urllib.parse.urlencode(filters, doseq=True)
        bracket = urllib.parse.urlencode(
            [(f"{key}[]", value) for key, value in filters], doseq=True
        )
        rows = _items(self._request(f"{self.CONNECTIONS_PATH}?{plain}", method="GET"))
        if not rows:
            rows = _items(
                self._request(f"{self.CONNECTIONS_PATH}?{bracket}", method="GET")
            )

        verified: list[dict[str, Any]] = []
        for row in rows:
            item = _summary(row)
            if item is None or item["user_id"] != agent_id or item["toolkit"] != toolkit:
                continue  # never trust an unverified provider row
            if (item["status"] or "").upper() != "ACTIVE":
                continue
            verified.append(item)
        return verified

    def get_connection(self, connected_account_id: str) -> dict[str, Any] | None:
        path = self._account_path(connected_account_id)
        try:
            payload = self._request(path, method="GET")
        except ProviderError as exc:
            if _http_status(exc) == 404:
                return None
            raise
        summary = _summary(_single_row(payload))
        if summary is None:
            rows = _items(payload)
            summary = _summary(rows[0]) if rows else None
        return summary

    def revoke_connection(self, connected_account_id: str) -> dict[str, Any]:
        """Best-effort revoke. 400/500 are reported, not hidden or raised."""
        path = self._account_path(connected_account_id)
        try:
            payload = self._request(f"{path}/revoke", {}, method="POST")
        except ProviderError as exc:
            status = _http_status(exc)
            if status in (400, 500):
                return {
                    "ok": False,
                    "reason": "upstream_revoke_failed",
                    "http_status": status,
                    "revoke_job_id": None,
                }
            raise
        return {
            "ok": True,
            "reason": None,
            "http_status": None,
            "revoke_job_id": _job_id(payload),
        }

    def delete_connection(self, connected_account_id: str) -> dict[str, Any]:
        """Delete with revoke-on-delete; a 404 means already disconnected."""
        path = self._account_path(connected_account_id)
        try:
            self._request(f"{path}?revoke_on_delete=true", method="DELETE")
        except ProviderError as exc:
            if _http_status(exc) == 404:
                return {"ok": True, "already_deleted": True}
            raise
        return {"ok": True, "already_deleted": False}
