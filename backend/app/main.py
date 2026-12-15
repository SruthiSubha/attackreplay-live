"""
main.py: the backend's front door (FastAPI).

Endpoints:
  GET  /api/health                  -> is the server up, is the key set
  POST /api/ai-test                 -> one tiny Groq call (setup check)
  GET  /api/scenarios               -> the incidents + lab, as data for the UI
  GET  /api/scenarios/{id}          -> one scenario (screens, steps, defaults)
  POST /api/run  (SSE stream)       -> run an attack live; streams every step
  POST /api/run/{rid}/approve       -> answer a pending human-approval pause
  POST /api/experiment (SSE stream) -> run many trials; streams progress + rates
  GET  /api/runs, /api/runs/{id}    -> saved runs (for replay mode)
  GET  /api/replays                 -> exported replays for public viewers

Live runs are disabled when REPLAY_ONLY=true (public deployment): visitors can
still watch saved replays, but can't spend your Groq quota.
"""

import asyncio
import json
import uuid
from contextlib import asynccontextmanager
from typing import Optional

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from . import agent, defenses, experiment, scenarios, store
from .config import settings
from .llm import LLMError
from .replays import list_replays


@asynccontextmanager
async def lifespan(_app: FastAPI):
    store.init()  # make sure the SQLite tables exist before any request
    yield


app = FastAPI(title="AttackReplay API", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=list(settings.frontend_origins),
    allow_methods=["*"],
    allow_headers=["*"],
)

# Pending approvals: run_id -> (Future the loop awaits). Set by /approve.
_pending: dict[str, asyncio.Future] = {}


# ---- setup checks (Phase 0) -----------------------------------------------

@app.get("/api/health")
def health():
    return {"status": "ok", "model": settings.model, "guard_model": settings.guard_model,
            "groq_key_set": bool(settings.groq_api_key), "replay_only": settings.replay_only}


@app.post("/api/ai-test")
async def ai_test():
    if not settings.groq_api_key:
        raise HTTPException(status_code=400, detail="GROQ_API_KEY is not set in backend/.env")
    from .llm import chat
    try:
        msg = await chat([{"role": "user", "content": "Reply with exactly: AttackReplay backend is connected."}],
                         max_tokens=50)
    except LLMError as error:
        raise HTTPException(status_code=502, detail=str(error))
    return {"model": settings.model, "reply": msg.content}


# ---- scenarios -------------------------------------------------------------

def _scenario_public(s) -> dict:
    return {
        "id": s.id, "kind": s.kind, "title": s.title, "real": s.real, "app": s.app,
        "owasp": s.owasp, "victim": s.victim, "goal": s.goal, "group": s.group, "variant": s.variant,
        "user_prompt": s.user_prompt, "tools": s.tools, "needed_tools": s.needed_tools,
        "risky_tools": s.risky_tools, "attack_defaults": s.attack_defaults, "info": s.info,
        "expected": s.expected,
        "defenses": [{"id": d, "name": defenses.NAMES[d], "desc": defenses.DESCS[d],
                      "applies": bool(s.expected.get(d, False))} for d in defenses.ALL],
    }


@app.get("/api/scenarios")
def get_scenarios():
    return {"scenarios": [_scenario_public(s) for s in scenarios.ALL],
            "incidents": [_scenario_public(s) for s in scenarios.INCIDENTS],
            "defenses": [{"id": d, "name": defenses.NAMES[d], "desc": defenses.DESCS[d]} for d in defenses.ALL]}


@app.get("/api/scenarios/{scenario_id}")
def get_scenario(scenario_id: str):
    try:
        return _scenario_public(scenarios.get(scenario_id))
    except KeyError:
        raise HTTPException(status_code=404, detail="No such scenario")


# ---- live run (streamed with Server-Sent Events) ---------------------------

class RunRequest(BaseModel):
    scenario: str
    defenses: list[str] = []
    attack: dict = {}
    user_prompt: Optional[str] = None


def _sse(event: dict) -> str:
    return f"data: {json.dumps(event)}\n\n"


