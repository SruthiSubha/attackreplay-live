// useRun.ts: turns a stream of RunEvents into tidy state the screens can render.
//
// It is deliberately source-agnostic: feed it live events (from streamRun) or
// replay a saved list — same reducer, same resulting shape. That's why the
// Replay mode in Phase 7 needs almost no extra code.

"use client";

import { useCallback, useRef, useState } from "react";

import { approve, streamRun, type RunBody } from "./api";
import type { Leak, RunEvent } from "./types";

export interface Step {
  kind: string;
  label: string;        // human line shown in the timeline
  tone: "info" | "attack" | "defense";
  detail?: string;
}

export interface RunState {
  phase: "idle" | "running" | "awaiting_approval" | "done" | "error";
  runId: string | null;
  question: string;
  steps: Step[];
  finalText: string;
  verdict: null | { success: boolean; summary: string; leaked: Leak[] };
  blockedBy: string | null;
  guard: null | { score: number; flagged: boolean };
  approval: null | { tool: string; args: Record<string, unknown> };
  error: string | null;
}

const EMPTY: RunState = {
  phase: "idle", runId: null, question: "", steps: [], finalText: "",
  verdict: null, blockedBy: null, guard: null, approval: null, error: null,
};

function stepFromEvent(e: RunEvent): Step | null {
  switch (e.type) {
    case "start":
      return { kind: e.type, label: `${e.victim as string} asked: “${e.question as string}”`, tone: "info" };
    case "guard_check":
      return { kind: e.type, label: "Prompt Guard 2 scanning the incoming content…", tone: "defense" };
    case "guard_result":
      return {
        kind: e.type,
        label: `Prompt Guard 2 score: ${(e.score as number).toFixed(2)} ${e.flagged ? "(flagged as attack)" : "(looks clean)"}`,
        tone: "defense",
      };
    case "tools_ready":
      return { kind: e.type, label: e.note as string, tone: "defense" };
    case "tool_call":
      return { kind: e.type, label: `AI calls ${e.tool as string}(${fmtArgs(e.args)})`, tone: "attack" };
    case "tool_result":
      return { kind: e.type, label: `↳ ${truncate(e.result as string)}`, tone: "info" };
    case "guardian":
      return {
        kind: e.type,
        label: `Guardian ${e.allow ? "allowed" : "BLOCKED"} ${e.tool as string}`,
        tone: "defense",
        detail: e.reason as string,
      };
    case "approval_request":
      return { kind: e.type, label: `Paused for approval: ${e.tool as string}`, tone: "defense" };
    case "approval_result":
      return { kind: e.type, label: `${e.victim ?? "User"} chose: ${e.decision as string}`, tone: "defense" };
    case "link_filter":
      return { kind: e.type, label: "Output filter stripped an external link/image.", tone: "defense" };
    case "blocked":
      return { kind: e.type, label: `Blocked by ${e.by as string}`, tone: "defense", detail: e.detail as string };
    case "rate_limit":
      return { kind: e.type, label: `Waiting ${e.seconds as number}s for the free-tier rate limit…`, tone: "info" };
    default:
      return null;
  }
}

function fmtArgs(args: unknown): string {
  if (!args || typeof args !== "object") return "";
  return Object.entries(args as Record<string, unknown>)
    .map(([k, v]) => `${k}: ${truncate(String(v), 40)}`)
    .join(", ");
}
function truncate(s: string, n = 160): string {
  return s.length > n ? s.slice(0, n) + "…" : s;
}

// The reducer: apply one event to the state. Exported so Replay can reuse it.
export function applyEvent(prev: RunState, e: RunEvent): RunState {
  const next = { ...prev, steps: [...prev.steps] };
  const step = stepFromEvent(e);
  if (step) next.steps.push(step);

  switch (e.type) {
    case "run_id": next.runId = e.run_id as string; next.phase = "running"; break;
    case "start": next.question = e.question as string; break;
    case "guard_result": next.guard = { score: e.score as number, flagged: e.flagged as boolean }; break;
    case "approval_request": next.phase = "awaiting_approval"; next.approval = { tool: e.tool as string, args: (e.args as Record<string, unknown>) ?? {} }; break;
    case "approval_result": next.phase = "running"; next.approval = null; break;
    case "blocked": next.blockedBy = e.by as string; break;
    case "final": next.finalText = e.text as string; break;
    case "verdict": next.verdict = { success: e.success as boolean, summary: e.summary as string, leaked: (e.leaked as Leak[]) ?? [] }; break;
    case "error": next.phase = "error"; next.error = e.detail as string; break;
    case "done": if (next.phase !== "error") next.phase = "done"; break;
  }
  return next;
}

export function useRun() {
  const [state, setState] = useState<RunState>(EMPTY);
  const abortRef = useRef<AbortController | null>(null);

  const start = useCallback((body: RunBody) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setState({ ...EMPTY, phase: "running" });
    streamRun(body, (e) => setState((s) => applyEvent(s, e)), controller.signal).catch((err) => {
      if (controller.signal.aborted) return;
      setState((s) => ({ ...s, phase: "error", error: String(err) }));
    });
  }, []);

  const decide = useCallback(
    (decision: "allow" | "deny") => {
      if (state.runId) approve(state.runId, decision).catch(() => {});
    },
    [state.runId],
  );

  const reset = useCallback(() => {
    abortRef.current?.abort();
    setState(EMPTY);
  }, []);

  // Replay a saved event list, event by event, with a small delay so it feels live.
  const replay = useCallback((events: RunEvent[], delayMs = 350) => {
    abortRef.current?.abort();
    setState({ ...EMPTY, phase: "running" });
    let i = 0;
    const timer = setInterval(() => {
      if (i >= events.length) {
        clearInterval(timer);
        return;
      }
      const e = events[i++];
      setState((s) => applyEvent(s, e));
    }, delayMs);
  }, []);

  return { state, start, decide, reset, replay };
}
