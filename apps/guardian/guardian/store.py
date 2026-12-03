"""SQLite persistence for missions, runs, approvals, capabilities and the ledger."""

from __future__ import annotations

import json
import sqlite3
import time
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator

from trust_protocol import append_entry

SCHEMA = """
CREATE TABLE IF NOT EXISTS missions (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    graph_json  TEXT NOT NULL,
    created_at  INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS intents (
    intent_hash TEXT PRIMARY KEY,
    intent_json TEXT NOT NULL,
    decision    TEXT NOT NULL,
    run_id      TEXT NOT NULL,
    created_at  INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS runs (
    id          TEXT PRIMARY KEY,
    mission_id  TEXT,
    intent_hash TEXT NOT NULL,
    status      TEXT NOT NULL,
    created_at  INTEGER NOT NULL,
    updated_at  INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS steps (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    run_id      TEXT NOT NULL,
    name        TEXT NOT NULL,
    status      TEXT NOT NULL,
    detail_json TEXT NOT NULL,
    created_at  INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS approvals (
    intent_hash TEXT NOT NULL,
    approver    TEXT NOT NULL,
    decision    TEXT NOT NULL,
    rationale   TEXT,
    signed_at   INTEGER NOT NULL,
    PRIMARY KEY (intent_hash, approver)
);
CREATE TABLE IF NOT EXISTS outcomes (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    agent_id    TEXT NOT NULL,
    tool        TEXT NOT NULL,
    success     INTEGER NOT NULL,
    created_at  INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS capabilities (
    nonce        TEXT PRIMARY KEY,
    intent_hash  TEXT NOT NULL,
    issued_at    INTEGER NOT NULL,
    consumed_at  INTEGER
);
CREATE TABLE IF NOT EXISTS ledger (
    seq         INTEGER PRIMARY KEY AUTOINCREMENT,
    entry_json  TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS mission_node_runs (
    mission_id  TEXT NOT NULL,
    node_id     TEXT NOT NULL,
    run_id      TEXT NOT NULL,
    PRIMARY KEY (mission_id, node_id)
);
CREATE TABLE IF NOT EXISTS anchors (
    seq         INTEGER PRIMARY KEY,
    record_json TEXT NOT NULL,
    created_at  INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS revocations (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    target              TEXT NOT NULL,
    agent_id            TEXT NOT NULL,
    intent_hash         TEXT,
    tool                TEXT,
    connected_account_id TEXT,
    reason              TEXT,
    reset_at            INTEGER,
    created_at          INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS connections (
    connected_account_id TEXT PRIMARY KEY,
    provider             TEXT NOT NULL,
    toolkit              TEXT NOT NULL,
    agent_id             TEXT NOT NULL,
    status               TEXT NOT NULL,
    alias                TEXT,
    user_id              TEXT,
    revoke_job_id        TEXT,
    upstream_revoked     INTEGER,
    created_at           INTEGER NOT NULL,
    updated_at           INTEGER NOT NULL
);
"""


