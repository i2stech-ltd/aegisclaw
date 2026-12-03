"""Generic HTTP provider adapter — real network calls, Guardian-side credentials."""

from __future__ import annotations

import json
import os
import urllib.error
import urllib.parse
from typing import Any

from .base import ProviderAdapter, ProviderConfig, ProviderError, ToolSpec, assert_safe_url
from .safe_http import safe_urlopen


class HttpProviderAdapter(ProviderAdapter):
    def __init__(self, config: ProviderConfig):
        self.config = config
        self.id = config.id
        assert_safe_url(config.base_url, allow_private=config.allow_private)

    def configured(self) -> bool:
        secret_env = self.config.api_key_env
        return not secret_env or bool(os.environ.get(secret_env))

    def _headers(self) -> dict[str, str]:
        headers = {
            "Accept": "application/json",
            "Content-Type": "application/json",
            **self.config.extra_headers,
        }
        secret_env = self.config.api_key_env
        if secret_env:
            secret = os.environ.get(secret_env)
            if not secret:
                raise ProviderError(f"provider_not_configured:{secret_env}")
            headers[self.config.api_key_header] = secret
        return headers

    def _request(
        self,
        path: str,
        body: dict[str, Any] | None = None,
        method: str | None = None,
    ) -> dict[str, Any]:
        """Send one request using Guardian's key; GET/POST inference is preserved.

        An explicit method is required for DELETE-style provider operations so
        they cannot accidentally be re-encoded as POSTs. The SSRF guard and the
        secret injection below always run, regardless of method.
        """
        url = self.config.base_url.rstrip("/") + path
        assert_safe_url(url, allow_private=self.config.allow_private)
        payload = json.dumps(body).encode("utf-8") if body is not None else None
        try:
            with safe_urlopen(
                url,
                method=method or ("POST" if body is not None else "GET"),
                body=payload,
                headers=self._headers(),
                timeout=self.config.timeout,
                allow_private=self.config.allow_private,
            ) as response:
                raw = response.read()
        except urllib.error.HTTPError as exc:
            exc.close()
            raise ProviderError(f"provider_http_{exc.code}") from exc
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            raise ProviderError(f"provider_unreachable:{type(exc).__name__}") from exc
        try:
            parsed = json.loads(raw)
        except ValueError as exc:
            raise ProviderError("provider_invalid_json") from exc
        if not isinstance(parsed, dict):
            raise ProviderError("provider_invalid_response")
        return parsed

    def discover(self) -> list[ToolSpec]:
        if not self.config.discover_path:
            return []
        payload = self._request(self.config.discover_path)
        tools = payload.get("tools")
        if tools is None:
            # Composio REST v3.1 paginates tool catalogs under "items".
            tools = payload.get("items", [])
        if not isinstance(tools, list):
            return []
        specs: list[ToolSpec] = []
        for tool in tools:
            if not isinstance(tool, dict):
                continue
            name = tool.get("slug") or tool.get("name")
            if not isinstance(name, str) or not name:
                continue
            meta = tool.get("_meta") if isinstance(tool.get("_meta"), dict) else {}
            parameters = tool.get("parameters") or tool.get("input_parameters") or {}
            if not isinstance(parameters, dict):
                parameters = {}
            # Mirror Guardian's own read-prefix rules so safe reads can be
            # auto-allowed. An explicit _meta override always wins, and
            # classify() still escalates write-like slugs independently.
            action_slug = name.split("_", 1)[1] if "_" in name else name
            read_prefixes = ("GET_", "LIST_", "SEARCH_", "READ_", "FETCH_", "QUERY_")
            read_tool = (
                name.upper().startswith(read_prefixes)
                or action_slug.upper().startswith(read_prefixes)
            )
            action_class = meta.get("action_class")
            if not isinstance(action_class, str) or not action_class:
                action_class = "read" if read_tool else "external_write"
            risk_hint = meta.get("risk_hint")
            if not isinstance(risk_hint, str) or not risk_hint:
                risk_hint = "low" if read_tool else "medium"
            specs.append(
                ToolSpec(
                    name=name,
                    description=str(tool.get("description", "")),
                    action_class=action_class,
                    risk_hint=risk_hint,
                    parameters=parameters,
                )
            )
        return specs

    def execute(self, tool: str, args: dict[str, Any], ctx: dict[str, Any]) -> dict[str, Any]:
        path = self.config.execute_path.replace("{tool}", urllib.parse.quote(tool, safe=""))
        return self._request(
            path,
            {
                "tool": tool,
                "args": args,
                "run_id": ctx.get("run_id"),
                "intent_hash": ctx.get("intent_hash"),
                "agent_id": ctx.get("agent_id"),
                "connection_id": ctx.get("connection_id"),
            },
        )
