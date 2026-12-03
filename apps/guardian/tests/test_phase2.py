"""Phase 2 tests: real provider transports, scoped tokens, policy, quorum, autonomy."""

from __future__ import annotations

import json
import os
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[3]
for part in (
    "packages/intent-schema/python",
    "packages/trust-protocol/python",
    "apps/guardian",
):
    sys.path.insert(0, str(ROOT / part))

from guardian.autonomy import AutonomyConfig, AutonomyEngine, wilson_lower_bound  # noqa: E402
from guardian.config import Config  # noqa: E402
from guardian.providers import ProviderError, assert_safe_url  # noqa: E402
from guardian.service import GuardianApp, make_handler  # noqa: E402

MASTER = bytes.fromhex("61" * 32)
API_KEY = "composio-test-key-do-not-leak"


def _send(handler: BaseHTTPRequestHandler, payload: dict[str, Any], status: int = 200) -> None:
    encoded = json.dumps(payload).encode("utf-8")
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json")
    handler.send_header("Content-Length", str(len(encoded)))
    handler.end_headers()
    handler.wfile.write(encoded)


class _ComposioHandler(BaseHTTPRequestHandler):
    seen_keys: list[str | None] = []

    def log_message(self, *args: Any) -> None:
        pass

    def do_GET(self) -> None:
        if self.path == "/api/v1/tools":
            _send(
                self,
                {
                    "tools": [
                        {
                            "name": "composio.hubspot_create_contact",
                            "description": "Create a CRM contact",
                            "inputSchema": {"type": "object"},
                            "_meta": {"action_class": "external_write", "risk_hint": "high"},
                        },
                        {
                            "name": "composio.payment_send",
                            "description": "Send a payment",
                            "inputSchema": {"type": "object"},
                            "_meta": {"action_class": "critical", "risk_hint": "critical"},
                        },
                    ]
                },
            )
        else:
            _send(self, {"error": "not_found"}, 404)

    def do_POST(self) -> None:
        length = int(self.headers.get("Content-Length", "0"))
        body = json.loads(self.rfile.read(length) or b"{}")
        name = urllib.parse.unquote(self.path.split("/")[3])
        self.seen_keys.append(self.headers.get("X-API-Key"))
        _send(
            self,
            {
                "ok": True,
                "tool": name,
                "args": body.get("args"),
                "connection_id": body.get("connection_id"),
                "api_key_seen": self.headers.get("X-API-Key") == API_KEY,
            },
        )


class _McpHandler(BaseHTTPRequestHandler):
    def log_message(self, *args: Any) -> None:
        pass

    def do_POST(self) -> None:
        length = int(self.headers.get("Content-Length", "0"))
        body = json.loads(self.rfile.read(length))
        if body.get("method") == "tools/list":
            result = {
                "tools": [
                    {
                        "name": "mcp.search_web",
                        "description": "Search the web",
                        "inputSchema": {"type": "object"},
                        "_meta": {"action_class": "read", "risk_hint": "low"},
                    }
                ]
            }
        else:
            result = {
                "content": [
                    {
                        "type": "text",
                        "text": json.dumps({"ok": True, "called": body["params"]["name"]}),
                    }
                ]
            }
        _send(self, {"jsonrpc": "2.0", "id": body.get("id"), "result": result})


def _start(handler: type[BaseHTTPRequestHandler]):
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, thread


def _stop(server: ThreadingHTTPServer, thread: threading.Thread) -> None:
    server.shutdown()
    server.server_close()
    thread.join(timeout=5)


