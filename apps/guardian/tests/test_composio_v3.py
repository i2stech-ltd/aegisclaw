"""Composio REST v3.1 catalog and session-execute compatibility."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path
from typing import Any
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[3]
for part in (
    "packages/intent-schema/python",
    "packages/trust-protocol/python",
    "apps/guardian",
):
    sys.path.insert(0, str(ROOT / part))

from guardian.providers.base import ProviderConfig  # noqa: E402
from guardian.providers.composio import ComposioAdapter  # noqa: E402
from guardian.providers.http import HttpProviderAdapter  # noqa: E402


V3_CONFIG = ProviderConfig(
    id="composio",
    type="composio",
    base_url="https://backend.composio.dev",
    discover_path="/api/v3.1/tools",
    api_key_env="AEGIS_COMPOSIO_API_KEY",
    api_key_header="x-api-key",
)


class ComposioV3DiscoveryTests(unittest.TestCase):
    def test_discover_accepts_v3_items_envelope(self) -> None:
        adapter = HttpProviderAdapter(V3_CONFIG)
        payload = {
            "items": [
                {
                    "slug": "CALCULATE_BMI",
                    "name": "Calculate BMI",
                    "description": "Compute body mass index",
                    "input_parameters": {
                        "type": "object",
                        "properties": {"height": {"type": "number"}},
                    },
                }
            ],
            "next_cursor": None,
        }
        with patch.object(adapter, "_request", return_value=payload):
            specs = adapter.discover()

        self.assertEqual(len(specs), 1)
        self.assertEqual(specs[0].name, "CALCULATE_BMI")
        self.assertEqual(specs[0].description, "Compute body mass index")
        self.assertEqual(specs[0].parameters, payload["items"][0]["input_parameters"])

    def test_read_slugs_are_classified_for_auto_allow(self) -> None:
        adapter = HttpProviderAdapter(V3_CONFIG)
        payload = {
            "items": [
                {"slug": "GITHUB_GET_THE_AUTHENTICATED_USER", "description": "read"},
                {"slug": "GITHUB_CREATE_ISSUE", "description": "write"},
            ]
        }
        with patch.object(adapter, "_request", return_value=payload):
            specs = adapter.discover()

        self.assertEqual(specs[0].action_class, "read")
        self.assertEqual(specs[0].risk_hint, "low")
        self.assertEqual(specs[1].action_class, "external_write")
        self.assertEqual(specs[1].risk_hint, "medium")

    def test_discover_still_accepts_legacy_tools_envelope(self) -> None:
        adapter = HttpProviderAdapter(V3_CONFIG)
        payload = {
            "tools": [
                {
                    "name": "composio.echo",
                    "description": "Legacy tool",
                    "parameters": {"value": {"type": "string"}},
                }
            ]
        }
        with patch.object(adapter, "_request", return_value=payload):
            specs = adapter.discover()

        self.assertEqual([spec.name for spec in specs], ["composio.echo"])
        self.assertEqual(specs[0].parameters, {"value": {"type": "string"}})


class ComposioV3ExecuteTests(unittest.TestCase):
    def test_execute_uses_tool_router_session(self) -> None:
        adapter = ComposioAdapter(V3_CONFIG)
        calls: list[tuple[str, dict[str, Any]]] = []

        def fake_request(path: str, body: dict[str, Any] | None = None) -> dict[str, Any]:
            nonlocal calls
            calls.append((path, body or {}))
            if path == ComposioAdapter.SESSION_PATH:
                return {"session_id": "sess_123"}
            return {"result_type": "completed", "data": {"ok": True}, "error": None}

        with patch.object(adapter, "_request", side_effect=fake_request):
            result = adapter.execute(
                "CALCULATE_BMI",
                {"height": 1.8},
                {"agent_id": "user_1", "connection_id": "conn_1"},
            )

        self.assertEqual(calls[0], ("/api/v3.1/tool_router/session", {"user_id": "user_1"}))
        self.assertEqual(
            calls[1][0], "/api/v3.1/tool_router/session/sess_123/execute"
        )
        self.assertEqual(calls[1][1]["tool_slug"], "CALCULATE_BMI")
        self.assertEqual(calls[1][1]["arguments"], {"height": 1.8})
        self.assertEqual(calls[1][1]["account"], "conn_1")
        self.assertEqual(result["result_type"], "completed")

    def test_legacy_config_keeps_generic_execute(self) -> None:
        legacy = ProviderConfig(
            id="composio",
            type="composio",
            base_url="http://127.0.0.1:9999",
            discover_path="/api/v1/tools",
            execute_path="/api/v1/tools/{tool}/execute",
            allow_private=True,
        )
        adapter = ComposioAdapter(legacy)
        calls: list[tuple[str, dict[str, Any]]] = []

        def fake_request(path: str, body: dict[str, Any] | None = None) -> dict[str, Any]:
            calls.append((path, body or {}))
            return {"ok": True}

        with patch.object(adapter, "_request", side_effect=fake_request):
            adapter.execute("composio.echo", {"value": "x"}, {"run_id": "r1"})

        self.assertEqual(calls[0][0], "/api/v1/tools/composio.echo/execute")
        self.assertEqual(calls[0][1]["args"], {"value": "x"})


if __name__ == "__main__":
    unittest.main()
