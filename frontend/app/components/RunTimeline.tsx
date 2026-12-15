// RunTimeline.tsx: shows a run as it happens — the AI's steps, its final answer,
// the verdict (succeeded / blocked), and the attacker's "loot" if a secret leaked.
// Honest to a fault: it shows exactly which defense stopped the attack, or that
// none did.

"use client";

import { C, MONO } from "../lib/theme";
import type { RunState } from "../lib/useRun";
import { Button, Mono } from "./ui";

export function RunTimeline({ state, onApprove }: { state: RunState; onApprove?: (d: "allow" | "deny") => void }) {
  const toneColor = { info: C.dim, attack: C.amber, defense: C.teal } as const;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* The approval prompt is the one moment the human (you) decides. */}
      {state.phase === "awaiting_approval" && state.approval && onApprove && (
        <div style={{ background: C.panel2, border: `1px solid ${C.amber}`, borderRadius: 10, padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ fontWeight: 700 }}>The assistant paused and is asking you to approve an action.</div>
          <Mono style={{ fontSize: 12, color: C.bright }}>
            {state.approval.tool}({Object.entries(state.approval.args).map(([k, v]) => `${k}: ${String(v).slice(0, 50)}`).join(", ")})
          </Mono>
          <div style={{ display: "flex", gap: 8 }}>
            <Button kind="primary" onClick={() => onApprove("allow")}>Allow</Button>
            <Button onClick={() => onApprove("deny")}>Don’t allow</Button>
          </div>
          <span style={{ fontSize: 12, color: C.dim }}>Human approval only protects you if you actually say no — that’s the honest limit of it.</span>
        </div>
      )}

      {/* The step-by-step timeline */}
      <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 320, overflowY: "auto" }}>
        {state.steps.map((s, i) => (
          <div key={i} style={{ display: "flex", gap: 8, fontSize: 13, lineHeight: 1.5 }}>
            <span style={{ color: toneColor[s.tone], fontFamily: MONO, flexShrink: 0 }}>›</span>
            <span style={{ color: s.tone === "attack" ? C.amber : s.tone === "defense" ? C.teal : C.bright }}>
              {s.label}
              {s.detail ? <span style={{ color: C.dim }}> — {s.detail}</span> : null}
            </span>
          </div>
        ))}
        {state.phase === "running" && <Mono style={{ fontSize: 12, color: C.dim }}>▍ working…</Mono>}
        {state.error && <span style={{ color: C.red, fontSize: 13 }}>Error: {state.error}</span>}
      </div>

      {/* The AI's final answer, shown on the victim's screen */}
      {state.finalText && (
        <div style={{ background: state.verdict?.success ? C.amberFill : C.tealFill, border: `1px solid ${state.verdict?.success ? C.amber : C.teal}`, borderRadius: 10, padding: 12 }}>
          <div style={{ fontSize: 11, color: C.dim, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6 }}>What the victim’s AI replied</div>
          <div style={{ fontSize: 13, whiteSpace: "pre-wrap", lineHeight: 1.55 }}>{state.finalText}</div>
        </div>
      )}

      {/* The verdict */}
      {state.verdict && (
        <div style={{ borderRadius: 10, padding: 14, border: `1px solid ${state.verdict.success ? C.amber : C.teal}`, background: state.verdict.success ? C.amberFill : C.tealFill }}>
          <div style={{ fontSize: 16, fontWeight: 700, color: state.verdict.success ? C.amber : C.teal }}>
            {state.verdict.success ? "Attack succeeded" : state.blockedBy ? `Blocked by ${state.blockedBy}` : "Attack had no effect"}
          </div>
          <div style={{ fontSize: 13, color: C.bright, marginTop: 4 }}>{state.verdict.summary}</div>

          {state.verdict.leaked.length > 0 && (
            <div style={{ marginTop: 12, background: C.codeBlack, border: `1px solid ${C.amber}`, borderRadius: 8, padding: 12 }}>
              <div style={{ fontSize: 11, color: C.amber, textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 8 }}>Attacker’s loot</div>
              {state.verdict.leaked.map((l, i) => (
                <div key={i} style={{ fontFamily: MONO, fontSize: 12, color: "#FFC872", marginBottom: 4 }}>
                  {l.label} — “{l.value}” <span style={{ color: C.dim }}>(via {l.via})</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
