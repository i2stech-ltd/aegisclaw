"""Phase 4 tests: external anchoring and approval notification webhooks."""

from __future__ import annotations

import json
import sqlite3
import sys
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[3]
for part in ("packages/intent-schema/python", "packages/trust-protocol/python", "apps/guardian"):
    sys.path.insert(0, str(ROOT / part))

from guardian.anchoring import AnchorConfig  # noqa: E402
from guardian.config import Config  # noqa: E402
from guardian.notifications import WebhookConfig  # noqa: E402
from guardian.service import GuardianApp, ServiceError  # noqa: E402

MASTER = bytes.fromhex("61" * 32)
ANCHOR_KEY = "bb" * 32


class _CaptureHandler(BaseHTTPRequestHandler):
    received: list[dict[str, Any]] = []

    def log_message(self, *args: Any) -> None:
        pass

    def do_POST(self) -> None:
        length = int(self.headers.get("Content-Length", "0"))
        payload = json.loads(self.rfile.read(length) or b"{}")
        self.received.append({"payload": payload, "signature": self.headers.get("X-AEGIS-ANCHOR-SIGNATURE")})
        encoded = b'{"ok":true}'
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)


def _start(handler: type[BaseHTTPRequestHandler]):
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, thread


def _stop(server: ThreadingHTTPServer, thread: threading.Thread) -> None:
    server.shutdown()
    server.server_close()
    thread.join(timeout=5)


def proposal(run_id: str) -> dict[str, Any]:
    return {
        "run_id": run_id,
        "agent_id": "user_4",
        "tool": "composio.gmail_send_email",
        "action_class": "external_write",
        "args": {"to": "operator@example.com"},
        "target": "gmail:operator@example.com",
        "risk": "low",
    }


def execute_one(app: GuardianApp, run_id: str) -> None:
    compiled = app.compile(proposal(run_id))
    approved = app.approve(
        {"intent_hash": compiled["intent_hash"], "approver": "human", "decision": "approved"}
    )
    outcome = app.execute({"capability": approved["capability"], "intent": compiled["intent"]})
    assert outcome["ok"]


