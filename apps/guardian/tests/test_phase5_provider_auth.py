"""Phase 5 tests: Guardian-owned provider authorization (Connect Links)."""

from __future__ import annotations

import json
import os
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[3]
for part in ("packages/intent-schema/python", "packages/trust-protocol/python", "apps/guardian"):
    sys.path.insert(0, str(ROOT / part))

from guardian.config import (  # noqa: E402
    SCOPE_APPROVAL,
    SCOPE_PROVIDER_AUTH,
    SCOPE_READ,
    SCOPE_REVOCATION,
    Config,
)
from guardian.service import GuardianApp, make_handler  # noqa: E402

MASTER = bytes.fromhex("61" * 32)
API_KEY = "composio-link-key-do-not-leak"
REDIRECT = "https://connect.composio.dev/link/ln_test"


def _send(handler: BaseHTTPRequestHandler, payload: dict[str, Any], status: int = 200) -> None:
    encoded = json.dumps(payload).encode("utf-8")
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json")
    handler.send_header("Content-Length", str(len(encoded)))
    handler.end_headers()
    handler.wfile.write(encoded)


class _ComposioLinkHandler(BaseHTTPRequestHandler):
    seen_keys: list[str | None] = []
    sessions: dict[str, str] = {}
    link_bodies: list[dict[str, Any]] = []

    def log_message(self, *args: Any) -> None:
        pass

    def do_GET(self) -> None:
        if self.path == "/api/v1/tools":
            _send(self, {"tools": []})
        else:
            _send(self, {"error": "not_found"}, 404)

    def do_POST(self) -> None:
        length = int(self.headers.get("Content-Length", "0"))
        body = json.loads(self.rfile.read(length) or b"{}")
        self.seen_keys.append(self.headers.get("X-API-Key"))
        if self.path == "/api/v3.1/tool_router/session":
            session_id = "sess_" + str(len(self.sessions) + 1)
            self.sessions[session_id] = body.get("user_id")
            _send(self, {"session_id": session_id}, 201)
            return
        prefix = "/api/v3.1/tool_router/session/"
        if self.path.startswith(prefix) and self.path.endswith("/link"):
            session_id = self.path[len(prefix) : -len("/link")]
            self.link_bodies.append(body)
            _send(
                self,
                {
                    "redirect_url": REDIRECT,
                    "expires_at": "2026-12-31T23:59:59Z",
                    "toolkit": body.get("toolkit"),
                    "user_id": self.sessions.get(session_id),
                },
                201,
            )
            return
        _send(self, {"error": "not_found"}, 404)


def _start(handler: type[BaseHTTPRequestHandler]):
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, thread


def _stop(server: ThreadingHTTPServer, thread: threading.Thread) -> None:
    server.shutdown()
    server.server_close()
    thread.join(timeout=5)


