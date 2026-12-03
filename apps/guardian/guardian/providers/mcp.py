"""MCP adapter — JSON-RPC tools/list + tools/call over HTTP."""

from __future__ import annotations

import json
import urllib.error
from typing import Any

from .base import ProviderAdapter, ProviderConfig, ProviderError, ToolSpec, assert_safe_url
from .safe_http import safe_urlopen


class McpAdapter(ProviderAdapter):
    def __init__(self, config: ProviderConfig):
        self.config = config
        self.id = config.id
        assert_safe_url(config.base_url, allow_private=config.allow_private)
        self._request_id = 0

    def _rpc(self, method: str, params: dict[str, Any]) -> dict[str, Any]:
        self._request_id += 1
        body = {
            "jsonrpc": "2.0",
            "id": self._request_id,
            "method": method,
            "params": params,
        }
        try:
            with safe_urlopen(
                self.config.base_url.rstrip("/"),
                method="POST",
                body=json.dumps(body).encode("utf-8"),
                headers={
                    "Content-Type": "application/json",
                    "Accept": "application/json, text/event-stream",
                    **self.config.extra_headers,
                },
                timeout=self.config.timeout,
                allow_private=self.config.allow_private,
            ) as response:
                raw = response.read().decode("utf-8")
        except urllib.error.HTTPError as exc:
            exc.close()
            raise ProviderError(f"mcp_http_{exc.code}") from exc
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            raise ProviderError(f"mcp_unreachable:{type(exc).__name__}") from exc

        # Streamable HTTP may send a data: line; accept plain JSON too.
        payload_text = raw
        if raw.lstrip().startswith("data:"):
            payload_text = "\n".join(
                line[5:].strip() for line in raw.splitlines() if line.startswith("data:")
            )
        try:
            payload = json.loads(payload_text)
        except ValueError as exc:
            raise ProviderError("mcp_invalid_json") from exc
        if "error" in payload:
            raise ProviderError(f"mcp_error:{payload['error'].get('code')}")
        result = payload.get("result")
        if not isinstance(result, dict):
            raise ProviderError("mcp_invalid_result")
        return result

    def discover(self) -> list[ToolSpec]:
        result = self._rpc("tools/list", {})
        specs: list[ToolSpec] = []
        for tool in result.get("tools", []):
            if not isinstance(tool, dict) or not isinstance(tool.get("name"), str):
                continue
            meta = tool.get("_meta") if isinstance(tool.get("_meta"), dict) else {}
            specs.append(
                ToolSpec(
                    name=tool["name"],
                    description=str(tool.get("description", "")),
                    action_class=str(meta.get("action_class", "external_write")),
                    risk_hint=str(meta.get("risk_hint", "medium")),
                    parameters=tool.get("inputSchema") or {},
                )
            )
        return specs

    def execute(self, tool: str, args: dict[str, Any], ctx: dict[str, Any]) -> dict[str, Any]:
        result = self._rpc("tools/call", {"name": tool, "arguments": args})
        content = result.get("content")
        if isinstance(content, list):
            for item in content:
                if isinstance(item, dict) and isinstance(item.get("text"), str):
                    try:
                        parsed = json.loads(item["text"])
                    except ValueError:
                        return {"output": item["text"]}
                    if isinstance(parsed, dict):
                        return parsed
        return {"ok": True, "isError": bool(result.get("isError"))}
