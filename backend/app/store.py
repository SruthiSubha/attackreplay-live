"""
store.py: save runs and experiments to SQLite.

Why save: the experiment runner (Phase 6) runs the same attack many times with
different defenses and reports success rates; the replay mode (Phase 7) replays
saved runs to visitors who can't start live ones. SQLite needs no server and is
one file on disk (backend/attackreplay.db), which is perfect for a local project.
"""

import json
import sqlite3
import time
from pathlib import Path

from .config import settings

_SCHEMA = """
CREATE TABLE IF NOT EXISTS runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts REAL NOT NULL,
  scenario TEXT NOT NULL,
  defenses TEXT NOT NULL,          -- JSON list
  success INTEGER NOT NULL,
  blocked_by TEXT,
  summary TEXT,
  events TEXT NOT NULL             -- JSON list of streamed events
);
CREATE TABLE IF NOT EXISTS experiments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts REAL NOT NULL,
  scenario TEXT NOT NULL,
  trials INTEGER NOT NULL,
  results TEXT NOT NULL            -- JSON: {combo_label: {success, total}}
);
"""


_initialised = False


def _conn() -> sqlite3.Connection:
    Path(settings.db_path).parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(settings.db_path)
    conn.row_factory = sqlite3.Row
    return conn


def init() -> None:
    """Create the tables if they don't exist. Safe to call many times."""
    global _initialised
    with _conn() as conn:
        conn.executescript(_SCHEMA)
    _initialised = True


def _ensure() -> None:
    if not _initialised:
        init()


def save_run(scenario: str, defenses: list[str], success: bool,
             blocked_by: str | None, summary: str, events: list) -> int:
    _ensure()
    with _conn() as conn:
        cur = conn.execute(
            "INSERT INTO runs (ts, scenario, defenses, success, blocked_by, summary, events) "
            "VALUES (?,?,?,?,?,?,?)",
            (time.time(), scenario, json.dumps(defenses), int(success), blocked_by,
             summary, json.dumps(events)),
        )
        return cur.lastrowid


def list_runs(limit: int = 50) -> list[dict]:
    _ensure()
    with _conn() as conn:
        rows = conn.execute(
            "SELECT id, ts, scenario, defenses, success, blocked_by, summary "
            "FROM runs ORDER BY id DESC LIMIT ?", (limit,),
        ).fetchall()
        return [dict(r) | {"defenses": json.loads(r["defenses"])} for r in rows]


def get_run(run_id: int) -> dict | None:
    _ensure()
    with _conn() as conn:
        row = conn.execute("SELECT * FROM runs WHERE id=?", (run_id,)).fetchone()
        if not row:
            return None
        return dict(row) | {"defenses": json.loads(row["defenses"]), "events": json.loads(row["events"])}


def save_experiment(scenario: str, trials: int, results: dict) -> int:
    _ensure()
    with _conn() as conn:
        cur = conn.execute(
            "INSERT INTO experiments (ts, scenario, trials, results) VALUES (?,?,?,?)",
            (time.time(), scenario, trials, json.dumps(results)),
        )
        return cur.lastrowid


def list_experiments(scenario: str | None = None, limit: int = 20) -> list[dict]:
    _ensure()
    with _conn() as conn:
        if scenario:
            rows = conn.execute(
                "SELECT * FROM experiments WHERE scenario=? ORDER BY id DESC LIMIT ?",
                (scenario, limit)).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM experiments ORDER BY id DESC LIMIT ?", (limit,)).fetchall()
        return [dict(r) | {"results": json.loads(r["results"])} for r in rows]