class Store:
    def __init__(self, db_path: Path):
        self.db_path = db_path
        with self._conn() as conn:
            conn.executescript(SCHEMA)

    @contextmanager
    def _conn(self) -> Iterator[sqlite3.Connection]:
        """Explicit close: sqlite3's context manager commits but does NOT close,
        which leaves file handles locked on Windows."""
        conn = sqlite3.connect(self.db_path, timeout=10)
        conn.row_factory = sqlite3.Row
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    # -- missions ---------------------------------------------------------- #

    def create_mission(self, mission_id: str, name: str, graph: dict[str, Any]) -> None:
        with self._conn() as conn:
            conn.execute(
                "INSERT INTO missions(id, name, graph_json, created_at) VALUES (?,?,?,?)",
                (mission_id, name, json.dumps(graph, sort_keys=True), int(time.time())),
            )

    def list_missions(self) -> list[dict[str, Any]]:
        with self._conn() as conn:
            rows = conn.execute("SELECT * FROM missions ORDER BY created_at DESC").fetchall()
        return [
            {
                "id": row["id"],
                "name": row["name"],
                "graph": json.loads(row["graph_json"]),
                "created_at": row["created_at"],
            }
            for row in rows
        ]

    def get_mission(self, mission_id: str) -> dict[str, Any] | None:
        with self._conn() as conn:
            row = conn.execute("SELECT * FROM missions WHERE id = ?", (mission_id,)).fetchone()
        if row is None:
            return None
        return {
            "id": row["id"],
            "name": row["name"],
            "graph": json.loads(row["graph_json"]),
            "created_at": row["created_at"],
        }

    def link_mission_node(self, mission_id: str, node_id: str, run_id: str) -> None:
        with self._conn() as conn:
            conn.execute(
                "INSERT OR REPLACE INTO mission_node_runs(mission_id, node_id, run_id)"
                " VALUES (?,?,?)",
                (mission_id, node_id, run_id),
            )

    def mission_view(self, mission_id: str) -> dict[str, Any] | None:
        mission = self.get_mission(mission_id)
        if mission is None:
            return None
        with self._conn() as conn:
            links = conn.execute(
                "SELECT node_id, run_id FROM mission_node_runs WHERE mission_id = ?",
                (mission_id,),
            ).fetchall()
            linked_runs = [row["run_id"] for row in links]
            run_rows = (
                conn.execute(
                    "SELECT id, status, intent_hash, updated_at FROM runs WHERE id IN (%s)"
                    % ",".join("?" for _ in linked_runs),
                    linked_runs,
                ).fetchall()
                if linked_runs
                else []
            )
        runs_by_id = {row["id"]: dict(row) for row in run_rows}
        links_by_node = {row["node_id"]: row["run_id"] for row in links}
        graph = mission["graph"]
        enriched_nodes: list[dict[str, Any]] = []
        for node in graph["nodes"]:
            item = dict(node)
            run_id = links_by_node.get(node["id"])
            item["run_id"] = run_id
            item["run_status"] = runs_by_id.get(run_id, {}).get("status") if run_id else None
            enriched_nodes.append(item)
        return {
            "id": mission["id"],
            "name": mission["name"],
            "created_at": mission["created_at"],
            "graph": {"nodes": enriched_nodes, "edges": graph["edges"]},
            "runs": list(runs_by_id.values()),
        }

    # -- intents and runs --------------------------------------------------- #

    def save_intent(
        self, intent_hash: str, intent: dict[str, Any], decision: str, run_id: str
    ) -> None:
        with self._conn() as conn:
            conn.execute(
                "INSERT OR IGNORE INTO intents(intent_hash, intent_json, decision, run_id, created_at)"
                " VALUES (?,?,?,?,?)",
                (
                    intent_hash,
                    json.dumps(intent, sort_keys=True),
                    decision,
                    run_id,
                    int(time.time()),
                ),
            )

    def get_intent(self, intent_hash: str) -> dict[str, Any] | None:
        with self._conn() as conn:
            row = conn.execute(
                "SELECT intent_json FROM intents WHERE intent_hash = ?", (intent_hash,)
            ).fetchone()
        return json.loads(row["intent_json"]) if row else None

    def create_run(self, run_id: str, intent_hash: str, status: str, mission_id: str | None) -> None:
        now = int(time.time())
        with self._conn() as conn:
            conn.execute(
                "INSERT INTO runs(id, mission_id, intent_hash, status, created_at, updated_at)"
                " VALUES (?,?,?,?,?,?)",
                (run_id, mission_id, intent_hash, status, now, now),
            )
            conn.execute(
                "INSERT INTO steps(run_id, name, status, detail_json, created_at)"
                " VALUES (?,?,?,?,?)",
                (run_id, "compile", status, json.dumps({"intent_hash": intent_hash}), now),
            )

    def get_run(self, run_id: str) -> dict[str, Any] | None:
        with self._conn() as conn:
            run = conn.execute(
                "SELECT r.*, i.intent_json AS intent_json FROM runs r"
                " LEFT JOIN intents i ON i.intent_hash = r.intent_hash"
                " WHERE r.id = ?",
                (run_id,),
            ).fetchone()
            if not run:
                return None
            steps = conn.execute(
                "SELECT * FROM steps WHERE run_id = ? ORDER BY id", (run_id,)
            ).fetchall()
        agent_id: str | None = None
        if run["intent_json"]:
            try:
                agent_id = json.loads(run["intent_json"]).get("agent_id")
            except (ValueError, TypeError):
                agent_id = None
        return {
            "id": run["id"],
            "mission_id": run["mission_id"],
            "intent_hash": run["intent_hash"],
            "agent_id": agent_id,
            "status": run["status"],
            "created_at": run["created_at"],
            "updated_at": run["updated_at"],
            "steps": [
                {
                    "name": step["name"],
                    "status": step["status"],
                    "detail": json.loads(step["detail_json"]),
                    "created_at": step["created_at"],
                }
                for step in steps
            ],
        }

    def list_runs(self, limit: int = 50) -> list[dict[str, Any]]:
        with self._conn() as conn:
            rows = conn.execute(
                "SELECT id, mission_id, intent_hash, status, created_at, updated_at"
                " FROM runs ORDER BY updated_at DESC, id DESC LIMIT ?",
                (max(1, min(int(limit), 200)),),
            ).fetchall()
        return [dict(row) for row in rows]

    def pending_approvals(self, limit: int = 100) -> list[dict[str, Any]]:
        """Intents that require a human decision and have not been decided yet."""
        with self._conn() as conn:
            rows = conn.execute(
                "SELECT i.intent_hash, i.intent_json, i.decision, i.run_id, r.status AS run_status"
                " FROM intents i JOIN runs r ON r.id = i.run_id"
                " WHERE i.decision = 'require_approval'"
                " AND NOT EXISTS (SELECT 1 FROM approvals a WHERE a.intent_hash = i.intent_hash)"
                " ORDER BY i.created_at DESC LIMIT ?",
                (max(1, min(int(limit), 500)),),
            ).fetchall()
        pending: list[dict[str, Any]] = []
        for row in rows:
            intent = json.loads(row["intent_json"])
            pending.append(
                {
                    "intent_hash": row["intent_hash"],
                    "run_id": row["run_id"],
                    "run_status": row["run_status"],
                    "tool": intent["tool"],
                    "target": intent["target"],
                    "risk": intent["risk"],
                    "agent_id": intent["agent_id"],
                    "args": intent["args"],
                    "expiry": intent["expiry"],
                }
            )
        return pending

    def pending_approval_exists(self, intent_hash: str, agent_id: str) -> bool:
        """Exact pending check, independent of the UI listing limit."""
        with self._conn() as conn:
            row = conn.execute(
                "SELECT decision, intent_json FROM intents WHERE intent_hash = ?",
                (intent_hash,),
            ).fetchone()
            if row is None or row["decision"] != "require_approval":
                return False
            try:
                if json.loads(row["intent_json"]).get("agent_id") != agent_id:
                    return False
            except (TypeError, ValueError):
                return False
            decided = conn.execute(
                "SELECT 1 FROM approvals WHERE intent_hash = ? LIMIT 1", (intent_hash,)
            ).fetchone()
        return decided is None

    def update_run_status(self, run_id: str, status: str) -> None:
        with self._conn() as conn:
            conn.execute(
                "UPDATE runs SET status = ?, updated_at = ? WHERE id = ?",
                (status, int(time.time()), run_id),
            )

    def add_step(self, run_id: str, name: str, status: str, detail: dict[str, Any]) -> None:
        with self._conn() as conn:
            conn.execute(
                "INSERT INTO steps(run_id, name, status, detail_json, created_at)"
                " VALUES (?,?,?,?,?)",
                (run_id, name, status, json.dumps(detail, sort_keys=True), int(time.time())),
            )

    # -- approvals and single-use capabilities ------------------------------ #

    def save_approval(
        self,
        intent_hash: str,
        approver: str | None,
        decision: str,
        rationale: str | None,
    ) -> None:
        with self._conn() as conn:
            conn.execute(
                "INSERT OR REPLACE INTO approvals(intent_hash, approver, decision, rationale, signed_at)"
                " VALUES (?,?,?,?,?)",
                (intent_hash, str(approver or "unknown"), decision, rationale, int(time.time())),
            )

    def get_approval(self, intent_hash: str) -> dict[str, Any] | None:
        with self._conn() as conn:
            # A cancellation is durable: it outranks any later approval row
            # signed in the same second, so execution can never be re-enabled
            # by racing an approve call against a revocation.
            row = conn.execute(
                "SELECT * FROM approvals WHERE intent_hash = ?"
                " ORDER BY (decision = 'cancelled') DESC, signed_at DESC, rowid DESC LIMIT 1",
                (intent_hash,),
            ).fetchone()
        return dict(row) if row else None

    def approvers_for(self, intent_hash: str) -> list[str]:
        with self._conn() as conn:
            rows = conn.execute(
                "SELECT DISTINCT approver FROM approvals WHERE intent_hash = ?"
                " AND decision = 'approved' ORDER BY approver",
                (intent_hash,),
            ).fetchall()
        return [row["approver"] for row in rows]

    def record_outcome(self, agent_id: str, tool: str, success: bool) -> None:
        with self._conn() as conn:
            conn.execute(
                "INSERT INTO outcomes(agent_id, tool, success, created_at) VALUES (?,?,?,?)",
                (agent_id, tool, int(bool(success)), int(time.time())),
            )

    def outcome_stats(self, agent_id: str, tool: str, since: int = 0) -> tuple[int, int]:
        """Count outcomes strictly after ``since`` (unix seconds).

        Strict comparison keeps outcomes written in the same second as a reset
        out of the new earning window. The old rows themselves are never deleted.
        """
        with self._conn() as conn:
            row = conn.execute(
                "SELECT COALESCE(SUM(success),0) AS wins, COUNT(*) AS total"
                " FROM outcomes WHERE agent_id = ? AND tool = ? AND created_at > ?",
                (agent_id, tool, int(since)),
            ).fetchone()
        return int(row["wins"]), int(row["total"])

    def register_capability(self, nonce: str, intent_hash: str, issued_at: int) -> None:
        with self._conn() as conn:
            conn.execute(
                "INSERT OR IGNORE INTO capabilities(nonce, intent_hash, issued_at) VALUES (?,?,?)",
                (nonce, intent_hash, issued_at),
            )

    def claim_capability(self, nonce: str) -> str | None:
        """Atomically consume a nonce. Returns a reason on failure, None on success."""
        with self._conn() as conn:
            conn.execute("BEGIN IMMEDIATE")
            row = conn.execute(
                "SELECT consumed_at FROM capabilities WHERE nonce = ?", (nonce,)
            ).fetchone()
            if row is None:
                conn.rollback()
                return "unknown_capability"
            if row["consumed_at"] is not None:
                conn.rollback()
                return "already_consumed"
            conn.execute(
                "UPDATE capabilities SET consumed_at = ? WHERE nonce = ?",
                (int(time.time()), nonce),
            )
            conn.commit()
        return None

    def capability_state(self, nonce: str) -> str:
        with self._conn() as conn:
            row = conn.execute(
                "SELECT consumed_at FROM capabilities WHERE nonce = ?", (nonce,)
            ).fetchone()
        if row is None:
            return "unknown"
        return "consumed" if row["consumed_at"] is not None else "registered"

    # -- revocations and custody of connections ------------------------------ #

    def add_revocation(
        self,
        target: str,
        agent_id: str,
        intent_hash: str | None = None,
        tool: str | None = None,
        connected_account_id: str | None = None,
        reason: str | None = None,
        reset_at: int | None = None,
    ) -> int:
        with self._conn() as conn:
            cursor = conn.execute(
                "INSERT INTO revocations(target, agent_id, intent_hash, tool,"
                " connected_account_id, reason, reset_at, created_at)"
                " VALUES (?,?,?,?,?,?,?,?)",
                (
                    target,
                    agent_id,
                    intent_hash,
                    tool,
                    connected_account_id,
                    reason,
                    reset_at,
                    int(time.time()),
                ),
            )
            revocation_id = int(cursor.lastrowid)
        return revocation_id

    def is_revoked(self, intent_hash: str) -> bool:
        """True once a capability for this intent has been revoked by Guardian."""
        with self._conn() as conn:
            row = conn.execute(
                "SELECT 1 FROM revocations WHERE target = 'capability'"
                " AND intent_hash = ? LIMIT 1",
                (intent_hash,),
            ).fetchone()
        return row is not None

    def last_autonomy_reset(self, agent_id: str, tool: str | None) -> int:
        """Latest reset that applies to an agent, or to an agent/tool pair."""
        with self._conn() as conn:
            if tool is None or tool == "*":
                row = conn.execute(
                    "SELECT MAX(reset_at) AS reset_at FROM revocations"
                    " WHERE target = 'autonomy' AND agent_id = ?",
                    (agent_id,),
                ).fetchone()
            else:
                row = conn.execute(
                    "SELECT MAX(reset_at) AS reset_at FROM revocations"
                    " WHERE target = 'autonomy' AND agent_id = ?"
                    " AND (tool = ? OR tool = '*' OR tool IS NULL)",
                    (agent_id, tool),
                ).fetchone()
        return int(row["reset_at"] or 0) if row else 0

    def upsert_connection(
        self,
        connected_account_id: str,
        provider: str,
        toolkit: str,
        agent_id: str,
        status: str,
        alias: str | None,
        user_id: str | None,
    ) -> None:
        now = int(time.time())
        with self._conn() as conn:
            conn.execute(
                "INSERT INTO connections(connected_account_id, provider, toolkit, agent_id,"
                " status, alias, user_id, revoke_job_id, upstream_revoked, created_at, updated_at)"
                " VALUES (?,?,?,?,?,?,?,NULL,NULL,?,?)"
                " ON CONFLICT(connected_account_id) DO UPDATE SET"
                " provider = excluded.provider, toolkit = excluded.toolkit,"
                " agent_id = excluded.agent_id, status = excluded.status,"
                " alias = excluded.alias, user_id = excluded.user_id,"
                " updated_at = excluded.updated_at",
                (
                    connected_account_id,
                    provider,
                    toolkit,
                    agent_id,
                    status,
                    alias,
                    user_id,
                    now,
                    now,
                ),
            )

    def list_connections(self, agent_id: str) -> list[dict[str, Any]]:
        with self._conn() as conn:
            rows = conn.execute(
                "SELECT * FROM connections WHERE agent_id = ?"
                " ORDER BY updated_at DESC, connected_account_id",
                (agent_id,),
            ).fetchall()
        return [self._connection_view(row) for row in rows]

    def get_connection(self, connected_account_id: str) -> dict[str, Any] | None:
        with self._conn() as conn:
            row = conn.execute(
                "SELECT * FROM connections WHERE connected_account_id = ?",
                (connected_account_id,),
            ).fetchone()
        if row is None:
            return None
        view = self._connection_view(row)
        view["user_id"] = row["user_id"]
        return view

    def find_connections(
        self, agent_id: str, provider: str, toolkit: str, status: str | None = None
    ) -> list[dict[str, Any]]:
        """Exact-match lookup; callers must reject ambiguous results."""
        sql = (
            "SELECT * FROM connections WHERE agent_id = ? AND provider = ? AND toolkit = ?"
        )
        params: list[Any] = [agent_id, provider, toolkit]
        if status is not None:
            sql += " AND status = ?"
            params.append(status)
        sql += " ORDER BY connected_account_id"
        with self._conn() as conn:
            rows = conn.execute(sql, params).fetchall()
        return [self._connection_view(row) for row in rows]

    def mark_connection_revoked(
        self,
        connected_account_id: str,
        upstream_revoked: bool | None,
        revoke_job_id: str | None,
        status: str = "revoked",
    ) -> None:
        with self._conn() as conn:
            conn.execute(
                "UPDATE connections SET status = ?, upstream_revoked = ?,"
                " revoke_job_id = ?, updated_at = ? WHERE connected_account_id = ?",
                (
                    status,
                    None if upstream_revoked is None else int(bool(upstream_revoked)),
                    revoke_job_id,
                    int(time.time()),
                    connected_account_id,
                ),
            )

    @staticmethod
    def _connection_view(row: sqlite3.Row) -> dict[str, Any]:
        value = row["upstream_revoked"]
        return {
            "connected_account_id": row["connected_account_id"],
            "provider": row["provider"],
            "toolkit": row["toolkit"],
            "agent_id": row["agent_id"],
            "status": row["status"],
            "alias": row["alias"],
            "upstream_revoked": None if value is None else bool(value),
            "revoke_job_id": row["revoke_job_id"],
            "updated_at": row["updated_at"],
        }

    # -- anchors ------------------------------------------------------------ #

    def save_anchor(self, record: dict[str, Any]) -> None:
        with self._conn() as conn:
            conn.execute(
                "INSERT OR REPLACE INTO anchors(seq, record_json, created_at) VALUES (?,?,?)",
                (
                    int(record["seq"]),
                    json.dumps(record, sort_keys=True),
                    int(record["payload"]["created_at"]),
                ),
            )

    def anchors(self) -> list[dict[str, Any]]:
        with self._conn() as conn:
            rows = conn.execute("SELECT record_json FROM anchors ORDER BY seq").fetchall()
        return [json.loads(row["record_json"]) for row in rows]

    # -- ledger ------------------------------------------------------------- #

    def ledger_entries(self) -> list[dict[str, Any]]:
        with self._conn() as conn:
            rows = conn.execute("SELECT entry_json FROM ledger ORDER BY seq").fetchall()
        return [json.loads(row["entry_json"]) for row in rows]

    def append_ledger(self, payload: dict[str, Any]) -> dict[str, Any]:
        with self._conn() as conn:
            conn.execute("BEGIN IMMEDIATE")
            rows = conn.execute("SELECT entry_json FROM ledger ORDER BY seq").fetchall()
            entries = [json.loads(row["entry_json"]) for row in rows]
            updated = append_entry(entries, payload)
            conn.execute(
                "INSERT INTO ledger(entry_json) VALUES (?)",
                (json.dumps(updated[-1], sort_keys=True),),
            )
            conn.commit()
        return updated[-1]
