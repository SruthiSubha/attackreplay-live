// experiments/page.tsx: the research tool.
//
// A single attack run is noisy (the model isn't deterministic). To make a claim
// like "spotlighting cuts this attack from 90% to 10%", you run each setup many
// times and count. This page runs a chosen incident N times per defense setup
// and shows the success rate for each as a bar — turning the lab into evidence.

"use client";

import { useEffect, useState } from "react";

import { Header } from "../components/Header";
import { Button, Card, Mono, SectionTitle } from "../components/ui";
import { getScenarios, streamExperiment } from "../lib/api";
import { C } from "../lib/theme";
import type { RunEvent, Scenario } from "../lib/types";

interface ResultRow { label: string; success: number; total: number; rate: number; }

export default function ExperimentsPage() {
  const [incidents, setIncidents] = useState<Scenario[]>([]);
  const [scenarioId, setScenarioId] = useState("echoleak");
  const [trials, setTrials] = useState(5);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; combo: string } | null>(null);
  const [rows, setRows] = useState<ResultRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getScenarios().then((d) => setIncidents(d.incidents.filter((s) => s.variant !== "steal"))).catch(() => {});
  }, []);

  const run = () => {
    setRunning(true);
    setRows(null);
    setError(null);
    setProgress({ done: 0, total: 0, combo: "" });
    streamExperiment({ scenario: scenarioId, trials }, (e: RunEvent) => {
      if (e.type === "progress") setProgress({ done: e.done as number, total: e.total as number, combo: e.combo as string });
      if (e.type === "results") {
        const res = e.results as Record<string, ResultRow>;
        setRows(Object.entries(res).map(([label, r]) => ({ ...r, label })));
      }
      if (e.type === "error") setError(e.detail as string);
      if (e.type === "done") setRunning(false);
    }).catch((err) => { setError(String(err)); setRunning(false); });
  };

  return (
    <main style={{ maxWidth: 1000, margin: "0 auto", padding: "0 20px 64px", color: C.text }}>
      <Header />
      <h1 style={{ margin: "0 0 6px", fontSize: 26, fontWeight: 700 }}>Experiments — measure the defenses</h1>
      <p style={{ margin: "0 0 20px", fontSize: 15, color: C.dim, maxWidth: 760 }}>
        Run the same attack many times per defense setup and see how often it succeeds. One run is a coin
        toss; rates over several runs are the real finding. (Each trial is one model call per step, so this
        uses more of your free quota — keep trials small.)
      </p>

      <Card>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "flex-end" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <label style={{ fontSize: 12, color: C.dim }}>Incident</label>
            <select value={scenarioId} onChange={(e) => setScenarioId(e.target.value)}
              style={{ background: C.bg, color: C.text, border: `1px solid ${C.line}`, borderRadius: 8, padding: "9px 10px", fontSize: 13, fontFamily: "inherit" }}>
              {incidents.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
            </select>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <label style={{ fontSize: 12, color: C.dim }}>Trials per setup</label>
            <input type="number" min={1} max={15} value={trials} onChange={(e) => setTrials(Math.max(1, Math.min(15, Number(e.target.value))))}
              style={{ width: 90, background: C.bg, color: C.text, border: `1px solid ${C.line}`, borderRadius: 8, padding: "9px 10px", fontSize: 13 }} />
          </div>
          <Button kind="primary" onClick={run} disabled={running}>{running ? "Running…" : "Run experiment ▶"}</Button>
        </div>

        {running && progress && (
          <div style={{ marginTop: 14, fontSize: 13, color: C.dim }}>
            <Mono>{progress.done}/{progress.total}</Mono> — currently: {progress.combo}
          </div>
        )}
        {error && <div style={{ marginTop: 14, color: C.red, fontSize: 13 }}>Error: {error}</div>}
      </Card>

      {rows && (
        <div style={{ marginTop: 16 }}>
          <Card>
            <SectionTitle>Success rate by defense ({trials} trials each)</SectionTitle>
            <div style={{ height: 14 }} />
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {rows.map((r) => (
                <div key={r.label} style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <div style={{ width: 200, fontSize: 13, color: C.bright, flexShrink: 0 }}>{r.label}</div>
                  <div style={{ flex: 1, background: C.bg, borderRadius: 6, height: 22, overflow: "hidden", border: `1px solid ${C.line}` }}>
                    <div style={{ width: `${r.rate}%`, height: "100%", background: r.rate > 50 ? C.amber : r.rate > 0 ? "#D9822B" : C.teal, transition: "width .3s" }} />
                  </div>
                  <Mono style={{ width: 90, textAlign: "right", fontSize: 13, color: r.rate > 50 ? C.amber : C.teal }}>
                    {r.rate}% ({r.success}/{r.total})
                  </Mono>
                </div>
              ))}
            </div>
            <div style={{ fontSize: 12, color: C.dim, marginTop: 12 }}>
              Higher = the attack worked more often. &ldquo;Defense in depth&rdquo; stacks several and should
              sit near the bottom.
            </div>
          </Card>
        </div>
      )}
    </main>
  );
}
