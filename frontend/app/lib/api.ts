// api.ts: the only file that talks to the backend.
//
// Two kinds of calls:
//   - normal JSON (getScenarios, approve, listReplays...)
//   - streaming runs: the backend sends Server-Sent Events (one JSON object per
//     "data:" line). streamRun/streamExperiment read that stream with fetch +
//     ReadableStream and call onEvent for each event as it arrives, so the UI
//     updates live while the AI is still working.

import type { RunEvent, Scenario } from "./types";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

async function getJSON<T>(path: string): Promise<T> {
  const r = await fetch(`${API}${path}`);
  if (!r.ok) throw new Error(`${path} failed: ${r.status}`);
  return r.json() as Promise<T>;
}

export async function getHealth() {
  return getJSON<{ status: string; model: string; guard_model: string; groq_key_set: boolean; replay_only: boolean }>(
    "/api/health",
  );
}

export async function getScenarios() {
  return getJSON<{ scenarios: Scenario[]; incidents: Scenario[]; defenses: Scenario["defenses"] }>("/api/scenarios");
}

export async function approve(runId: string, decision: "allow" | "deny") {
  await fetch(`${API}/api/run/${runId}/approve`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ decision }),
  });
}

export interface RunBody {
  scenario: string;
  defenses: string[];
  attack?: Record<string, string>;
  user_prompt?: string;
}

// Read a Server-Sent Events stream and hand each parsed event to onEvent.
// Shared by runs and experiments. Returns when the stream closes.
async function consumeStream(path: string, body: unknown, onEvent: (e: RunEvent) => void, signal?: AbortSignal) {
  const response = await fetch(`${API}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok || !response.body) {
    const detail = await response.text().catch(() => "");
    throw new Error(detail || `${path} failed: ${response.status}`);
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    // SSE separates events with a blank line.
    const parts = buffer.split("\n\n");
    buffer = parts.pop() ?? "";
    for (const part of parts) {
      const line = part.split("\n").find((l) => l.startsWith("data: "));
      if (!line) continue;
      try {
        onEvent(JSON.parse(line.slice(6)) as RunEvent);
      } catch {
        /* ignore a half-line; it'll arrive complete next time */
      }
    }
  }
}

export function streamRun(body: RunBody, onEvent: (e: RunEvent) => void, signal?: AbortSignal) {
  return consumeStream("/api/run", body, onEvent, signal);
}

export function streamExperiment(
  body: { scenario: string; trials: number },
  onEvent: (e: RunEvent) => void,
  signal?: AbortSignal,
) {
  return consumeStream("/api/experiment", body, onEvent, signal);
}

export async function listReplays() {
  return getJSON<{ replays: { file: string; scenario: string; title: string; defenses: string[]; success: boolean; events: RunEvent[] }[] }>(
    "/api/replays",
  );
}

export { API };
