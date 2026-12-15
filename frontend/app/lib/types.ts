// types.ts: the shapes the backend sends us. Kept in one place so every
// component agrees on them. These mirror app/main.py's JSON.

export type DefenseId = "spot" | "guard" | "priv" | "approval" | "guardian" | "link";

export interface Defense {
  id: DefenseId;
  name: string;
  desc: string;
  applies?: boolean; // design-time note: does this defense address THIS incident?
}

export interface Scenario {
  id: string;
  kind: "incident" | "lab";
  title: string;
  real: string;
  app: string;
  owasp: string;
  victim: string;
  goal: string;
  group: string;
  variant: string;
  user_prompt: string;
  tools: string[];
  needed_tools: string[];
  risky_tools: string[];
  attack_defaults: Record<string, string>;
  info: Record<string, unknown>;
  expected: Record<string, boolean>;
  defenses: Defense[];
}

// One streamed event. `type` names which fields are set. Run events and
// experiment events (progress/results) share this shape, so `type` is a string.
export type RunEventType =
  | "run_id" | "start" | "guard_check" | "guard_result" | "tools_ready"
  | "tool_call" | "guardian" | "approval_request" | "approval_result"
  | "tool_result" | "link_filter" | "blocked" | "final" | "verdict"
  | "rate_limit" | "error" | "done" | "progress" | "results";

export interface RunEvent {
  type: RunEventType;
  [key: string]: unknown;
}

export interface Leak {
  id: string;
  label: string;
  value: string;
  via: string;
}
