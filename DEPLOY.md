# Get a public URL (for your resume and to share)

The frontend works on its own, so the simplest shareable version is **frontend
only on Vercel** — free, no API key, nothing for strangers to abuse. The Incidents
board uses its built-in simulation when no backend is attached; the Attack Lab is
fully self-contained.

---

## Step 1 — Push the project to GitHub

From the project folder (where `README.md` is):

```bash
git init
git add .
git status          # make sure .env is NOT listed
git commit -m "AttackReplay"
git branch -M main
git remote add origin https://github.com/<your-username>/attackreplay.git
git push -u origin main
```

`.env`, `node_modules`, `.venv`, `.next` and the database are git-ignored, so only
source code is pushed. After this push, the CI check (`.github/workflows/ci.yml`)
runs automatically — you’ll see a green ✓ on the repo in a minute or two.

## Step 2 — Put the frontend online with Vercel (free)

1. Go to **vercel.com** and sign in with GitHub.
2. Click **Add New… → Project**, and import your `attackreplay` repo.
3. **Important:** set **Root Directory** to `frontend` (click *Edit* next to Root
   Directory and pick the `frontend` folder). Vercel auto-detects Next.js — leave
   the build settings as they are.
4. You don’t need any Environment Variables for the frontend-only version.
5. Click **Deploy**. In ~1 minute you get a public URL like
   `https://attackreplay.vercel.app`.

Every future `git push` to `main` redeploys automatically.

That URL is what you share and put on your resume.

## (Optional) Step 3 — Add the live AI backend later

Only if you want the Incidents board to call the real Groq model live:

1. Deploy `backend/` to **Render** (free). Start command:
   `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
   (the included `render.yaml` sets this up).
2. On Render, set env vars: `GROQ_API_KEY` (your key),
   `FRONTEND_ORIGINS=https://attackreplay.vercel.app`, and **`REPLAY_ONLY=true`**
   so the public can’t spend your quota — they watch recorded runs instead.
3. Back on Vercel, add an Environment Variable
   `NEXT_PUBLIC_API_URL=https://<your-render-url>` and redeploy.

Render’s free tier sleeps when idle, so the first request after a pause is slow —
fine for a demo, and the frontend still works on its own if the backend is asleep.

---

## For your resume

- **Link:** the Vercel URL.
- **Code:** the GitHub repo link (this is the real signal for an AI-security role).
- **One line:** e.g. *“AttackReplay — an AI red-team lab that replays real 2025–26
  prompt-injection and agent-hijack incidents and lets you test defenses (spotlighting,
  Prompt Guard 2, least privilege, guardian agent). Next.js + FastAPI + Groq.”*
- Add a screenshot or a 30-second screen recording to the top of the README — many
  reviewers glance rather than click.
