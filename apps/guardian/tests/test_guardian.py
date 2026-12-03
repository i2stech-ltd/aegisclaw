"""End-to-end Guardian tests over real HTTP + SQLite (stdlib only)."""

import json
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "packages" / "intent-schema" / "python"))
sys.path.insert(0, str(ROOT / "packages" / "trust-protocol" / "python"))
sys.path.insert(0, str(ROOT / "apps" / "guardian"))

from guardian.config import Config  # noqa: E402
from guardian.missions import GraphError, validate_graph  # noqa: E402
from guardian.service import GuardianApp, make_handler  # noqa: E402

MASTER = bytes.fromhex("61" * 32)


def high_risk_proposal(run_id: str = "run_test_1") -> dict[str, Any]:
    return {
        "run_id": run_id,
        "agent_id": "user_42",
        "tool": "composio.gmail_send_email",
        "action_class": "external_write",
        "args": {"to": "operator@example.com", "subject": "Q3 report"},
        "target": "gmail:operator@example.com",
        "risk": "low",  # Brain tries to downgrade; Guardian must override
        "policy_version": "policy-v1",
        "ttl_seconds": 300,
    }


class GuardianHttpTest(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        config = Config(
            db_path=Path(self.tmp.name) / "guardian.db",
            master=MASTER,
            api_token=None,
            host="127.0.0.1",
            port=0,
        )
        app = GuardianApp(config)
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), make_handler(app, config))
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.addCleanup(self._shutdown)
        self.base = f"http://127.0.0.1:{self.server.server_address[1]}"
        self.app = app

    def _shutdown(self) -> None:
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=5)

    def request(self, method: str, path: str, body: dict[str, Any] | None = None):
        data = json.dumps(body).encode("utf-8") if body is not None else None
        headers = {"Content-Type": "application/json"} if data else {}
        req = urllib.request.Request(self.base + path, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=5) as response:
                return response.status, json.loads(response.read())
        except urllib.error.HTTPError as exc:
            payload = json.loads(exc.read())
            exc.close()
            return exc.code, payload

    def post(self, path: str, body: dict[str, Any] | None = None):
        return self.request("POST", path, body if body is not None else {})

    def get(self, path: str):
        return self.request("GET", path)

    def compile_and_approve(self, proposal: dict[str, Any]):
        status, compiled = self.post("/intents/compile", proposal)
        self.assertEqual(status, 201)
        status, approved = self.post(
            "/approvals",
            {
                "intent_hash": compiled["intent_hash"],
                "approver": "human@example.com",
                "decision": "approved",
            },
        )
        self.assertEqual(status, 200)
        return compiled, approved

    # -- tests -------------------------------------------------------------- #

    def test_health(self):
        status, body = self.get("/healthz")
        self.assertEqual(status, 200)
        self.assertTrue(body["ok"])
        self.assertEqual(body["service"], "guardian")

    def test_guardian_overrides_risk_downgrade_and_requires_approval(self):
        status, compiled = self.post("/intents/compile", high_risk_proposal())
        self.assertEqual(status, 201)
        self.assertEqual(compiled["risk"], "high")
        self.assertEqual(compiled["decision"], "require_approval")
        self.assertNotIn("capability", compiled)

        status, run = self.get("/runs/" + compiled["run_id"])
        self.assertEqual(status, 200)
        self.assertEqual(run["status"], "pending_approval")

    def test_approve_execute_and_single_use(self):
        compiled, approved = self.compile_and_approve(high_risk_proposal())
        self.assertIn("capability", approved)

        status, executed = self.post(
            "/execute",
            {"capability": approved["capability"], "intent": compiled["intent"]},
        )
        self.assertEqual(status, 200)
        self.assertTrue(executed["ok"])
        self.assertEqual(executed["result"]["status"], "sent")

        status, denied = self.post(
            "/execute",
            {"capability": approved["capability"], "intent": compiled["intent"]},
        )
        self.assertEqual(status, 403)
        self.assertEqual(denied["reason"], "already_consumed")

        status, run = self.get("/runs/" + compiled["run_id"])
        self.assertEqual(status, 200)
        self.assertEqual(run["status"], "succeeded")

        status, ledger = self.get("/ledger/verify")
        self.assertEqual(status, 200)
        self.assertTrue(ledger["ok"])

    def test_payload_swap_denied_and_nonce_not_consumed(self):
        compiled, approved = self.compile_and_approve(high_risk_proposal("run_swap"))
        swapped = json.loads(json.dumps(compiled["intent"]))
        swapped["args"]["to"] = "attacker@evil.test"

        status, denied = self.post(
            "/execute", {"capability": approved["capability"], "intent": swapped}
        )
        self.assertEqual(status, 403)
        self.assertEqual(denied["reason"], "identifier_mismatch")

        # The failed attempt must not burn the nonce — the legitimate action still works.
        status, executed = self.post(
            "/execute",
            {"capability": approved["capability"], "intent": compiled["intent"]},
        )
        self.assertEqual(status, 200)
        self.assertTrue(executed["ok"])

    def test_decline_prevents_execution(self):
        status, compiled = self.post("/intents/compile", high_risk_proposal("run_decline"))
        self.assertEqual(status, 201)
        status, body = self.post(
            "/approvals",
            {
                "intent_hash": compiled["intent_hash"],
                "approver": "human@example.com",
                "decision": "declined",
            },
        )
        self.assertEqual(status, 200)
        self.assertNotIn("capability", body)
        status, run = self.get("/runs/" + compiled["run_id"])
        self.assertEqual(run["status"], "declined")

    def test_low_risk_auto_allow(self):
        proposal = high_risk_proposal("run_read")
        proposal.update(
            {
                "tool": "news.get_latest",
                "action_class": "read",
                "risk": "low",
                "args": {},
                "target": "news:latest",
            }
        )
        status, compiled = self.post("/intents/compile", proposal)
        self.assertEqual(status, 201)
        self.assertEqual(compiled["risk"], "low")
        self.assertEqual(compiled["decision"], "allow")
        self.assertIn("capability", compiled)

        status, executed = self.post(
            "/execute",
            {"capability": compiled["capability"], "intent": compiled["intent"]},
        )
        self.assertEqual(status, 200)
        self.assertTrue(executed["ok"])

    def test_unknown_tool_rejected_at_compile(self):
        proposal = high_risk_proposal("run_unknown")
        proposal["tool"] = "composio.drain_bank_account"
        status, body = self.post("/intents/compile", proposal)
        self.assertEqual(status, 400)
        self.assertEqual(body["reason"], "unknown_tool")

    def test_graph_cycle_rejected(self):
        graph = {
            "nodes": [{"id": "a", "type": "action"}, {"id": "b", "type": "approval"}],
            "edges": [{"from": "a", "to": "b"}, {"from": "b", "to": "a"}],
        }
        with self.assertRaises(GraphError):
            validate_graph(graph)

        graph["edges"].pop()
        self.assertEqual(validate_graph(graph)["nodes"], graph["nodes"])

    def test_bearer_auth(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        config = Config(
            db_path=Path(tmp.name) / "secure.db",
            master=MASTER,
            api_token="secret-token",
            host="127.0.0.1",
            port=0,
        )
        server = ThreadingHTTPServer(("127.0.0.1", 0), make_handler(GuardianApp(config), config))
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(lambda: (server.shutdown(), server.server_close(), thread.join(timeout=5)))
        base = f"http://127.0.0.1:{server.server_address[1]}"

        with self.assertRaises(urllib.error.HTTPError) as caught:
            urllib.request.urlopen(base + "/healthz", timeout=5)
        self.assertEqual(caught.exception.code, 401)
        caught.exception.close()

        request = urllib.request.Request(
            base + "/healthz", headers={"Authorization": "Bearer secret-token"}
        )
        with urllib.request.urlopen(request, timeout=5) as response:
            self.assertEqual(response.status, 200)


if __name__ == "__main__":
    unittest.main()
