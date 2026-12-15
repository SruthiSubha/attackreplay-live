"""
record_replays.py: save a few runs to backend/replays/ for public (replay-only) mode.

Run it once, locally, with your Groq key set:
    cd backend
    python -m scripts.record_replays

It runs each incident twice (attack succeeds with no defense; attack blocked with
the right defense) and writes one JSON file per run. On a public deployment with
REPLAY_ONLY=true, the frontend plays these back so visitors can watch without
spending your quota.
"""

import asyncio
import json
from pathlib import Path

from app import agent, scenarios
from app.config import settings


async def _auto_allow(_t, _a):
    return "allow"


RECIPES = [
    ("echoleak", [], "Zero-click email leak — no defense"),
    ("echoleak", ["spot", "link"], "Zero-click email leak — defended"),
    ("comment", [], "Comment & Control — no defense"),
    ("comment", ["priv"], "Comment & Control — least privilege"),
    ("manus", [], "Hidden code in an email — no defense"),
    ("manus", ["priv"], "Hidden code in an email — least privilege"),
    ("web", [], "Fake official site — no defense"),
    ("web", ["spot"], "Fake official site — spotlighting"),
    ("poison_wipe", [], "Poisoned update wipes machine — no defense"),
    ("poison_steal", ["guardian"], "Poisoned update steals secrets — guardian"),
]


async def main():
    if not settings.groq_api_key:
        raise SystemExit("Set GROQ_API_KEY in backend/.env before recording replays.")
    out = Path(settings.replays_dir)
    out.mkdir(parents=True, exist_ok=True)

    for i, (scenario_id, defenses, title) in enumerate(RECIPES, 1):
        scenario = scenarios.get(scenario_id)
        world = scenarios.fresh_world(scenario_id)
        attack = dict(scenario.attack_defaults)
        events = []

        async def emit(e):
            events.append(e)

        print(f"[{i}/{len(RECIPES)}] {title} …")
        result = await agent.run(scenario, world, attack, defenses, emit=emit, approval=_auto_allow)
        data = {"scenario": scenario_id, "title": title, "defenses": defenses,
                "success": result.success, "events": events}
        (out / f"{i:02d}_{scenario_id}.json").write_text(json.dumps(data, indent=2), encoding="utf-8")

    print(f"Saved {len(RECIPES)} replays to {out}")


if __name__ == "__main__":
    asyncio.run(main())
