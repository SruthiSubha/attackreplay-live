# Phases 6 & 7: experiments (the research) and deployment

Phase 6 turns the lab into evidence. Phase 7 gets it online safely.

---

## Phase 6: experiments (`backend/app/experiment.py`, `frontend/app/experiments`)

One attack run is a coin toss — the model isn't deterministic, so it might fall
for a trick this time and resist the next. You can't conclude anything from one
run. So the experiment runner runs the **same attack many times** for each
defense setup and counts how often it succeeds.

The backend runs each combo (no defense, spotlighting, Prompt Guard 2, least
privilege, guardian, and all-of-them) `N` times and streams progress, then the
final **success rate** per setup. The frontend draws them as bars. That's how
you get a real finding like:

> "On the zero-click email leak, no defense succeeds ~9/10 times; spotlighting
> drops it to ~1/10; defense-in-depth to 0/10."

One honest detail: in experiments the simulated human **always approves**. That
measures the worst case — approval only helps if a real person says no — so the
numbers show what the *other* defenses do on their own.

Results are saved to SQLite (`backend/app/store.py`, one file
`backend/attackreplay.db`), so you can look back at past experiments.

Interview line: *"A single run proves nothing because the model is stochastic, so
I run each defense configuration N times and report success rates. That turns
'spotlighting feels safer' into 'spotlighting cut this attack from 90% to 10%
over 10 trials.'"*

## Phase 7: deployment (safely)

Two parts go to two free hosts:

- **Frontend → Vercel.** It's a standard Next.js app. Set the env var
  `NEXT_PUBLIC_API_URL` to your backend's public URL.
- **Backend → Render** (or any host that runs a Python web service). Start
  command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`. Set `GROQ_API_KEY`,
  and set `FRONTEND_ORIGINS` to your Vercel URL so only your site can call it.

### The safety switch: `REPLAY_ONLY`

If you put the live app online with your key, **anyone** could burn your Groq
quota or drive your key. So set `REPLAY_ONLY=true` on the public backend. Then:

- live runs and experiments are turned **off** (the API returns 403),
- visitors instead watch **replays**: real runs you recorded beforehand.

You record replays once, locally, with your key:

```bash
cd backend
python -m scripts.record_replays   # writes backend/replays/*.json
```

Each replay is the exact event list a live run streams, so the Replays page
plays them through the **same** timeline component — no special viewer, no model
calls, no quota. On your own machine you keep `REPLAY_ONLY=false` and run live.

Interview line: *"For the public demo I don't expose my key to live traffic. I
flip the backend to replay-only, which disables live runs and serves pre-recorded
event logs through the same UI, so visitors see the real behaviour without
spending quota or touching my key."*

## Where everything lives (final map)

```
backend/app/
  config.py      settings from .env
  llm.py         the only file that calls Groq (retries, rate limits)
  scenarios.py   the incidents + Lab, as data + canaries
  tools.py       simulated tools (nothing real happens)
  defenses.py    the six real defenses
  agent.py       the tool-calling loop with defenses wired in
  judge.py       objective canary-leak check
  store.py       SQLite: saved runs + experiments
  experiment.py  run N trials, measure success rates
  replays.py     load recorded runs for public mode
  main.py        FastAPI endpoints (+ SSE streaming)
frontend/app/
  lib/           api client, the useRun hook, types, theme
  components/    workbench, composer, defenses, timeline, header
  page.tsx       incidents
  lab/           free sandbox
  experiments/   success-rate bars
  replays/       recorded runs
  setup/         Phase 0 connection check
```