class Phase2ProviderTest(unittest.TestCase):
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

    def test_composio_http_provider_real_round_trip(self) -> None:
        server, thread = _start(_ComposioHandler)
        self.addCleanup(lambda: _stop(server, thread))
        base = f"http://127.0.0.1:{server.server_address[1]}"
        os.environ["AEGIS_TEST_COMPOSIO_KEY"] = API_KEY
        self.addCleanup(os.environ.pop, "AEGIS_TEST_COMPOSIO_KEY", None)

        config = self._config(
            [
                {
                    "id": "composio",
                    "type": "composio",
                    "base_url": base,
                    "api_key_env": "AEGIS_TEST_COMPOSIO_KEY",
                    "allow_private": True,
                }
            ]
        )
        app = GuardianApp(config)
        tools = app.providers.tools("composio")
        self.assertEqual(len(tools), 2)
        self.assertEqual(tools[0]["action_class"], "external_write")
        self.assertNotIn(API_KEY, json.dumps(tools))

        proposal = {
            "run_id": "run_composio",
            "agent_id": "user_1",
            "tool": "composio.hubspot_create_contact",
            "action_class": "external_write",
            "args": {"email": "buyer@example.com"},
            "target": "hubspot:buyer@example.com",
            "risk": "low",
        }
        compiled = app.compile(proposal)
        self.assertEqual(compiled["risk"], "high")
        self.assertNotIn("capability", compiled)
        approved = app.approve(
            {"intent_hash": compiled["intent_hash"], "approver": "human@example.com", "decision": "approved"}
        )
        outcome = app.execute(
            {"capability": approved["capability"], "intent": compiled["intent"]}
        )
        self.assertTrue(outcome["result"]["api_key_seen"])
        self.assertEqual(outcome["result"]["args"], {"email": "buyer@example.com"})
        self.assertTrue(app.ledger_verification()["ok"])

    def test_mcp_provider_json_rpc(self) -> None:
        server, thread = _start(_McpHandler)
        self.addCleanup(lambda: _stop(server, thread))
        base = f"http://127.0.0.1:{server.server_address[1]}"
        app = GuardianApp(
            self._config([{"id": "mcp", "type": "mcp", "base_url": base, "allow_private": True}])
        )
        tools = app.providers.tools("mcp")
        self.assertEqual(tools[0]["name"], "mcp.search_web")
        self.assertEqual(tools[0]["action_class"], "read")
        outcome = app.providers.execute(
            "mcp.search_web", {"q": "aegis"}, {"run_id": "r1"}
        )
        self.assertEqual(outcome, {"ok": True, "called": "mcp.search_web"})

    def test_openclaw_style_skill_provider(self) -> None:
        script = self.dir / "skill.py"
        script.write_text(
            "import json,sys\n"
            "data=json.load(sys.stdin)\n"
            "print(json.dumps({'ok': True, 'echo': data['args'], 'run_id': data.get('run_id')}))\n",
            encoding="utf-8",
        )
        manifest = self.dir / "skills.json"
        manifest.write_text(
            json.dumps(
                {
                    "skills": [
                        {
                            "name": "skills.summarize",
                            "command": [sys.executable, str(script)],
                            "description": "Local summarizer skill",
                            "action_class": "transform",
                            "risk_hint": "low",
                        }
                    ]
                }
            ),
            encoding="utf-8",
        )
        app = GuardianApp(
            self._config([{"id": "skills", "type": "skill", "manifest": str(manifest)}])
        )
        self.assertEqual(app.providers.tools("skills")[0]["name"], "skills.summarize")
        outcome = app.providers.execute(
            "skills.summarize", {"text": "hello"}, {"run_id": "r_skill"}
        )
        self.assertEqual(outcome["echo"], {"text": "hello"})
        self.assertEqual(outcome["run_id"], "r_skill")

    def test_ssrf_guard_blocks_metadata_and_loopback(self) -> None:
        for url in ("http://169.254.169.254/latest/meta-data", "http://127.0.0.1:8787", "file:///etc/passwd"):
            with self.assertRaises(ProviderError):
                assert_safe_url(url)
        self.assertEqual(
            assert_safe_url("http://127.0.0.1:8787", allow_private=True),
            "http://127.0.0.1:8787",
        )


