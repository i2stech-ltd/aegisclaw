"""Phase 6 tests: Guardian-owned revocation and connected-account custody.

Every provider call in this module goes to a local fake HTTP server. No live
Composio endpoint is contacted and no real connected account is touched.
"""

from __future__ import annotations

import json
import os
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[3]
for part in ("packages/intent-schema/python", "packages/trust-protocol/python", "apps/guardian"):
    sys.path.insert(0, str(ROOT / part))

from guardian.config import (  # noqa: E402
    SCOPE_APPROVAL,
    SCOPE_EXECUTION,
    SCOPE_INTENT,
    SCOPE_PROVIDER_AUTH,
    SCOPE_READ,
    SCOPE_REVOCATION,
    Config,
)
from guardian.service import GuardianApp, ServiceError, make_handler  # noqa: E402

MASTER = bytes.fromhex("61" * 32)
API_KEY = "phase6-fake-key-do-not-leak"
SECRET = "provider-secret-must-not-leak"
AGENT = "user_6"


def _send(handler: BaseHTTPRequestHandler, payload: dict[str, Any], status: int = 200) -> None:
    encoded = json.dumps(payload).encode("utf-8")
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json")
    handler.send_header("Content-Length", str(len(encoded)))
    handler.end_headers()
    handler.wfile.write(encoded)


def _account(
    connected_account_id: str = "ca_1",
    agent_id: str = AGENT,
    toolkit: str = "gmail",
    alias: str = "Work Gmail",
    status: str = "ACTIVE",
) -> dict[str, Any]:
    return {
        "id": connected_account_id,
        "nanoid": connected_account_id,
        "status": status,
        "alias": alias,
        "toolkit": {"slug": toolkit},
        "user_id": agent_id,
        "access_token": SECRET,
        "secret": SECRET,
    }


class _FakeComposioHandler(BaseHTTPRequestHandler):
    accounts: list[dict[str, Any]] = []
    queries: list[str] = []
    calls: list[tuple[str, str]] = []
    seen_keys: list[str | None] = []
    list_mode: str = "one"
    revoke_status: int = 200
    delete_status: int = 200

    def log_message(self, *args: Any) -> None:
        pass

    def _record(self, method: str) -> None:
        self.seen_keys.append(self.headers.get("x-api-key"))
        self.calls.append((method, self.path))

    def do_GET(self) -> None:  # noqa: N802
        self._record("GET")
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/api/v1/tools":
            _send(self, {"tools": []})
            return
        if parsed.path == "/api/v3.1/connected_accounts":
            self.queries.append(self.path)
            if self.list_mode == "zero":
                items: list[dict[str, Any]] = []
            elif self.list_mode == "bracket_only" and "%5B%5D" not in self.path:
                items = []
            else:
                items = self.accounts
            _send(self, {"items": items, "next_cursor": None})
            return
        prefix = "/api/v3.1/connected_accounts/"
        if parsed.path.startswith(prefix):
            account_id = urllib.parse.unquote(parsed.path[len(prefix) :])
            match = next((row for row in self.accounts if row["id"] == account_id), None)
            if match is None:
                _send(self, {"error": "not_found", "secret": SECRET}, 404)
            else:
                _send(self, {"item": match})
            return
        _send(self, {"error": "not_found"}, 404)

    def do_POST(self) -> None:  # noqa: N802
        self._record("POST")
        length = int(self.headers.get("Content-Length", "0"))
        self.rfile.read(length)
        if self.path.endswith("/revoke"):
            if self.revoke_status != 200:
                _send(self, {"error": "bad", "secret": SECRET}, self.revoke_status)
            else:
                _send(self, {"job_id": "job_1", "secret": SECRET})
            return
        _send(self, {"error": "not_found"}, 404)

    def do_DELETE(self) -> None:  # noqa: N802
        self._record("DELETE")
        if self.delete_status != 200:
            _send(self, {"error": "gone", "secret": SECRET}, self.delete_status)
        else:
            _send(self, {"ok": True, "secret": SECRET})


def _start(handler: type[BaseHTTPRequestHandler]):
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, thread


def _stop(server: ThreadingHTTPServer, thread: threading.Thread) -> None:
    server.shutdown()
    server.server_close()
    thread.join(timeout=5)


