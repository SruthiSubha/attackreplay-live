"""
replays.py: canned attack runs for public viewers (Phase 7).

When you deploy AttackReplay publicly with REPLAY_ONLY=true, visitors can't start
live runs (that would spend your Groq quota and let anyone drive your key). Instead
they watch recordings: JSON files in backend/replays/, each a saved list of the
same events a live run streams. You create them with scripts/record_replays.py.
"""

import json
from pathlib import Path

from .config import settings


def list_replays() -> list[dict]:
    folder = Path(settings.replays_dir)
    if not folder.exists():
        return []
    out = []
    for path in sorted(folder.glob("*.json")):
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, OSError):
            continue
        out.append({
            "file": path.stem,
            "scenario": data.get("scenario"),
            "title": data.get("title"),
            "defenses": data.get("defenses", []),
            "success": data.get("success"),
            "events": data.get("events", []),
        })
    return out