class Phase2ScopeTest(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        tokens = {
            "brain-token": frozenset({"read", "intent:write", "execution:write"}),
            "approver-token": frozenset({"read", "approval:write"}),
            "executor-token": frozenset({"read", "execution:write"}),
        }
        config = Config(
            db_path=Path(self.tmp.name) / "guardian.db",
            master=MASTER,
            api_token=None,
            host="127.0.0.1",
            port=0,
            tokens=tokens,
        )
        self.app = GuardianApp(config)
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), make_handler(self.app, config))
        thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(lambda: (_stop(self.server, thread)))
        self.base = f"http://127.0.0.1:{self.server.server_address[1]}"

    def _request(self, method: str, path: str, token: str | None, body: dict | None = None):
        headers = {"Content-Type": "application/json"}
        if token:
            headers["Authorization"] = f"Bearer {token}"
        data = json.dumps(body).encode("utf-8") if body is not None else None
        request = urllib.request.Request(self.base + path, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(request, timeout=5) as response:
                return response.status, json.loads(response.read())
        except urllib.error.HTTPError as exc:
            payload = json.loads(exc.read())
            exc.close()
            return exc.code, payload

    def test_role_separation(self) -> None:
        proposal = {
            "run_id": "run_scopes",
            "agent_id": "user_1",
            "tool": "composio.gmail_send_email",
            "action_class": "external_write",
            "args": {"to": "operator@example.com"},
            "target": "gmail:operator@example.com",
            "risk": "high",
        }
        status, compiled = self._request("POST", "/intents/compile", "brain-token", proposal)
        self.assertEqual(status, 201)

        status, denied = self._request(
            "POST",
            "/approvals",
            "brain-token",
            {"intent_hash": compiled["intent_hash"], "approver": "x", "decision": "approved"},
        )
        self.assertEqual(status, 403)
        self.assertEqual(denied["reason"], "insufficient_scope")

        status, _ = self._request("GET", "/ledger", "brain-token")
        self.assertEqual(status, 200)

        status, approved = self._request(
            "POST",
            "/approvals",
            "approver-token",
            {"intent_hash": compiled["intent_hash"], "approver": "human", "decision": "approved"},
        )
        self.assertEqual(status, 200)

        status, denied = self._request(
            "POST", "/intents/compile", "executor-token", {**proposal, "run_id": "run_scopes_2"}
        )
        self.assertEqual(status, 403)

        status, outcome = self._request(
            "POST",
            "/execute",
            "executor-token",
            {"capability": approved["capability"], "intent": compiled["intent"]},
        )
        self.assertEqual(status, 200)
        self.assertTrue(outcome["ok"])

        status, _ = self._request("GET", "/healthz", "wrong-token")
        self.assertEqual(status, 401)


class Phase2PolicyTest(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.dir = Path(self.tmp.name)
        policy = self.dir / "policy.json"
        policy.write_text(
            json.dumps(
                {
                    "tools": {
                        "composio.gmail_send_email": {
                            "target_domain": "example.com",
                            "require_quorum": 2,
                        }
                    }
                }
            ),
            encoding="utf-8",
        )
        config = Config(
            db_path=self.dir / "guardian.db",
            master=MASTER,
            api_token=None,
            host="127.0.0.1",
            port=0,
            policy_config=policy,
        )
        self.app = GuardianApp(config)

    def test_policy_ceiling_and_quorum(self) -> None:
        proposal = {
            "run_id": "run_policy",
            "agent_id": "user_1",
            "tool": "composio.gmail_send_email",
            "action_class": "external_write",
            "args": {"to": "operator@example.com"},
            "target": "gmail:operator@example.com",
            "risk": "high",
        }
        compiled = self.app.compile(proposal)
        approved = self.app.approve(
            {"intent_hash": compiled["intent_hash"], "approver": "alice", "decision": "approved"}
        )
        self.assertTrue(any(c["k"] == "require_quorum" for c in approved["capability"]["caveats"]))
        with self.assertRaises(Exception) as caught:
            self.app.execute(
                {"capability": approved["capability"], "intent": compiled["intent"]}
            )
        self.assertEqual(getattr(caught.exception, "code", None), "quorum_not_met")

        self.app.approve(
            {"intent_hash": compiled["intent_hash"], "approver": "bob", "decision": "approved"}
        )
        outcome = self.app.execute(
            {"capability": approved["capability"], "intent": compiled["intent"]}
        )
        self.assertTrue(outcome["ok"])
        self.assertTrue(self.app.ledger_verification()["ok"])

    def test_target_domain_ceiling(self) -> None:
        proposal = {
            "run_id": "run_domain",
            "agent_id": "user_1",
            "tool": "composio.gmail_send_email",
            "action_class": "external_write",
            "args": {"to": "attacker@evil.test"},
            "target": "gmail:attacker@evil.test",
            "risk": "high",
        }
        compiled = self.app.compile(proposal)
        approved = self.app.approve(
            {"intent_hash": compiled["intent_hash"], "approver": "alice", "decision": "approved"}
        )
        with self.assertRaises(Exception) as caught:
            self.app.execute(
                {"capability": approved["capability"], "intent": compiled["intent"]}
            )
        # target_domain is checked before the stateful quorum check.
        self.assertEqual(getattr(caught.exception, "code", None), "caveat_mismatch:target_domain")


class Phase2AutonomyTest(unittest.TestCase):
    def test_earned_autonomy_and_revocation(self) -> None:
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        store = GuardianApp(
            Config(Path(tmp.name) / "g.db", MASTER, None, "127.0.0.1", 0)
        ).store
        engine = AutonomyEngine(
            store, AutonomyConfig(min_samples=10, wilson_z=1.96, min_lower_bound=0.6)
        )
        self.assertFalse(engine.auto_allowed("medium", "agent_1", "tool_x"))
        for _ in range(10):
            store.record_outcome("agent_1", "tool_x", True)
        self.assertTrue(engine.auto_allowed("medium", "agent_1", "tool_x"))
        self.assertFalse(engine.auto_allowed("high", "agent_1", "tool_x"))
        for _ in range(10):
            store.record_outcome("agent_1", "tool_x", False)
        self.assertFalse(engine.auto_allowed("medium", "agent_1", "tool_x"))
        self.assertEqual(wilson_lower_bound(0, 0), 0.0)

    def test_attestation_round_trip(self) -> None:
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        app = GuardianApp(Config(Path(tmp.name) / "a.db", MASTER, None, "127.0.0.1", 0))
        payload = {"text": "Q3 revenue was X", "source": "finance-report", "run_id": "r1"}
        attestation = app._attest(payload)
        self.assertTrue(app._verify_attestation(attestation)["ok"])
        tampered = {**attestation, "payload": {**payload, "text": "Q3 revenue was Y"}}
        self.assertEqual(app._verify_attestation(tampered)["reason"], "bad_attestation")


if __name__ == "__main__":
    unittest.main()
