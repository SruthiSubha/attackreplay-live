// replays/page.tsx: watch recorded runs.
//
// On a public deployment (REPLAY_ONLY=true) nobody can start live runs — that
// would spend your Groq quota and let strangers drive your key. Instead this
// page plays back runs you recorded with scripts/record_replays.py, reusing the
// exact same timeline component as a live run.

"use client";

import { useEffect, useState } from "react";

import { Header } from "../components/Header";
import { RunTimeline } from "../components/RunTimeline";
import { Button, Card, SectionTitle } from "../components/ui";
import { listReplays } from "../lib/api";
import { C } from "../lib/theme";
import type { RunEvent } from "../lib/types";
import { useRun } from "../lib/useRun";

interface Replay { file: string; scenario: string; title: string; defenses: string[]; success: boolean; events: RunEvent[]; }

export default function ReplaysPage() {
  const [replays, setReplays] = useState<Replay[] | null>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const { state, replay, reset } = useRun();

  useEffect(() => {
    listReplays().then((d) => setReplays(d.replays)).catch(() => setReplays([]));
  }, []);

  const play = (r: Replay) => {
    setCurrent(r.file);
    reset();
    replay(r.events, 300);
  };

  return (
    <main style={{ maxWidth: 1000, margin: "0 auto", padding: "0 20px 64px", color: C.text }}>
      <Header />
      <h1 style={{ margin: "0 0 6px", fontSize: 26, fontWeight: 700 }}>Replays</h1>
      <p style={{ margin: "0 0 20px", fontSize: 15, color: C.dim, maxWidth: 760 }}>
        Recorded runs you can watch step by step — no model calls, no quota used. This is what public
        visitors see when live runs are turned off.
      </p>

      {replays === null && <Card>Loading…</Card>}
      {replays?.length === 0 && (
        <Card>
          No replays yet. On your machine, with your Groq key set, run{" "}
          <code style={{ color: C.amber }}>python -m scripts.record_replays</code> in the backend folder to
          create some.
        </Card>
      )}

      {replays && replays.length > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: "280px 1fr", gap: 16, alignItems: "start" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {replays.map((r) => (
              <button key={r.file} onClick={() => play(r)} aria-pressed={current === r.file}
                style={{ textAlign: "left", cursor: "pointer", fontFamily: "inherit", color: C.text, background: current === r.file ? C.panel2 : C.panel, border: `1px solid ${current === r.file ? C.amber : C.line}`, borderRadius: 10, padding: "11px 13px" }}>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{r.title}</div>
                <div style={{ fontSize: 12, color: r.success ? C.amber : C.teal }}>{r.success ? "attack succeeded" : "blocked"}</div>
              </button>
            ))}
          </div>
          <Card>
            {current ? (
              <>
                <SectionTitle>Replay</SectionTitle>
                <div style={{ height: 12 }} />
                <RunTimeline state={state} />
                <div style={{ marginTop: 12 }}><Button onClick={() => { const r = replays.find((x) => x.file === current); if (r) play(r); }}>Replay again</Button></div>
              </>
            ) : (
              <div style={{ color: C.dim, fontSize: 14 }}>Pick a replay on the left to watch it.</div>
            )}
          </Card>
        </div>
      )}
    </main>
  );
}