def _proposal(run_id: str) -> dict[str, Any]:
    return {
        "run_id": run_id,
        "agent_id": AGENT,
        "tool": "composio.gmail_send_email",
        "action_class": "external_write",
        "args": {"to": "operator@example.com", "subject": "revocation proof"},
        "target": "gmail:operator@example.com",
        "risk": "low",
    }


class Phase6RevocationTest(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.dir = Path(self.tmp.name)
        server, thread = _start(_FakeComposioHandler)
        self.addCleanup(lambda: _stop(server, thread))
        self.fake_base = f"http://127.0.0.1:{server.server_address[1]}"
        self._reset_fake()

        os.environ["AEGIS_TEST_REVOKE_KEY"] = API_KEY
        self.addCleanup(os.environ.pop, "AEGIS_TEST_REVOKE_KEY", None)
        self.tokens = {
            "brain-token": frozenset(
                {
                    SCOPE_READ,
                    SCOPE_INTENT,
                    SCOPE_EXECUTION,
                    SCOPE_PROVIDER_AUTH,
                    SCOPE_REVOCATION,
                }
            ),
            "approver-token": frozenset({SCOPE_READ, SCOPE_APPROVAL}),
        }

    @staticmethod
    def _reset_fake() -> None:
        _FakeComposioHandler.accounts = [_account()]
        _FakeComposioHandler.queries = []
        _FakeComposioHandler.calls = []
        _FakeComposioHandler.seen_keys = []
        _FakeComposioHandler.list_mode = "one"
        _FakeComposioHandler.revoke_status = 200
        _FakeComposioHandler.delete_status = 200

    def _config(
        self, *, tokens: dict[str, frozenset[str]] | None = None, autonomy: dict[str, Any] | None = None
    ) -> Config:
        providers = self.dir / "providers.json"
        providers.write_text(
            json.dumps(
                {
                    "providers": [
                        {
                            "id": "composio",
                            "type": "composio",
                            "base_url": self.fake_base,
                            "discover_path": "/api/v1/tools",
                            "api_key_env": "AEGIS_TEST_REVOKE_KEY",
                            "api_key_header": "x-api-key",
                            "allow_private": True,
                        }
                    ]
                }
            ),
            encoding="utf-8",
        )
        autonomy_path = None
        if autonomy is not None:
            autonomy_path = self.dir / "autonomy.json"
            autonomy_path.write_text(json.dumps(autonomy), encoding="utf-8")
        return Config(
            db_path=self.dir / "guardian.db",
            master=MASTER,
            api_token=None,
            host="127.0.0.1",
            port=0,
            tokens=tokens or {},
            providers_config=providers,
            autonomy_config=autonomy_path,
        )

    def _app(
        self, *, tokens: dict[str, frozenset[str]] | None = None, autonomy: dict[str, Any] | None = None
    ) -> GuardianApp:
        return GuardianApp(self._config(tokens=tokens, autonomy=autonomy))

    def _http_app(self, config: Config) -> str:
        app = GuardianApp(config)
        guardian = ThreadingHTTPServer(("127.0.0.1", 0), make_handler(app, config))
        thread = threading.Thread(target=guardian.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(lambda: _stop(guardian, thread))
        return f"http://127.0.0.1:{guardian.server_address[1]}"

    def _request(
        self,
        base: str,
        method: str,
        path: str,
        token: str | None,
        body: dict[str, Any] | None = None,
    ) -> tuple[int, dict[str, Any]]:
        headers = {"Content-Type": "application/json"}
        if token is not None:
            headers["Authorization"] = f"Bearer {token}"
        request = urllib.request.Request(
            base + path,
            data=json.dumps(body).encode("utf-8") if body is not None else None,
            headers=headers,
            method=method,
        )
        try:
            with urllib.request.urlopen(request, timeout=5) as response:
                return response.status, json.loads(response.read())
        except urllib.error.HTTPError as exc:
            payload = json.loads(exc.read())
            exc.close()
            return exc.code, payload

    # -- 1. scopes ---------------------------------------------------------- #

    def test_scope_matrix_on_all_revocation_routes(self) -> None:
        base = self._http_app(self._config(tokens=self.tokens))
        cases: list[tuple[str, str, dict[str, Any]]] = [
            (
                "POST",
                "/revocations/capability",
                {"agent_id": AGENT, "intent_hash": "unknown"},
            ),
            (
                "POST",
                "/revocations/approval",
                {"agent_id": AGENT, "intent_hash": "unknown"},
            ),
            ("POST", "/revocations/autonomy", {"agent_id": AGENT}),
            (
                "POST",
                "/connections/sync",
                {"provider": "composio", "toolkit": "gmail", "agent_id": AGENT},
            ),
            (
                "POST",
                "/connections/revoke",
                {
                    "provider": "composio",
                    "toolkit": "gmail",
                    "agent_id": AGENT,
                    "connected_account_id": "ca_missing",
                },
            ),
        ]
        for method, path, body in cases:
            status, payload = self._request(base, method, path, "brain-token", body)
            self.assertNotIn(status, (401, 403), (path, payload))
            status, payload = self._request(base, method, path, "approver-token", body)
            self.assertEqual(status, 403, (path, payload))
            self.assertEqual(payload["reason"], "insufficient_scope", (path, payload))
            status, payload = self._request(base, method, path, None, body)
            self.assertEqual(status, 401, (path, payload))
            self.assertEqual(payload["reason"], "unauthorized", (path, payload))

    # -- 2. capability revocation ------------------------------------------- #

    def test_capability_revocation_denies_without_consuming_nonce(self) -> None:
        app = self._app()
        compiled = app.compile(_proposal("run_revoke_capability"))
        digest = compiled["intent_hash"]
        approved = app.approve(
            {"intent_hash": digest, "approver": "human@example.com", "decision": "approved"}
        )
        self.assertEqual(app.store.capability_state(compiled["intent"]["nonce"]), "registered")

        result = app.revoke_capability(
            {"agent_id": AGENT, "intent_hash": digest, "reason": "operator override"}
        )
        self.assertEqual(
            result,
            {
                "ok": True,
                "target": "capability",
                "agent_id": AGENT,
                "intent_hash": digest,
                "status": "revoked",
                "ledger_seq": result["ledger_seq"],
            },
        )

        with self.assertRaises(ServiceError) as caught:
            app.execute({"capability": approved["capability"], "intent": compiled["intent"]})
        self.assertEqual(caught.exception.status, 403)
        self.assertEqual(caught.exception.code, "capability_revoked")
        self.assertEqual(app.store.capability_state(compiled["intent"]["nonce"]), "registered")

        payloads = [entry["payload"] for entry in app.ledger()["entries"]]
        self.assertTrue(
            any(
                item.get("kind") == "denial" and item.get("stage") == "capability_revoked"
                for item in payloads
            )
        )
        self.assertTrue(
            any(item.get("kind") == "revocation" and item.get("target") == "capability" for item in payloads)
        )
        self.assertTrue(app.ledger_verification()["ok"])
        self.assertTrue(app.replay("run_revoke_capability")["ok"])

        with self.assertRaises(ServiceError) as unknown:
            app.revoke_capability({"agent_id": AGENT, "intent_hash": "does_not_exist"})
        self.assertEqual(unknown.exception.code, "unknown_intent")

    # -- 3. approval cancellation ------------------------------------------- #

    def test_approval_cancellation_removes_pending_and_denies_execution(self) -> None:
        app = self._app()
        compiled = app.compile(_proposal("run_revoke_approval"))
        digest = compiled["intent_hash"]
        self.assertTrue(any(item["intent_hash"] == digest for item in app.store.pending_approvals()))

        result = app.revoke_approval(
            {"agent_id": AGENT, "intent_hash": digest, "reason": "request withdrawn"}
        )
        self.assertEqual(result["target"], "approval")
        self.assertEqual(result["status"], "cancelled")
        self.assertNotIn(digest, [item["intent_hash"] for item in app.store.pending_approvals()])
        self.assertEqual(app.store.get_approval(digest)["decision"], "cancelled")
        self.assertEqual(app.store.get_run("run_revoke_approval")["status"], "cancelled")

        # A capability signed before the cancellation still cannot execute.
        app.store.register_capability(compiled["intent"]["nonce"], digest, 1)
        forged_capability = app._issue(compiled["intent"])
        with self.assertRaises(ServiceError) as caught:
            app.execute({"capability": forged_capability, "intent": compiled["intent"]})
        self.assertEqual(caught.exception.code, "approval_cancelled")
        self.assertEqual(app.store.capability_state(compiled["intent"]["nonce"]), "registered")

        with self.assertRaises(ServiceError) as readded:
            app.approve(
                {"intent_hash": digest, "approver": "human@example.com", "decision": "approved"}
            )
        self.assertEqual(readded.exception.code, "approval_cancelled")

        with self.assertRaises(ServiceError) as missing:
            app.revoke_approval({"agent_id": AGENT, "intent_hash": digest})
        self.assertEqual(missing.exception.code, "no_pending_approval")

        self.assertTrue(app.ledger_verification()["ok"])
        self.assertTrue(app.replay("run_revoke_approval")["ok"])

    # -- 4. autonomy reset --------------------------------------------------- #

    def test_autonomy_reset_requires_new_outcomes_to_re_earn(self) -> None:
        app = self._app(
            autonomy={
                "min_samples": 4,
                "wilson_z": 1.96,
                "min_lower_bound": 0.5,
                "max_auto_risk": "medium",
            }
        )
        tool = "news.get_latest"
        for _ in range(4):
            app.store.record_outcome(AGENT, tool, True)
        self.assertTrue(app.autonomy.status(AGENT, tool)["earned"])

        result = app.revoke_autonomy({"agent_id": AGENT, "tool": tool, "reason": "drift"})
        self.assertEqual(result["target"], "autonomy")
        self.assertEqual(result["tool"], tool)
        self.assertGreater(result["reset_at"], 0)
        reset_status = app.autonomy.status(AGENT, tool)
        self.assertFalse(reset_status["earned"])
        self.assertEqual(reset_status["samples"], 0)
        self.assertEqual(reset_status["reset_at"], result["reset_at"])
        self.assertFalse(app.autonomy.auto_allowed("low", AGENT, tool))
        # History is retained, not deleted.
        self.assertEqual(app.store.outcome_stats(AGENT, tool)[1], 4)

        # Outcome timestamps are whole seconds; move past the reset second so
        # only genuinely new outcomes can re-earn the privilege.
        time.sleep(1.05)
        for _ in range(4):
            app.store.record_outcome(AGENT, tool, True)
        self.assertTrue(app.autonomy.status(AGENT, tool)["earned"])
        self.assertTrue(app.autonomy.auto_allowed("low", AGENT, tool))

        wildcard = app.revoke_autonomy({"agent_id": AGENT})
        self.assertEqual(wildcard["tool"], "*")
        self.assertFalse(app.autonomy.status(AGENT, tool)["earned"])
        self.assertTrue(app.ledger_verification()["ok"])

    # -- 5. run lookup ------------------------------------------------------- #

    def test_run_lookup_includes_agent_id_and_existing_fields(self) -> None:
        config = self._config(tokens=self.tokens)
        app = GuardianApp(config)
        compiled = app.compile(_proposal("run_with_agent"))
        base = self._http_app(config)
        status, run = self._request(base, "GET", f"/runs/{compiled['run_id']}", "brain-token")
        self.assertEqual(status, 200)
        self.assertEqual(run["agent_id"], AGENT)
        self.assertEqual(run["id"], compiled["run_id"])
        self.assertEqual(run["intent_hash"], compiled["intent_hash"])
        self.assertEqual(run["status"], "pending_approval")
        self.assertEqual(run["steps"][0]["name"], "compile")

    # -- 6. connection custody ---------------------------------------------- #

    def test_sync_stores_one_verified_account_without_secrets(self) -> None:
        base = self._http_app(self._config(tokens=self.tokens))
        status, payload = self._request(
            base,
            "POST",
            "/connections/sync",
            "brain-token",
            {"provider": "composio", "toolkit": "gmail", "agent_id": AGENT},
        )
        self.assertEqual(status, 200, payload)
        self.assertEqual(payload["count"], 1)
        self.assertEqual(payload["agent_id"], AGENT)
        self.assertEqual(
            payload["connections"],
            [
                {
                    "connected_account_id": "ca_1",
                    "status": "ACTIVE",
                    "alias": "Work Gmail",
                    "toolkit": "gmail",
                    "user_id": AGENT,
                }
            ],
        )
        self.assertNotIn(SECRET, json.dumps(payload))
        self.assertNotIn(API_KEY, json.dumps(payload))
        self.assertIn(API_KEY, _FakeComposioHandler.seen_keys)
        self.assertTrue(
            any("user_ids=" + urllib.parse.quote(AGENT) in q for q in _FakeComposioHandler.queries)
        )
        self.assertTrue(any("statuses=ACTIVE" in q for q in _FakeComposioHandler.queries))
        self.assertTrue(any("account_type=ALL" in q for q in _FakeComposioHandler.queries))

    def test_sync_rejects_zero_and_ambiguous_accounts(self) -> None:
        base = self._http_app(self._config(tokens=self.tokens))
        body = {"provider": "composio", "toolkit": "gmail", "agent_id": AGENT}

        _FakeComposioHandler.list_mode = "zero"
        status, payload = self._request(base, "POST", "/connections/sync", "brain-token", body)
        self.assertEqual(status, 404)
        self.assertEqual(payload["reason"], "no_active_connection")
        self.assertEqual(len(_FakeComposioHandler.queries), 2)  # repeated-key then bracket fallback
        self.assertTrue(any("%5B%5D" in q for q in _FakeComposioHandler.queries))

        self._reset_fake()
        _FakeComposioHandler.list_mode = "bracket_only"
        status, payload = self._request(base, "POST", "/connections/sync", "brain-token", body)
        self.assertEqual(status, 200, payload)
        self.assertEqual(payload["connections"][0]["connected_account_id"], "ca_1")

        self._reset_fake()
        _FakeComposioHandler.accounts = [
            _account("ca_a", alias="Work Gmail"),
            _account("ca_b", alias="Personal Gmail"),
        ]
        status, payload = self._request(base, "POST", "/connections/sync", "brain-token", body)
        self.assertEqual(status, 409)
        self.assertEqual(payload["reason"], "ambiguous_connection")
        self.assertEqual(
            payload["candidates"],
            [
                {"connected_account_id": "ca_a", "alias": "Work Gmail"},
                {"connected_account_id": "ca_b", "alias": "Personal Gmail"},
            ],
        )

    def test_connection_revoke_calls_fake_composio_and_records_evidence(self) -> None:
        config = self._config(tokens=self.tokens)
        app = GuardianApp(config)
        app.sync_connections(
            {"provider": "composio", "toolkit": "gmail", "agent_id": AGENT}
        )
        base = self._http_app(config)
        status, payload = self._request(
            base,
            "POST",
            "/connections/revoke",
            "brain-token",
            {"provider": "composio", "toolkit": "gmail", "agent_id": AGENT},
        )
        self.assertEqual(status, 200, payload)
        self.assertEqual(payload["connected_account_id"], "ca_1")
        self.assertIs(payload["upstream_revoked"], True)
        self.assertEqual(payload["revoke_job_id"], "job_1")
        self.assertIsInstance(payload["ledger_seq"], int)
        self.assertNotIn(SECRET, json.dumps(payload))

        self.assertIn(("POST", "/api/v3.1/connected_accounts/ca_1/revoke"), _FakeComposioHandler.calls)
        self.assertIn(
            ("DELETE", "/api/v3.1/connected_accounts/ca_1?revoke_on_delete=true"),
            _FakeComposioHandler.calls,
        )
        self.assertTrue(all(key == API_KEY for key in _FakeComposioHandler.seen_keys))

        status, listed = self._request(
            base, "GET", f"/connections?agent_id={AGENT}", "brain-token"
        )
        self.assertEqual(status, 200)
        self.assertEqual(len(listed["connections"]), 1)
        row = listed["connections"][0]
        self.assertEqual(row["status"], "revoked")
        self.assertIs(row["upstream_revoked"], True)
        self.assertEqual(row["revoke_job_id"], "job_1")
        self.assertNotIn(SECRET, json.dumps(listed))
        self.assertNotIn("access_token", json.dumps(listed))

        ledger = app.ledger()
        self.assertTrue(ledger["verification"]["ok"])
        entry = next(
            item["payload"]
            for item in ledger["entries"]
            if item["payload"].get("kind") == "revocation"
            and item["payload"].get("target") == "connection"
        )
        self.assertEqual(entry["connected_account_id"], "ca_1")
        self.assertEqual(entry["upstream_revoked"], True)
        self.assertNotIn(SECRET, json.dumps(entry))

    def test_revoke_failed_upstream_does_not_claim_revocation(self) -> None:
        config = self._config(tokens=self.tokens)
        app = GuardianApp(config)
        app.sync_connections(
            {"provider": "composio", "toolkit": "gmail", "agent_id": AGENT}
        )
        _FakeComposioHandler.revoke_status = 400
        base = self._http_app(config)
        status, payload = self._request(
            base,
            "POST",
            "/connections/revoke",
            "brain-token",
            {"provider": "composio", "toolkit": "gmail", "agent_id": AGENT},
        )
        self.assertEqual(status, 200, payload)
        self.assertIsNone(payload["upstream_revoked"])
        self.assertNotIn("revoke_job_id", payload)
        self.assertIn(
            ("DELETE", "/api/v3.1/connected_accounts/ca_1?revoke_on_delete=true"),
            _FakeComposioHandler.calls,
        )
        ledger_entry = next(
            item["payload"]
            for item in app.ledger()["entries"]
            if item["payload"].get("target") == "connection"
        )
        self.assertIsNone(ledger_entry["upstream_revoked"])
        self.assertEqual(ledger_entry["upstream_reason"], "upstream_revoke_failed_http_400")
        self.assertTrue(app.ledger_verification()["ok"])

    def test_delete_404_is_already_disconnected(self) -> None:
        config = self._config(tokens=self.tokens)
        app = GuardianApp(config)
        app.sync_connections(
            {"provider": "composio", "toolkit": "gmail", "agent_id": AGENT}
        )
        _FakeComposioHandler.delete_status = 404
        base = self._http_app(config)
        status, payload = self._request(
            base,
            "POST",
            "/connections/revoke",
            "brain-token",
            {
                "provider": "composio",
                "toolkit": "gmail",
                "agent_id": AGENT,
                "connected_account_id": "ca_1",
            },
        )
        self.assertEqual(status, 200, payload)
        self.assertIs(payload["upstream_revoked"], True)
        self.assertTrue(app.ledger_verification()["ok"])

    def test_unresolved_and_ambiguous_accounts_are_never_deleted(self) -> None:
        config = self._config(tokens=self.tokens)
        app = GuardianApp(config)
        base = self._http_app(config)
        body = {"provider": "composio", "toolkit": "gmail", "agent_id": AGENT}

        status, payload = self._request(
            base,
            "POST",
            "/connections/revoke",
            "brain-token",
            {**body, "connected_account_id": "ca_unknown"},
        )
        self.assertEqual(status, 404)
        self.assertEqual(payload["reason"], "connection_not_registered")

        app.store.upsert_connection("ca_a", "composio", "gmail", AGENT, "ACTIVE", None, AGENT)
        app.store.upsert_connection("ca_b", "composio", "gmail", AGENT, "ACTIVE", None, AGENT)
        status, payload = self._request(
            base, "POST", "/connections/revoke", "brain-token", body
        )
        self.assertEqual(status, 409)
        self.assertEqual(payload["reason"], "ambiguous_connection")
        self.assertEqual(
            [item["connected_account_id"] for item in payload["candidates"]],
            ["ca_a", "ca_b"],
        )

        app.store.upsert_connection(
            "ca_other", "composio", "gmail", "another_user", "ACTIVE", None, "another_user"
        )
        status, payload = self._request(
            base,
            "POST",
            "/connections/revoke",
            "brain-token",
            {**body, "connected_account_id": "ca_other"},
        )
        self.assertEqual(status, 404)
        self.assertEqual(payload["reason"], "connection_not_registered")

        self.assertFalse(
            any(method in ("POST", "DELETE") for method, _ in _FakeComposioHandler.calls)
        )

    # -- 7. ledger stays verifiable ------------------------------------------ #

    def test_ledger_verification_after_all_new_kinds(self) -> None:
        app = self._app()
        compiled = app.compile(_proposal("run_all_kinds"))
        digest = compiled["intent_hash"]
        app.approve(
            {"intent_hash": digest, "approver": "human@example.com", "decision": "approved"}
        )
        app.revoke_capability({"agent_id": AGENT, "intent_hash": digest})
        app.revoke_autonomy({"agent_id": AGENT, "tool": "news.get_latest"})
        app.sync_connections(
            {"provider": "composio", "toolkit": "gmail", "agent_id": AGENT}
        )
        app.revoke_connection(
            {"provider": "composio", "toolkit": "gmail", "agent_id": AGENT}
        )
        second = app.compile(_proposal("run_cancelled_kind"))
        app.revoke_approval({"agent_id": AGENT, "intent_hash": second["intent_hash"]})

        verification = app.ledger_verification()
        self.assertTrue(verification["ok"], verification["reason"])
        kinds = {entry["payload"].get("kind") for entry in app.ledger()["entries"]}
        self.assertIn("revocation", kinds)
        self.assertNotIn(SECRET, json.dumps(app.ledger()))


if __name__ == "__main__":
    unittest.main()
