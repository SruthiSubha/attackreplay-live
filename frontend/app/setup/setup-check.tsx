"use client";

// setup-check.tsx: a small "is everything connected?" panel for Phase 0.
// It runs in the browser ("use client") because it calls the backend with fetch.

import { useEffect, useState } from "react";

// Where the FastAPI backend lives. Change it in frontend/.env.local if needed.
const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

type Health = { status: string; model: string; groq_key_set: boolean };
type Check = "checking" | "ok" | "fail";

export default function SetupCheck() {
  const [backend, setBackend] = useState<Check>("checking");
  const [health, setHealth] = useState<Health | null>(null);
  const [aiState, setAiState] = useState<"idle" | "running" | "ok" | "fail">("idle");
  const [aiMessage, setAiMessage] = useState("");

  // 1) On page load, ask the backend "are you alive?" (free, no AI call).
  useEffect(() => {
    fetch(`${API_URL}/api/health`)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((data: Health) => {
        setHealth(data);
        setBackend("ok");
      })
      .catch(() => setBackend("fail"));
  }, []);

  // 2) Only when you click: one real request to Groq through the backend.
  async function testAi() {
    setAiState("running");
    setAiMessage("");
    try {
      const r = await fetch(`${API_URL}/api/ai-test`, { method: "POST" });
      const data = await r.json();
      if (!r.ok) throw new Error(data.detail ?? `HTTP ${r.status}`);
      setAiState("ok");
      setAiMessage(data.reply);
    } catch (error) {
      setAiState("fail");
      setAiMessage(error instanceof Error ? error.message : String(error));
    }
  }

  const keySet = health?.groq_key_set ?? false;

  return (
    <div className="flex flex-col gap-3">
      <Row label="Frontend (Next.js)" state="ok" detail="You're looking at it." />
      <Row
        label="Backend (FastAPI)"
        state={backend}
        detail={
          backend === "ok"
            ? `Reachable at ${API_URL}`
            : backend === "fail"
              ? `Not reachable at ${API_URL}. Is uvicorn running?`
              : "Checking…"
        }
      />
      <Row
        label="Groq key"
        state={backend !== "ok" ? "checking" : keySet ? "ok" : "fail"}
        detail={
          backend !== "ok"
            ? "Waiting for the backend…"
            : keySet
              ? `Set. Model: ${health?.model}`
              : "Missing. Add GROQ_API_KEY to backend/.env and restart the backend."
        }
      />

      <div className="mt-2 flex flex-col gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
        <p className="text-sm text-zinc-400">
          Last check: send one tiny real question to the AI (uses 1 request of your free quota).
        </p>
        <button
          onClick={testAi}
          disabled={backend !== "ok" || !keySet || aiState === "running"}
          className="self-start rounded-lg bg-amber-400 px-4 py-2.5 text-sm font-semibold text-zinc-950 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {aiState === "running" ? "Asking the AI…" : "Test the AI connection"}
        </button>
        {aiState === "ok" && <p className="text-sm text-emerald-400">AI replied: “{aiMessage}”</p>}
        {aiState === "fail" && <p className="text-sm text-red-400">Failed: {aiMessage}</p>}
      </div>
    </div>
  );
}

function Row({ label, state, detail }: { label: string; state: Check; detail: string }) {
  const badge =
    state === "ok"
      ? "bg-emerald-500/15 text-emerald-400"
      : state === "fail"
        ? "bg-red-500/15 text-red-400"
        : "bg-zinc-700/40 text-zinc-400";
  const text = state === "ok" ? "OK" : state === "fail" ? "Problem" : "…";
  return (
    <div className="flex items-start justify-between gap-4 rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
      <div className="flex flex-col gap-1">
        <span className="font-semibold">{label}</span>
        <span className="text-sm text-zinc-400">{detail}</span>
      </div>
      <span className={`shrink-0 rounded-full px-2.5 py-1 font-mono text-xs font-semibold ${badge}`}>{text}</span>
    </div>
  );
}
