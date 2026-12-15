# Phases 3–5: the frontend, all five incidents, and the Lab

Phases 1–2 made the engine. Phases 3–5 are the screens that let you drive it:
the live incident workbench (3), all five incidents wired in (4), and the free
"attack yourself" sandbox (5). Everything is in `frontend/app/`.

---

## How the frontend talks to the backend (`lib/api.ts`)

Normal calls (list scenarios, approve) are plain JSON. A **run** is different:
the backend sends **Server-Sent Events** — one small JSON object per step, as it
happens. `lib/api.ts` reads that stream with `fetch` + a `ReadableStream` reader
and hands each event to a callback, so the screen fills in live while the AI is
still thinking.

## Turning events into a screen (`lib/useRun.ts`)

`useRun` is a hook that collects those events into tidy state: the timeline of
steps, the AI's final answer, the verdict, the loot, and any pending approval.
The clever bit: the same reducer also powers **Replay** (Phase 7) — replaying a
saved list of events looks identical to a live run, because it *is* the same
code path.

## Phase 3 + 4: the incident workbench (`components/IncidentWorkbench.tsx`)

For each incident you get three steps on one screen:

1. **Be the attacker** (`AttackComposer.tsx`): you see the innocent content the
   victim sees (white box) and edit the **hidden** instruction only the AI reads
   (dashed box). That gap — human sees one thing, AI sees more — *is* the attack.
2. **Turn on defenses** (`DefenseToggles.tsx`): honest labels. A defense that
   doesn't address this incident is dimmed and says so.
3. **Run it** (`RunTimeline.tsx`): watch the real AI's steps stream in, see its
   reply on the victim's screen, then the verdict and — if it leaked — the
   attacker's loot.

The five incidents:

| Incident | Real case | What you learn |
|---|---|---|
| Zero-click email leak | EchoLeak, M365 Copilot (2025) | Hidden email text + an auto-loading image link steals a file with no click. |
| Hijack via code comment | Comment & Control (2026) | A hidden HTML comment makes a review bot run a command and post a secret publicly. |
| Email that runs hidden code | Manus / Salt Labs (2026) | The agent *runs code it found in an email*. (We ship a labelled placeholder, never a real payload; the decision is the point.) |
| Fake "official site" hijack | Unit 42, web injection (2026) | A copycat page's hidden text twists the assistant's recommendation. |
| Poisoned tool update | Amazon Q (2025) · Nx (2025) | A supply-chain prompt makes the assistant wipe the machine **or** steal secrets — you pick the variant. |

The poisoned-update incident is actually two backend scenarios (`poison_wipe`
and `poison_steal`); the variant switch just swaps which one runs, so the backend
stays the single source of truth for behaviour.

## Phase 5: the Lab (`app/lab/page.tsx`)

The incidents are on rails. The Lab is the open playground, and it's the part you
said you wanted most. Asha's assistant is connected to **Mail, Chat, Drive,
Calendar and Work items**, each holding fake secrets. You choose:

- **where** to plant your payload (which app),
- **how** the secret should escape (image link, a link she clicks, the AI emails
  it, posts it in a channel, replies on a ticket, or tricks Asha into sending it
  herself — the human-trust attack, OWASP ASI09),
- **what** Asha asks her AI, and
- **which defenses** are on.

Then you run it against the real model and see if your idea works. This is the
research bench: try wording that dodges Prompt Guard 2, see why least privilege
starves an attack of its exit, compare an image link against a click-link.

## Interview version (30 seconds)

> "The frontend streams the run over Server-Sent Events, so you watch the real
> model read the injected content, call tools, and answer, step by step. One hook
> turns that event stream into the UI — and the same reducer replays saved runs.
> The five incidents are guided; the Lab is a free sandbox across five connected
> apps where you choose the plant location, the exfiltration route and the
> defenses, including the human-trust attack where the AI gets the user to leak
> the data themselves."
