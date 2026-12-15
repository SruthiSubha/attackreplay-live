# Phase 0: Project skeleton (what was done and why)

**Goal:** before building any attack, prove the three pieces can talk to each other:

```
Browser (Next.js page)  →  FastAPI backend  →  Groq AI
     localhost:3000          localhost:8000      internet
```

If this chain works, every later phase is "add features", not "fight setup problems".

---

## 1. Why two separate apps (frontend + backend)?

- **The API key must never reach the browser.** Anything in frontend code can be seen by anyone with "Inspect". So the browser never talks to Groq directly. It asks *our* backend, and only the backend holds the key.
- **Security judging must be done where the attacker can't touch it.** Later, the backend decides "did the secret leak?" If that check ran in the browser, an attacker could just edit it. This is the same rule as real products: *never trust the client*.
- **Python is where the AI security tools live** (Prompt Guard, Groq SDK, etc.), and React is best for the realistic screens from the design.

## 2. Backend files (`backend/`)

| File | What it does, in simple words |
|---|---|
| `app/config.py` | Reads settings from `backend/.env` into one `Settings` object: your key, which model, which website may call us. All other code asks `settings`, never reads `.env` itself. |
| `app/main.py` | Creates the FastAPI app and two routes (see below). |
| `requirements.txt` | The Python packages to install. |
| `.env.example` | A template. You copy it to `.env` and paste your real key. |

**CORS (in `main.py`)**: browsers block a page on port 3000 from calling a server on port 8000 unless the server says "3000 is allowed". `CORSMiddleware` says exactly that, and only for the addresses in `FRONTEND_ORIGINS`. Not `*` (everyone), because that is a bad habit in a security project.

**`GET /api/health`**: returns `status`, `model`, and `groq_key_set` (true/false). It never returns the key itself, only *whether* it exists. It makes no AI call, so it's free to call on every page load.

**`POST /api/ai-test`**: sends one tiny question to Groq and returns the answer.
- No key → error `400` with a clear message (your mistake, fixable).
- Groq fails → error `502` ("the service behind me failed").
- `reasoning_effort="low"` and `max_completion_tokens=200` keep it fast and cheap on the free quota.

**Model: `openai/gpt-oss-20b`.** The Llama 3 models we used in Colab were retired by Groq. gpt-oss-20b is free on Groq, fast, supports tool calling (needed from Phase 1, when the AI gets an inbox, files and a browser), and is a "reasoning" model, so we can study how its thinking reacts to injections.

## 3. Frontend files (`frontend/`)

Generated with the official `create-next-app` (Next.js 16, React 19, TypeScript, Tailwind 4), then changed:

| File | What changed |
|---|---|
| `app/layout.tsx` | The wrapper around every page. Title is now "AttackReplay", dark background. Fonts now come from the `geist` npm package instead of downloading from Google at build time, so the build works offline and needs no extra request. |
| `app/globals.css` | Dark-only colors (the design is dark). |
| `app/page.tsx` | The home page. For now it only shows the setup check. |
| `app/setup-check.tsx` | The setup-check panel (explained below). |
| `.env.example` | `NEXT_PUBLIC_API_URL`: where the backend is. |

**Why `"use client"` at the top of `setup-check.tsx`?** In Next.js, components run on the server by default. This one needs browser things: `useState` (remember values), `useEffect` (do something when the page opens) and button clicks. `"use client"` marks it as browser code.

**Why `NEXT_PUBLIC_`?** Next.js only lets env variables into browser code if their name starts with `NEXT_PUBLIC_`. That's a safety feature. So the backend *address* is public (fine, it's just a URL), while the Groq *key* lives only in `backend/.env` and can never leak into the frontend bundle.

**How the panel works, step by step:**
1. The page opens → `useEffect` calls `GET /api/health`.
2. If it answers → "Backend: OK", and the reply tells us whether the key is set and which model.
3. If it fails → "Backend: Problem. Is uvicorn running?"
4. The "Test the AI connection" button is disabled until the backend is up *and* the key is set, so you can't waste a request.
5. Click → `POST /api/ai-test` → shows the AI's reply in green, or the error in red.

## 4. Tested before sending

- Backend: installed fresh, `/api/health` answers, `/api/ai-test` gives the clear "key not set" message without a key, CORS allows `localhost:3000`.
- Frontend: `eslint` clean, TypeScript clean, `npm run build` succeeds.

## 5. Interview version (30 seconds)

> "It's a split architecture: a Next.js frontend and a FastAPI backend. The LLM key and all the attack judging live server-side, because anything in the client can be tampered with. Phase 0 was just proving the chain (browser → API → Groq) with a health check and a one-call smoke test, with CORS locked to the frontend origin instead of a wildcard."

## Next: Phase 1

Incident 1 in the backend: the scenario as data, a canary secret planted in the victim's data, a real Groq agent loop with tools, and a judge that checks whether the canary leaked. That gives an objective "attack succeeded / failed", not the AI grading itself.