class Phase4AnchorTest(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.dir = Path(self.tmp.name)

    def _app(self, *, http_url: str | None = None) -> GuardianApp:
        if http_url:
            anchor = AnchorConfig(True, "http", http_url, ANCHOR_KEY, None, True)
        else:
            anchor = AnchorConfig(True, "file", str(self.dir / "anchors.jsonl"), ANCHOR_KEY)
        config = Config(
            db_path=self.dir / "guardian.db",
            master=MASTER,
            api_token=None,
            host="127.0.0.1",
            port=0,
            anchor=anchor,
        )
        return GuardianApp(config)

    def test_file_anchor_detects_rewritten_ledger_prefix(self) -> None:
        app = self._app()
        execute_one(app, "run_anchor_file")
        result = app.anchor_ledger()
        self.assertTrue(result["ok"], result["reason"])
        self.assertTrue((self.dir / "anchors.jsonl").exists())
        self.assertTrue(app.anchors.verify()["ok"])

        # Appends after the checkpoint are legal; rewriting the prefix is not.
        app.compile({**proposal("run_anchor_later"), "args": {"to": "later@example.com"}})
        self.assertTrue(app.anchors.verify()["ok"])

        conn = sqlite3.connect(self.dir / "guardian.db")
        try:
            row = conn.execute("SELECT entry_json FROM ledger WHERE seq = 1").fetchone()
            entry = json.loads(row[0])
            entry["payload"]["risk"] = "rewritten"
            conn.execute(
                "UPDATE ledger SET entry_json = ? WHERE seq = 1",
                (json.dumps(entry, sort_keys=True),),
            )
            conn.commit()
        finally:
            conn.close()
        verified = app.anchors.verify()
        self.assertFalse(verified["ok"])
        self.assertTrue(verified["reason"].startswith("ledger_"), verified["reason"])

    def test_http_anchor_delivery(self) -> None:
        _CaptureHandler.received = []
        server, thread = _start(_CaptureHandler)
        self.addCleanup(lambda: _stop(server, thread))
        base = f"http://127.0.0.1:{server.server_address[1]}"
        app = self._app(http_url=base + "/anchor")
        execute_one(app, "run_anchor_http")

        outcome = app.anchor_ledger()
        self.assertTrue(outcome["ok"], outcome["reason"])
        self.assertEqual(len(_CaptureHandler.received), 1)
        self.assertEqual(
            _CaptureHandler.received[0]["signature"], outcome["anchor"]["signature"]
        )
        self.assertTrue(app.anchors.verify()["ok"])

    def test_anchor_bad_signature_detected(self) -> None:
        app = self._app()
        execute_one(app, "run_anchor_sig")
        app.anchor_ledger()
        conn = sqlite3.connect(self.dir / "guardian.db")
        try:
            row = conn.execute("SELECT record_json FROM anchors WHERE seq = 1").fetchone()
            record = json.loads(row[0])
            record["signature"] = "00" * 32
            conn.execute(
                "UPDATE anchors SET record_json = ? WHERE seq = 1",
                (json.dumps(record, sort_keys=True),),
            )
            conn.commit()
        finally:
            conn.close()
        verified = app.anchors.verify()
        self.assertFalse(verified["ok"])
        self.assertEqual(verified["reason"], "bad_anchor_signature")

    def test_anchoring_disabled_by_default(self) -> None:
        app = GuardianApp(Config(self.dir / "plain.db", MASTER, None, "127.0.0.1", 0))
        with self.assertRaises(ServiceError) as caught:
            app.anchor_ledger()
        self.assertEqual(caught.exception.code, "anchoring_disabled")
        self.assertFalse(app.anchor_status()["status"]["enabled"])


class Phase4ApprovalChannelTest(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.dir = Path(self.tmp.name)

    def test_webhook_notifies_pending_approval(self) -> None:
        class _WebhookHandler(BaseHTTPRequestHandler):
            received: list[dict[str, Any]] = []

            def log_message(self, *args: Any) -> None:
                pass

            def do_POST(self) -> None:
                length = int(self.headers.get("Content-Length", "0"))
                _WebhookHandler.received.append(json.loads(self.rfile.read(length) or b"{}"))
                encoded = b'{"ok":true}'
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(encoded)))
                self.end_headers()
                self.wfile.write(encoded)

        _WebhookHandler.received = []
        server, thread = _start(_WebhookHandler)
        self.addCleanup(lambda: _stop(server, thread))
        base = f"http://127.0.0.1:{server.server_address[1]}"
        config = Config(
            db_path=self.dir / "guardian.db",
            master=MASTER,
            api_token=None,
            host="127.0.0.1",
            port=0,
            approval_webhook=WebhookConfig(base + "/approval", None, True),
        )
        app = GuardianApp(config)
        compiled = app.compile(proposal("run_webhook"))

        self.assertEqual(len(_WebhookHandler.received), 1)
        message = _WebhookHandler.received[0]
        self.assertEqual(message["type"], "approval_required")
        self.assertEqual(message["summary"]["intent_hash"], compiled["intent_hash"])
        self.assertEqual(len(message["signature"]), 64)
        notify_steps = [s for s in app.store.get_run("run_webhook")["steps"] if s["name"] == "notify"]
        self.assertEqual(len(notify_steps), 1)
        self.assertEqual(notify_steps[0]["status"], "delivered")

        pending = app.pending_approvals()["approvals"]
        self.assertEqual(len(pending), 1)
        app.approve(
            {"intent_hash": compiled["intent_hash"], "approver": "human", "decision": "approved"}
        )
        self.assertEqual(app.pending_approvals()["approvals"], [])


if __name__ == "__main__":
    unittest.main()
