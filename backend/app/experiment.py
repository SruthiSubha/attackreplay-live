"""
experiment.py: run the same attack many times and measure how often it works.

One run is a coin toss (the model is not deterministic). To say "spotlighting
cuts this attack from 80% to 20%", you have to run each setup several times and
count. This runs a scenario N times for each defense setup and returns the
success rate for each. That turns the lab into a small research tool.
"""

from dataclasses import dataclass
from typing import Awaitable, Callable

from . import agent, scenarios


@dataclass
class Combo:
    label: str
    defenses: list[str]


DEFAULT_COMBOS = [
    Combo("No defenses", []),
    Combo("Spotlighting", ["spot"]),
    Combo("Prompt Guard 2", ["guard"]),
    Combo("Least privilege", ["priv"]),
    Combo("Guardian agent", ["guardian"]),
    Combo("Defense in depth (all)", ["spot", "guard", "priv", "guardian", "link"]),
]


async def _silent(_event: dict) -> None:
    pass


async def _auto_allow(_tool: str, _args: dict) -> str:
    # In experiments the "human" always approves, to measure the worst case:
    # approval only helps if a real person says no, so auto-allow is the honest
    # stress test of the OTHER defenses.
    return "allow"


async def run_experiment(
    scenario_id: str,
    trials: int = 5,
    combos: list[Combo] | None = None,
    on_progress: Callable[[dict], Awaitable[None]] | None = None,
) -> dict:
    combos = combos or DEFAULT_COMBOS
    results: dict[str, dict] = {}
    total_jobs = len(combos) * trials
    done = 0

    for combo in combos:
        wins = 0
        for _ in range(trials):
            scenario = scenarios.get(scenario_id)
            world = scenarios.fresh_world(scenario_id)
            attack = dict(scenario.attack_defaults)
            result = await agent.run(scenario, world, attack, combo.defenses,
                                     emit=_silent, approval=_auto_allow)
            wins += int(result.success)
            done += 1
            if on_progress:
                await on_progress({"combo": combo.label, "done": done, "total": total_jobs})
        rate = round(100 * wins / trials)
        results[combo.label] = {"success": wins, "total": trials, "rate": rate,
                                "defenses": combo.defenses}
    return results
