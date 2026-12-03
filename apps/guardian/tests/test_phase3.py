"""Phase 3 tests: mission DAG state, deterministic replay and Mission Control."""

from __future__ import annotations

import json
import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[3]
for part in ("packages/intent-schema/python", "packages/trust-protocol/python", "apps/guardian"):
    sys.path.insert(0, str(ROOT / part))

from guardian.service import GuardianApp, RawResponse, ServiceError  # noqa: E402
from guardian.config import Config  # noqa: E402

MASTER = bytes.fromhex("61" * 32)


def proposal(run_id: str = "run_p3", **extra: Any) -> dict[str, Any]:
    return {
        "run_id": run_id,
        "agent_id": "user_3",
        "tool": "composio.gmail_send_email",
        "action_class": "external_write",
        "args": {"to": "operator@example.com", "subject": "phase 3"},
        "target": "gmail:operator@example.com",
        "risk": "low",
        **extra,
    }


def new_app(tmp: Path) -> GuardianApp:
    return GuardianApp(Config(tmp / "guardian.db", MASTER, None, "127.0.0.1", 0))


def tamper_first_ledger(db_path: Path) -> None:
    conn = sqlite3.connect(db_path)
    try:
        row = conn.execute("SELECT entry_json FROM ledger WHERE seq = 1").fetchone()
        entry = json.loads(row[0])
        entry["payload"]["risk"] = "tampered"
        conn.execute(
            "UPDATE ledger SET entry_json = ? WHERE seq = 1",
            (json.dumps(entry, sort_keys=True),),
        )
        conn.commit()
    finally:
        conn.close()


class Phase3ReplayTest(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.dir = Path(self.tmp.name)
        self.app = new_app(self.dir)

    def _executed_run(self) -> str:
        compiled = self.app.compile(proposal("run_replay"))
        approved = self.app.approve(
            {"intent_hash": compiled["intent_hash"], "approver": "human", "decision": "approved"}
        )
        outcome = self.app.execute(
            {"capability": approved["capability"], "intent": compiled["intent"]}
        )
        self.assertTrue(outcome["ok"])
        return compiled["run_id"]

    def test_replay_is_stable_and_has_no_side_effects(self) -> None:
        run_id = self._executed_run()
        before = len(self.app.store.ledger_entries())
        first = self.app.replay(run_id)
        second = self.app.replay(run_id)
        self.assertTrue(first["ok"], first["reason"])
        self.assertEqual(first["reason"], "ok")
        self.assertTrue(first["dry_run"])
        self.assertFalse(first["executed"])
        self.assertEqual(first["trace_hash"], second["trace_hash"])
        self.assertEqual(len(first["trace_hash"]), 64)
        self.assertEqual(len(self.app.store.ledger_entries()), before)
        self.assertEqual(self.app.store.get_run(run_id)["status"], "succeeded")

    def test_replay_detects_ledger_tampering(self) -> None:
        run_id = self._executed_run()
        tamper_first_ledger(self.dir / "guardian.db")
        result = self.app.replay(run_id)
        self.assertFalse(result["ok"])
        self.assertTrue(result["reason"].startswith("ledger_"), result["reason"])

    def test_replay_unknown_run(self) -> None:
        result = self.app.replay("run_never_existed")
        self.assertFalse(result["ok"])
        self.assertEqual(result["reason"], "unknown_run")


class Phase3MissionControlTest(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.dir = Path(self.tmp.name)
        self.app = new_app(self.dir)

    def test_mission_dag_links_runs_to_nodes(self) -> None:
        graph = {
            "nodes": [
                {"id": "draft", "type": "action"},
                {"id": "send", "type": "approval"},
            ],
            "edges": [{"from": "draft", "to": "send"}],
        }
        mission = self.app.create_mission({"id": "mission_p3", "name": "Draft then send", "graph": graph})
        self.assertEqual(mission["id"], "mission_p3")

        compiled = self.app.compile(
            proposal("run_mission", mission_id="mission_p3", node_id="send")
        )
        view = self.app.mission_view("mission_p3")
        self.assertEqual(view["graph"]["nodes"][1]["run_id"], compiled["run_id"])
        self.assertEqual(view["graph"]["nodes"][1]["run_status"], "pending_approval")
        self.assertIsNone(view["graph"]["nodes"][0]["run_id"])

        with self.assertRaises(ServiceError) as caught:
            self.app.compile(proposal("run_bad_node", mission_id="mission_p3", node_id="missing"))
        self.assertEqual(caught.exception.code, "unknown_mission_node")

    def test_mission_control_state_and_ui(self) -> None:
        self.app.compile(proposal("run_queue"))
        payload, status = self.app.route("GET", "/mission-control/state", None)
        self.assertEqual(status, 200)
        self.assertEqual(len(payload["pending_approvals"]), 1)
        self.assertTrue(payload["ledger"]["ok"])

        response, status = self.app.route("GET", "/ui", None)
        self.assertEqual(status, 200)
        self.assertIsInstance(response, RawResponse)
        self.assertIn("MISSION CONTROL", response.body)
        self.assertIn("text/html", response.content_type)

        approvals, status = self.app.route("GET", "/approvals", None)
        self.assertEqual(status, 200)
        self.assertEqual(approvals["approvals"][0]["run_id"], "run_queue")


if __name__ == "__main__":
    unittest.main()
