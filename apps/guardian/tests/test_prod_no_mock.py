"""Production tool-registry contract: no deterministic local mocks by default.

Dev mode keeps the offline tools so the complete gate path remains testable
without external credentials. Identity mode (the production contract) must fail
closed and expose only real provider adapters, otherwise a deployment can
report a successful side effect for an action that never left the process.
"""

from __future__ import annotations

import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from guardian.config import (
    AUTH_MODE_DEV,
    AUTH_MODE_IDENTITY,
    Config,
    load_config,
)
from guardian.providers import build_provider_registry


def _identity_config(**overrides: object) -> Config:
    values: dict[str, object] = {
        "db_path": Path("guardian.db"),
        "master": b"0" * 32,
        "api_token": None,
        "host": "127.0.0.1",
        "port": 8787,
        "auth_mode": AUTH_MODE_IDENTITY,
        **overrides,
    }
    return Config(**values)  # type: ignore[arg-type]


class ProductionToolRegistryTest(unittest.TestCase):
    def test_identity_mode_defaults_local_tools_off(self) -> None:
        config = _identity_config()
        self.assertFalse(config.allow_local_tools)
        registry = build_provider_registry(config)
        names = {tool["name"] for tool in registry.tools()}
        self.assertNotIn("composio.gmail_send_email", names)
        self.assertNotIn("news.get_latest", names)
        self.assertNotIn("state.set", names)

    def test_dev_mode_keeps_deterministic_local_tools(self) -> None:
        config = Config(
            db_path=Path("guardian.db"),
            master=b"0" * 32,
            api_token=None,
            host="127.0.0.1",
            port=8787,
            auth_mode=AUTH_MODE_DEV,
        )
        self.assertTrue(config.allow_local_tools)
        names = {tool["name"] for tool in build_provider_registry(config).tools()}
        self.assertIn("news.get_latest", names)
        self.assertIn("state.set", names)

    def test_identity_mode_can_explicitly_opt_in_for_migration(self) -> None:
        config = _identity_config(allow_local_tools=True)
        names = {tool["name"] for tool in build_provider_registry(config).tools()}
        self.assertIn("news.get_latest", names)

    def test_load_config_defaults_follow_auth_mode(self) -> None:
        with tempfile.TemporaryDirectory() as temp:
            with patch.dict(
                os.environ,
                {
                    "AEGIS_MASTER_KEY_HEX": "11" * 32,
                    "AEGIS_DB_PATH": str(Path(temp) / "guardian.db"),
                    "AEGIS_AUTH_MODE": AUTH_MODE_IDENTITY,
                },
                clear=True,
            ):
                self.assertFalse(load_config().allow_local_tools)
            with patch.dict(
                os.environ,
                {
                    "AEGIS_MASTER_KEY_HEX": "11" * 32,
                    "AEGIS_DB_PATH": str(Path(temp) / "guardian.db"),
                    "AEGIS_AUTH_MODE": AUTH_MODE_IDENTITY,
                    "AEGIS_ALLOW_LOCAL_TOOLS": "true",
                },
                clear=True,
            ):
                self.assertTrue(load_config().allow_local_tools)


if __name__ == "__main__":
    unittest.main()