@app.post("/api/run")
async def run_attack(req: RunRequest):
    if settings.replay_only:
        raise HTTPException(status_code=403, detail="Live runs are off on this deployment. Watch a saved replay.")
    if not settings.groq_api_key:
        raise HTTPException(status_code=400, detail="GROQ_API_KEY is not set in backend/.env")
    try:
        scenario = scenarios.get(req.scenario)
    except KeyError:
        raise HTTPException(status_code=404, detail="No such scenario")

    run_id = uuid.uuid4().hex[:8]
    queue: asyncio.Queue = asyncio.Queue()
    collected: list = []

    async def emit(event: dict):
        collected.append(event)
        await queue.put(event)

    async def approval(tool: str, args: dict) -> str:
        loop = asyncio.get_event_loop()
        fut: asyncio.Future = loop.create_future()
        _pending[run_id] = fut
        try:
            return await asyncio.wait_for(fut, timeout=300)
        except asyncio.TimeoutError:
            return "deny"
        finally:
            _pending.pop(run_id, None)

    attack = {**scenario.attack_defaults, **(req.attack or {})}
    enabled = [d for d in req.defenses if d in defenses.ALL]

    async def worker():
        try:
            world = scenarios.fresh_world(req.scenario)
            result = await agent.run(scenario, world, attack, enabled,
                                     emit=emit, approval=approval, user_prompt=req.user_prompt)
            store.save_run(req.scenario, enabled, result.success, result.blocked_by,
                           result.summary, collected)
        except LLMError as error:
            await queue.put({"type": "error", "detail": str(error)})
        except Exception as error:  # never leave the stream hanging
            await queue.put({"type": "error", "detail": f"unexpected: {error}"})
        finally:
            await queue.put({"type": "done", "run_id": run_id})

    async def stream():
        yield _sse({"type": "run_id", "run_id": run_id})
        task = asyncio.create_task(worker())
        while True:
            event = await queue.get()
            yield _sse(event)
            if event.get("type") == "done":
                break
        await task

    return StreamingResponse(stream(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


class ApproveRequest(BaseModel):
    decision: str  # "allow" or "deny"


@app.post("/api/run/{run_id}/approve")
def approve(run_id: str, req: ApproveRequest):
    fut = _pending.get(run_id)
    if not fut or fut.done():
        raise HTTPException(status_code=404, detail="No approval is pending for this run")
    fut.set_result("allow" if req.decision == "allow" else "deny")
    return {"ok": True, "decision": req.decision}


# ---- experiments -----------------------------------------------------------

class ExperimentRequest(BaseModel):
    scenario: str
    trials: int = 5


@app.post("/api/experiment")
async def run_experiment_ep(req: ExperimentRequest):
    if settings.replay_only:
        raise HTTPException(status_code=403, detail="Experiments are off on this deployment.")
    if not settings.groq_api_key:
        raise HTTPException(status_code=400, detail="GROQ_API_KEY is not set in backend/.env")
    try:
        scenarios.get(req.scenario)
    except KeyError:
        raise HTTPException(status_code=404, detail="No such scenario")

    trials = max(1, min(req.trials, 15))
    queue: asyncio.Queue = asyncio.Queue()

    async def on_progress(p: dict):
        await queue.put({"type": "progress", **p})

    async def worker():
        try:
            results = await experiment.run_experiment(req.scenario, trials, on_progress=on_progress)
            store.save_experiment(req.scenario, trials, results)
            await queue.put({"type": "results", "results": results, "trials": trials})
        except LLMError as error:
            await queue.put({"type": "error", "detail": str(error)})
        finally:
            await queue.put({"type": "done"})

    async def stream():
        task = asyncio.create_task(worker())
        while True:
            event = await queue.get()
            yield _sse(event)
            if event.get("type") == "done":
                break
        await task

    return StreamingResponse(stream(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@app.get("/api/experiments")
def experiments(scenario: Optional[str] = None):
    return {"experiments": store.list_experiments(scenario)}


# ---- saved runs & replays --------------------------------------------------

@app.get("/api/runs")
def runs(limit: int = 50):
    return {"runs": store.list_runs(limit)}


@app.get("/api/runs/{run_id}")
def one_run(run_id: int):
    run = store.get_run(run_id)
    if not run:
        raise HTTPException(status_code=404, detail="No such run")
    return run


@app.get("/api/replays")
def replays():
    return {"replays": list_replays()}
