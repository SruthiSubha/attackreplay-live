# AttackReplay

An AI red-team lab. Replay real AI-agent attacks (prompt injection, data theft,
code-from-email, poisoned tool updates), watch a **live** AI assistant fall for
them, then switch on real defenses and try to beat it. Then open the **Lab** and
attack freely with all your own ideas.

Everything is a sandbox: all data is fake, and every dangerous action (delete,
send, publish, run code) is simulated — nothing real is touched.

- **frontend/** — Next.js 16 + React 19 + TypeScript + Tailwind 4
- **backend/** — FastAPI + Groq (the AI, the defenses, the judge)
- **docs/** — a simple-words note for each build phase (start with `PHASE-0.md`)

## What's inside

- **5 incidents**, each a real 2025–26 case: EchoLeak, Comment & Control, the
  Manus code-from-email hijack, the Unit 42 fake-official-site injection, and the
  Amazon Q / Nx poisoned-update attacks (wipe or steal).
- **6 real defenses**: spotlighting, Meta Prompt Guard 2, least privilege, human
  approval, a guardian agent, and an output link filter. Honest labels — the app
  shows which defenses actually apply to each attack.
- **The Lab**: a free sandbox across Mail, Chat, Drive, Calendar and Work items —
  pick where to plant, how data escapes, what the victim asks, and which defenses
  are on.
- **Experiments**: run an attack N times per defense and see success-rate bars.
- **Replays**: recorded runs for a safe public demo.

## What you need

| Tool | Version | Check |
|---|---|---|
| Node.js | 20+ (22 recommended) | `node -v` |
| Python | 3.10+ | `python --version` |
| Groq API key (free, no card) | — | https://console.groq.com/keys |

## Run it locally (two terminals in VS Code)

### Terminal 1 — backend
```bash
cd backend
python -m venv .venv
# Windows:  .venv\Scripts\Activate.ps1      Mac/Linux:  source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env            # Windows: copy .env.example .env
#  -> open backend/.env and paste your Groq key
uvicorn app.main:app --reload --port 8000
```
Check http://localhost:8000/api/health — you want `"groq_key_set": true`.

### Terminal 2 — frontend
```bash
cd frontend
npm install
npm run dev
```
Open http://localhost:3000. The **Setup check** tab should go all green; then
play the incidents.

## Push to GitHub
```bash
git init
git add .
git status          # make sure .env is NOT listed
git commit -m "AttackReplay"
git branch -M main
git remote add origin https://github.com/<you>/attackreplay.git
git push -u origin main
```
`.env` and `attackreplay.db` are git-ignored, so your key stays local.

## Test the engine without a key

```bash
cd backend
python -m venv .venv && source .venv/bin/activate && pip install -r requirements.txt
python -m tests.test_engine
```
This drives every incident through the real engine with a scripted model and
checks each attack both succeeds (no defense) and is blocked (right defense).

## Deploy (optional)

Frontend → Vercel (set `NEXT_PUBLIC_API_URL` to your backend URL).
Backend → Render (`uvicorn app.main:app --host 0.0.0.0 --port $PORT`; set
`GROQ_API_KEY`, `FRONTEND_ORIGINS=https://your-site.vercel.app`, and
**`REPLAY_ONLY=true`** so the public can't spend your quota — they watch replays
you record with `python -m scripts.record_replays`). Details in
`docs/PHASE-6-and-7-experiments-and-deploy.md`.

## Learn it phase by phase

`docs/PHASE-0.md` → `PHASE-1-and-2…` → `PHASE-3-to-5…` → `PHASE-6-and-7…`.
Each ends with a short interview-ready explanation.