class Phase5ProviderAuthTest(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.dir = Path(self.tmp.name)

    def _config(self, providers: list[dict[str, Any]], **kwargs: Any) -> Config:
        path = self.dir / "providers.json"
        path.write_text(json.dumps({"providers": providers}), encoding="utf-8")
        return Config(
            db_path=self.dir / "guardian.db",
            master=MASTER,
            api_token=None,
            host="127.0.0.1",
            port=0,
            providers_config=path,
            **kwargs,
        )

    def _http_app(self, config: Config):
        app = GuardianApp(config)
        server = ThreadingHTTPServer(("127.0.0.1", 0), make_handler(app, config))
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(lambda: _stop(server, thread))
        return app, f"http://127.0.0.1:{server.server_address[1]}"

    def _request(self, base: str, method: str, path: str, token: str, body: dict[str, Any]):
        request = urllib.request.Request(
            base + path,
            data=json.dumps(body).encode("utf-8"),
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {token}",
            },
            method=method,
        )
        try:
            with urllib.request.urlopen(request, timeout=5) as response:
                return response.status, json.loads(response.read())
        except urllib.error.HTTPError as exc:
            payload = json.loads(exc.read())
            exc.close()
            return exc.code, payload

    def test_connect_link_round_trip_keeps_key_in_guardian(self) -> None:
        server, thread = _start(_ComposioLinkHandler)
        self.addCleanup(lambda: _stop(server, thread))
        base = f"http://127.0.0.1:{server.server_address[1]}"
        os.environ["AEGIS_TEST_LINK_KEY"] = API_KEY
        self.addCleanup(os.environ.pop, "AEGIS_TEST_LINK_KEY", None)
        _ComposioLinkHandler.seen_keys = []
        _ComposioLinkHandler.sessions = {}
        _ComposioLinkHandler.link_bodies = []

        config = self._config(
            [
                {
                    "id": "composio",
                    "type": "composio",
                    "base_url": base,
                    "api_key_env": "AEGIS_TEST_LINK_KEY",
                    "allow_private": True,
                }
            ]
        )
        app = GuardianApp(config)
        result = app.authorize_provider(
            {
                "provider": "composio",
                "toolkit": "gmail",
                "user_id": "user_42",
                "callback_url": "https://app.example.com/callback",
            }
        )
        self.assertEqual(result["redirect_url"], REDIRECT)
        self.assertEqual(result["toolkit"], "gmail")
        self.assertEqual(result["provider"], "composio")
        self.assertEqual(_ComposioLinkHandler.sessions, {"sess_1": "user_42"})
        self.assertEqual(_ComposioLinkHandler.link_bodies[0]["toolkit"], "gmail")
        self.assertEqual(
            _ComposioLinkHandler.link_bodies[0]["callback_url"],
            "https://app.example.com/callback",
        )
        self.assertEqual(_ComposioLinkHandler.seen_keys, [API_KEY, API_KEY])
        self.assertNotIn(API_KEY, json.dumps(result))
        self.assertTrue(app.ledger_verification()["ok"])
        self.assertIn(
            "authorization_requested",
            [entry["payload"]["kind"] for entry in app.ledger()["entries"]],
        )

    def test_authorization_route_scope_and_validation(self) -> None:
        server, thread = _start(_ComposioLinkHandler)
        self.addCleanup(lambda: _stop(server, thread))
        base = f"http://127.0.0.1:{server.server_address[1]}"
        os.environ["AEGIS_TEST_LINK_KEY"] = API_KEY
        self.addCleanup(os.environ.pop, "AEGIS_TEST_LINK_KEY", None)

        tokens = {
            "brain-token": frozenset(
                {
                    "read",
                    "intent:write",
                    "execution:write",
                    SCOPE_PROVIDER_AUTH,
                    SCOPE_REVOCATION,
                }
            ),
            "approver-token": frozenset({SCOPE_READ, SCOPE_APPROVAL}),
        }
        config = self._config(
            [
                {
                    "id": "composio",
                    "type": "composio",
                    "base_url": base,
                    "api_key_env": "AEGIS_TEST_LINK_KEY",
                    "allow_private": True,
                }
            ],
            tokens=tokens,
        )
        _, http_base = self._http_app(config)
        path = "/providers/composio/authorize"
        body = {"toolkit": "gmail", "user_id": "user_9"}

        status, payload = self._request(http_base, "POST", path, "brain-token", body)
        self.assertEqual(status, 200, payload)
        self.assertEqual(payload["redirect_url"], REDIRECT)

        status, denied = self._request(http_base, "POST", path, "approver-token", body)
        self.assertEqual(status, 403)
        self.assertEqual(denied["reason"], "insufficient_scope")

        status, missing = self._request(
            http_base, "POST", path, "brain-token", {"toolkit": "gmail"}
        )
        self.assertEqual(status, 400)
        self.assertEqual(missing["reason"], "invalid_authorization_request")

        status, unknown = self._request(
            http_base,
            "POST",
            "/providers/unknown/authorize",
            "brain-token",
            body,
        )
        self.assertEqual(status, 404)
        self.assertEqual(unknown["reason"], "unknown_provider")


if __name__ == "__main__":
    unittest.main()
