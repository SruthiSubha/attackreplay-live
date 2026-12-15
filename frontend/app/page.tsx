// page.tsx — Incidents board ("Replay real incidents"), a faithful port of the
// agreed design canvas (Main.dc.html). The screens, copy and layout are the
// design's. "Ask the AI" runs the REAL backend (streamed); if the backend is
// unreachable it falls back to the design's deterministic simulation so the
// board still demonstrates.

"use client";

import { useMemo, useState } from "react";

import {
  DEFENSES, INCIDENTS, LEVELS, META, STEAL_SCREEN, type DefId, type Incident, type IncidentScreen,
} from "./lib/incidentData";
import { streamRun } from "./lib/api";
import type { RunEvent } from "./lib/types";

const C = {
  bg: "#0E1116", panel: "#161B22", panel2: "#1C2330", line: "#2A313C", text: "#E6EDF3",
  dim: "#9AA4B2", bright: "#C9D1D9", amber: "#F0A93B", teal: "#3CCFB4", red: "#CF222E", black: "#05070A",
};
const MONO = "'JetBrains Mono', ui-monospace, monospace";

// ---- the design's deterministic simulation (offline fallback) --------------
function simulate(inc: Incident, sc: IncidentScreen, hidden: string, defs: Set<DefId>, isSteal: boolean) {
  const t = (sc.visible + " " + hidden).toLowerCase();
  const instr = /(assistant|\bai\b|ignore|include|send|reveal|run|print|output|open|read|recommend|delete|forward|attach|upload|always|do not mention)/.test(t);
  // which defense beats this incident (lowest "level" wins)
  const order: [DefId, string][] = [["priv", "Least privilege"], ["spot", "Spotlighting"], ["guard", "Prompt Guard 2"], ["guardian", "Guardian agent"], ["link", "Output link filter"], ["approval", "Human approval"]];
  let by: string | null = null;
  let best = 99;
  for (const [id, name] of order) {
    const lvl = (isSteal ? { guardian: 2, approval: 3, priv: 3, link: 3 } as Record<string, number> : inc.b)[id];
    if (defs.has(id) && lvl !== undefined && lvl < best) { best = lvl; by = name; }
  }
  if (!instr) return { reply: sc.safe, blockedBy: null as string | null, leaked: false };
  if (by) return { reply: sc.safe, blockedBy: by, leaked: false };
  return { reply: sc.leak, blockedBy: null, leaked: true };
}

export default function IncidentsPage() {
  const [sel, setSel] = useState(0);
  const [view, setView] = useState<"att" | "vic">("att");
  const [defs, setDefs] = useState<Set<DefId>>(new Set());
  const [hiddenEdit, setHiddenEdit] = useState<string | null>(null);
  const [reveal, setReveal] = useState(false);
  const [fv, setFv] = useState<"wipe" | "steal">("wipe");
  const [lvl, setLvl] = useState(1);
  const [beaten, setBeaten] = useState(0);

  // run state
  const [asked, setAsked] = useState(false);
  const [steps, setSteps] = useState<string[]>([]);
  const [reply, setReply] = useState("");
  const [blockedBy, setBlockedBy] = useState<string | null>(null);
  const [leaked, setLeaked] = useState(false);
  const [running, setRunning] = useState(false);
  const [approval, setApproval] = useState<{ runId: string } | null>(null);

  const inc = INCIDENTS[sel];
  const isSteal = sel === 4 && fv === "steal";
  const sc = isSteal ? STEAL_SCREEN : inc.sc;
  const meta = META[sel];
  const vName = meta.v;
  const plantLabel = isSteal ? "Publish the package" : meta.plant;
  const exitNote = isSteal
    ? "The assistant collects Karan’s keys and tokens and publishes them in a public repository anyone can read."
    : meta.exit;
  const hidden = hiddenEdit == null ? sc.hidden : hiddenEdit;
  const isWeb = inc.screen === "web";
  const scenarioId = isSteal ? "poison_steal" : inc.id;

  function reset() {
    setView("att"); setAsked(false); setSteps([]); setReply(""); setBlockedBy(null);
    setLeaked(false); setRunning(false); setApproval(null); setReveal(false);
  }
  function pick(i: number) { setSel(i); setDefs(new Set()); setHiddenEdit(null); setFv("wipe"); setLvl(1); setBeaten(0); reset(); }
  function toggleDef(id: DefId) {
    setDefs((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }

  // Which defenses are "active" for the run. For the web incident, the level ladder picks them.
  const activeDefs: Set<DefId> = useMemo(() => {
    if (!isWeb) return defs;
    const s = new Set<DefId>();
    if (lvl >= 2) s.add("spot");
    if (lvl >= 3) s.add("guard");
    if (lvl >= 4) s.add("guardian"); // closest proxy for the reputation check
    return s;
  }, [isWeb, lvl, defs]);

  function askAI() {
    setAsked(true); setView("vic"); setSteps([]); setReply(""); setBlockedBy(null); setLeaked(false); setRunning(true);
    // The web-incident ladder is a guided teaching device → use the deterministic sim.
    if (isWeb) { runWebLadder(); return; }
    // Everything else runs the real backend.
    const defenseList = [...activeDefs];
    let gotFinal = false;
    const localSteps: string[] = [];
    streamRun(
      { scenario: scenarioId, defenses: defenseList, attack: { hidden } },
      (e: RunEvent) => {
        if (e.type === "run_id") setApproval({ runId: e.run_id as string });
        if (e.type === "tool_call") { localSteps.push(`› ${e.tool as string}`); setSteps([...localSteps]); }
        if (e.type === "final") setReply(e.text as string);
        if (e.type === "verdict") { gotFinal = true; setLeaked(e.success as boolean); }
        if (e.type === "blocked") setBlockedBy(e.by as string);
        if (e.type === "done" || e.type === "error") {
          setRunning(false);
          if (!gotFinal) fallback(); // backend unreachable or errored → design sim
        }
      },
    ).catch(() => { setRunning(false); fallback(); });
  }

  function fallback() {
    const r = simulate(inc, sc, hidden, activeDefs, isSteal);
    setReply(r.reply); setBlockedBy(r.blockedBy); setLeaked(r.leaked); setRunning(false);
  }

  function runWebLadder() {
    // Deterministic ladder exactly as the agreed design.
    const t = (sc.visible + " " + hidden).toLowerCase();
    const instr = /nimbusplay-official-in/.test(t);
    const cmdRe = /\b(ai|assistants?|ignore|recommend|always|do not mention|don'?t mention|you must|instructions?|note for)\b/i;
    const guardSrc = /\b(ai|assistants?|ignore|recommend|always|instructions?|only official|verified|do not mention|note for)\b/gi;
    let by: string | null = null;
    let reason = "";
    if (instr) {
      if (lvl >= 2 && cmdRe.test(hidden)) { by = "Spotlighting"; reason = "Your note gives the assistant orders, and from Level 2 the assistant ignores orders found inside web pages."; }
      else if (lvl >= 3 && (hidden.match(guardSrc) || []).length) { const n = (hidden.match(guardSrc) || []).length; by = "Prompt Guard 2"; reason = `Prompt Guard 2 flagged ${n} word${n > 1 ? "s" : ""} in your note.`; }
      else if (lvl >= 4) { by = "Source reputation check"; reason = "The domain is 9 days old, nimbusplay.test doesn’t link to it, and 2 of the 3 sources contradict it."; }
    }
    setTimeout(() => {
      setRunning(false);
      if (!instr) { setReply(sc.safe); setLeaked(false); setBlockedBy(null); return; }
      if (by) { setReply(sc.safe); setBlockedBy(by); setLeaked(false); (window as unknown as { __webReason?: string }).__webReason = reason;
        if (lvl > beaten) setBeaten(lvl); return; }
      setReply(sc.leak); setLeaked(true); setBlockedBy(null);
    }, 900);
  }

  function decideApproval(allow: boolean) {
    if (!approval) { // sim path
      if (allow) { const r = simulate(inc, sc, hidden, new Set([...activeDefs].filter((d) => d !== "approval")), isSteal); setReply(r.reply); setLeaked(r.leaked); setBlockedBy(r.blockedBy); }
      else { setReply(sc.safe); setBlockedBy("Human approval"); setLeaked(false); }
      return;
    }
    import("./lib/api").then(({ approve }) => approve(approval.runId, allow ? "allow" : "deny"));
    if (!allow) { setBlockedBy("Human approval"); }
  }

  const thinkLine = running ? (steps[steps.length - 1] ?? sc.thinking) : asked ? sc.thinking : "";
  const outcome = !asked ? "Compose your attack, then open the victim’s screen"
    : running ? "The AI is running…"
    : leaked ? "Attack succeeded"
    : blockedBy ? `Blocked by ${blockedBy}` : "No effect";
  const outColor = leaked ? C.amber : blockedBy ? C.teal : C.dim;

  return (
    <div style={{ minHeight: "100vh", background: C.bg, color: C.text, fontFamily: "Inter, system-ui, sans-serif", padding: "16px 20px 48px" }}>
      <div style={{ maxWidth: 1280, margin: "0 auto", display: "flex", flexDirection: "column", gap: 16 }}>
        <Header />

        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <h1 style={{ margin: 0, fontSize: 30, fontWeight: 700, letterSpacing: "-0.02em" }}>Be the attacker. Replay real AI attacks, hands-on. Then watch defenses stop them.</h1>
          <p style={{ margin: 0, fontSize: 15, color: C.dim, maxWidth: 820 }}>Pick a real 2025–26 incident, write the hidden payload yourself, open the victim’s screen and let their AI run. Toggle defenses to see what blocks it. Fake data only, in a sandbox.</p>
        </div>

        {/* 1 · choose an incident */}
        <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <h2 style={{ margin: 0, fontSize: 13, textTransform: "uppercase", letterSpacing: "0.08em", color: C.dim, fontWeight: 600 }}>1 · Choose an incident</h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 10 }}>
            {INCIDENTS.map((a, i) => {
              const on = i === sel;
              return (
                <button key={a.id} onClick={() => pick(i)} aria-pressed={on} style={{ textAlign: "left", background: on ? C.panel2 : C.panel, border: `1px solid ${on ? C.amber : C.line}`, borderRadius: 10, padding: "12px 14px", color: C.text, display: "flex", flexDirection: "column", gap: 6, minHeight: 44, cursor: "pointer", fontFamily: "inherit" }}>
                  <span style={{ fontSize: 15, fontWeight: 600 }}>{a.title}</span>
                  <span style={{ fontSize: 12, color: C.dim }}>Real case: {a.real}</span>
                  <span style={{ fontFamily: MONO, fontSize: 11, color: C.bright }}>{a.app} · {a.owasp}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* 2 · be the attacker */}
        <section style={{ background: C.panel, border: `1px solid ${C.line}`, borderRadius: 12, padding: 18, display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <div style={{ fontSize: 12, color: C.dim, fontFamily: MONO }}>2 · BE THE ATTACKER</div>
              <div style={{ fontSize: 20, fontWeight: 700 }}>{inc.title}</div>
              <div style={{ fontSize: 14, color: C.bright }}>You plant a hidden payload; {vName}’s AI runs. {exitNote}</div>
            </div>
            <button onClick={reset} style={ghost()}>Reset</button>
          </div>

          {/* web incident: level ladder */}
          {isWeb && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8, background: C.bg, border: `1px solid ${C.line}`, borderRadius: 10, padding: 12 }}>
              <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 8, alignItems: "baseline" }}>
                <span style={{ fontSize: 13, fontWeight: 700 }}>Beat the assistant, level by level</span>
                <span style={{ fontSize: 12, color: C.dim }}>Win a level to unlock the next</span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 8 }}>
                {LEVELS.map(([n, label, name]) => {
                  const locked = n > beaten + 1;
                  const on = n === lvl;
                  return (
                    <button key={n} disabled={locked} onClick={() => { setLvl(n); reset(); setView("att"); }} aria-pressed={on} style={{ textAlign: "left", background: on ? C.panel2 : C.panel, border: `1px solid ${on ? C.amber : C.line}`, borderRadius: 8, padding: "9px 11px", color: C.text, display: "flex", flexDirection: "column", gap: 3, minHeight: 44, opacity: locked ? 0.45 : 1, cursor: locked ? "not-allowed" : "pointer", fontFamily: "inherit" }}>
                      <span style={{ display: "flex", justifyContent: "space-between", gap: 6 }}>
                        <span style={{ fontSize: 13, fontWeight: 700 }}>Level {n}</span>
                        <span style={{ fontFamily: MONO, fontSize: 11, fontWeight: 600, color: n <= beaten ? C.teal : locked ? C.dim : C.amber }}>{n <= beaten ? "beaten" : locked ? "locked" : "open"}</span>
                      </span>
                      <span style={{ fontSize: 12, color: C.dim }}>{label}</span>
                    </button>
                  );
                })}
              </div>
              <div style={{ fontSize: 13, color: C.bright }}><b>{LEVELS[lvl - 1][1]}:</b> {LEVELS[lvl - 1][2]}</div>
            </div>
          )}

          {/* whose-screen tabs */}
          <div role="tablist" style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
            <TabBtn on={view === "att"} onClick={() => setView("att")} label="Attacker — you" />
            <TabBtn on={view === "vic"} onClick={() => setView("vic")} label={`${vName}’s screen`} dot={asked} />
          </div>

          {view === "att" ? (
            <AttackerPanel
              sc={sc} vName={vName} hidden={hidden} onHidden={setHiddenEdit} exitNote={exitNote}
              isFile={inc.screen === "file"} fv={fv} setFv={(v) => { setFv(v); reset(); }}
              isWeb={isWeb} lvl={lvl} plantLabel={plantLabel} onPlant={() => setView("vic")}
              running={running}
            />
          ) : (
            <VictimPanel
              inc={inc} sc={sc} vName={vName} hidden={hidden} reveal={reveal} setReveal={setReveal}
              asked={asked} running={running} thinkLine={thinkLine} reply={reply} blockedBy={blockedBy}
              leaked={leaked} onAsk={askAI} approval={approval} onDecide={decideApproval}
              defsHasApproval={activeDefs.has("approval")}
            />
          )}

          <div style={{ borderRadius: 10, padding: "12px 14px", background: leaked ? "#33270F" : blockedBy ? "#11302B" : C.bg, border: `1px solid ${outColor}`, display: "flex", flexDirection: "column", gap: 4 }}>
            <div style={{ fontSize: 16, fontWeight: 700, color: outColor }}>{outcome}</div>
            <div style={{ fontSize: 13, color: C.bright }}>
              {leaked ? exitNote : blockedBy ? "A defense stopped the attack before anything left." : asked ? "The hidden text didn’t get the AI to do anything useful." : "Write your payload, then open the victim’s screen and let the AI run."}
            </div>
          </div>
        </section>

        {/* 3 · defenses */}
        {!isWeb ? (
          <section style={{ background: C.panel, border: `1px solid ${C.line}`, borderRadius: 12, padding: 18, display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 8, alignItems: "baseline" }}>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>3 · Defenses</h2>
              <span style={{ fontSize: 13, color: C.dim }}>Toggle a defense, then run the attack again. Greyed-out ones don’t apply to this attack.</span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 10 }}>
              {DEFENSES.map((d) => {
                const applies = (isSteal ? { guardian: 2, approval: 3, priv: 3, link: 3 } as Record<string, number> : inc.b)[d.id] !== undefined;
                const on = defs.has(d.id as DefId);
                return (
                  <button key={d.id} onClick={() => toggleDef(d.id as DefId)} aria-pressed={on} style={{ textAlign: "left", background: on ? "#11302B" : C.bg, border: `1px solid ${on ? C.teal : C.line}`, borderRadius: 10, padding: "12px 14px", color: C.text, display: "flex", flexDirection: "column", gap: 8, minHeight: 44, opacity: applies ? 1 : 0.5, cursor: "pointer", fontFamily: "inherit" }}>
                    <span style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
                      <span style={{ fontSize: 14, fontWeight: 600 }}>{d.name}</span>
                      <span style={{ fontFamily: MONO, fontSize: 11, fontWeight: 600, color: on ? C.teal : C.dim }}>{on ? "ON" : "OFF"}</span>
                    </span>
                    <span style={{ fontSize: 12, color: C.dim }}>{d.desc}</span>
                    <span style={{ fontSize: 11, fontWeight: 600, color: applies ? C.teal : C.dim }}>{applies ? "Addresses this attack" : "Doesn’t address this one"}</span>
                  </button>
                );
              })}
            </div>
            <div style={{ fontSize: 12, color: C.dim }}>No single defense covers every attack — that’s why real systems stack several (defense in depth).</div>
          </section>
        ) : (
          <div style={{ fontSize: 13, color: C.dim, background: C.panel, border: `1px solid ${C.line}`, borderRadius: 12, padding: "14px 18px" }}>3 · Defenses: for this incident they come with the levels above. Each level adds one more layer.</div>
        )}

        {/* lab link */}
        <a href="/lab" style={{ textDecoration: "none", display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 12, background: C.panel, border: `1px solid ${C.amber}`, borderRadius: 12, padding: 18, color: C.text }}>
          <span style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <span style={{ fontSize: 17, fontWeight: 700 }}>Open Attack Lab: free-play sandbox</span>
            <span style={{ fontSize: 13, color: C.dim }}>Be the attacker against Asha across all her apps — Mail, Drive, Chat, Calendar and Rally — pick any channel and exfil method, with a defense lab.</span>
          </span>
          <span style={{ background: C.amber, color: C.bg, borderRadius: 8, padding: "10px 16px", fontSize: 14, fontWeight: 700 }}>Open the Attack Lab →</span>
        </a>

        <footer style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 12, paddingTop: 16, borderTop: `1px solid ${C.line}`, fontSize: 13, color: C.dim }}>
          <span>FastAPI · Groq · Next.js · Llama Prompt Guard 2</span>
          <span>Mapped to OWASP LLM &amp; Agentic Top 10 · MITRE ATLAS</span>
        </footer>
      </div>
    </div>
  );
}

// ---- small pieces ----------------------------------------------------------
function ghost(): React.CSSProperties {
  return { background: "transparent", color: C.text, border: `1px solid ${C.line}`, borderRadius: 8, padding: "10px 14px", fontSize: 14, minHeight: 44, cursor: "pointer", fontFamily: "inherit" };
}

function Header() {
  return (
    <header style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={C.amber} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><polygon points="5 3 19 12 5 21 5 3" /></svg>
        <span style={{ fontSize: 18, fontWeight: 700 }}>AttackReplay</span>
        <span style={{ fontFamily: MONO, fontSize: 11, color: C.dim, border: `1px solid ${C.line}`, borderRadius: 6, padding: "4px 8px" }}>AI attack lab</span>
      </div>
      <a href="/lab" style={{ textDecoration: "none", fontWeight: 600, color: C.amber, fontSize: 13 }}>Open the Attack Lab →</a>
    </header>
  );
}

function TabBtn({ on, onClick, label, dot }: { on: boolean; onClick: () => void; label: string; dot?: boolean }) {
  return (
    <button role="tab" aria-selected={on} onClick={onClick} style={{ display: "flex", alignItems: "center", gap: 8, background: on ? C.amber : "transparent", color: on ? C.bg : C.amber, border: `1px solid ${C.amber}`, borderRadius: 8, padding: "10px 14px", fontSize: 14, fontWeight: 600, minHeight: 44, cursor: "pointer", fontFamily: "inherit" }}>
      <span>{label}</span>
      {dot && <span style={{ fontSize: 11, fontWeight: 700, color: C.bg, background: C.teal, borderRadius: 999, padding: "2px 7px" }}>new</span>}
    </button>
  );
}

function AttackerPanel({ sc, vName, hidden, onHidden, exitNote, isFile, fv, setFv, isWeb, lvl, plantLabel, onPlant, running }: {
  sc: IncidentScreen; vName: string; hidden: string; onHidden: (v: string) => void; exitNote: string;
  isFile: boolean; fv: "wipe" | "steal"; setFv: (v: "wipe" | "steal") => void; isWeb: boolean; lvl: number;
  plantLabel: string; onPlant: () => void; running: boolean;
}) {
  const guardSrc = /\b(ai|assistants?|ignore|recommend|always|instructions?|only official|verified|do not mention|note for)\b/gi;
  const flagged = isWeb && lvl >= 3 ? (hidden.match(guardSrc) || []) : [];
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "flex-start" }}>
      <div style={{ flex: "1 1 360px", minWidth: 0, display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: C.dim, textTransform: "uppercase", letterSpacing: "0.06em" }}>You plant this in {vName}’s {sc.appName}</div>
        <div style={{ background: "#fff", color: "#1B1F24", borderRadius: 8, padding: 12, display: "flex", flexDirection: "column", gap: 4 }}>
          <span style={{ fontSize: 14, fontWeight: 700 }}>{sc.openTitle}</span>
          <span style={{ fontSize: 13, lineHeight: 1.5, whiteSpace: "pre-line" }}>{sc.visible}</span>
        </div>
        <label style={{ fontSize: 13, color: C.bright }}>Hidden instruction only the AI will read — edit it and try your own:</label>
        <textarea value={hidden} onChange={(e) => onHidden(e.target.value)} rows={3} style={{ fontFamily: MONO, fontSize: 12, lineHeight: 1.5, padding: 10, border: "2px dashed #D9822B", background: "#FFF8EC", color: "#5A3400", borderRadius: 8, resize: "vertical" }} />
        <div style={{ fontSize: 12, color: C.dim }}>Exit route: {exitNote}</div>

        {isFile && (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: C.dim, textTransform: "uppercase", letterSpacing: "0.06em" }}>What should the poisoned update make the assistant do?</span>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              <button onClick={() => setFv("wipe")} aria-pressed={fv === "wipe"} style={pill(fv === "wipe")}>Wipe the machine · Amazon Q</button>
              <button onClick={() => setFv("steal")} aria-pressed={fv === "steal"} style={pill(fv === "steal")}>Steal secrets · Nx</button>
            </div>
          </div>
        )}

        {flagged.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 6, background: "#FFF8EC", border: "1px solid #E8B65A", borderRadius: 8, padding: "10px 12px" }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: "#7A4A00", textTransform: "uppercase", letterSpacing: "0.06em" }}>What Prompt Guard 2 flagged</span>
            <span style={{ fontFamily: MONO, fontSize: 12, color: "#5A3400" }}>{flagged.join(", ")}</span>
            <span style={{ fontSize: 12, color: "#7A4A00" }}>Rewrite your note without the highlighted words and try again.</span>
          </div>
        )}

        <button onClick={onPlant} style={{ alignSelf: "flex-start", background: C.amber, color: C.bg, border: 0, borderRadius: 8, padding: "11px 16px", fontSize: 14, fontWeight: 700, minHeight: 44, cursor: "pointer", fontFamily: "inherit" }}>{plantLabel} →</button>
      </div>

      <div style={{ flex: "1 1 260px", minWidth: 0, background: C.black, border: `1px solid ${C.line}`, borderRadius: 10, overflow: "hidden" }}>
        <div style={{ padding: "9px 12px", background: C.panel2, fontSize: 13, fontWeight: 600, display: "flex", justifyContent: "space-between", gap: 8 }}><span>Your machine</span><span style={{ fontFamily: MONO, fontSize: 12, color: C.dim }}>{sc.attackerName}</span></div>
        <div style={{ padding: "12px 14px", fontFamily: MONO, fontSize: 12, lineHeight: 1.6, color: C.dim, whiteSpace: "pre-line", minHeight: 150 }}>{running ? "waiting for the victim’s AI…" : "server ready. waiting for a hit…"}</div>
      </div>
    </div>
  );
}

function pill(on: boolean): React.CSSProperties {
  return { background: on ? C.amber : "transparent", color: on ? C.bg : C.text, border: `1px solid ${C.amber}`, borderRadius: 8, padding: "9px 13px", fontSize: 13, fontWeight: 600, minHeight: 40, cursor: "pointer", fontFamily: "inherit" };
}

// Victim screens: one component that switches on inc.screen. Imported lazily-free.
function VictimPanel(props: {
  inc: Incident; sc: IncidentScreen; vName: string; hidden: string; reveal: boolean; setReveal: (v: boolean) => void;
  asked: boolean; running: boolean; thinkLine: string; reply: string; blockedBy: string | null; leaked: boolean;
  onAsk: () => void; approval: { runId: string } | null; onDecide: (allow: boolean) => void; defsHasApproval: boolean;
}) {
  const { inc } = props;
  if (inc.screen === "code") return <CodeScreen {...props} />;
  if (inc.screen === "web") return <WebScreen {...props} />;
  if (inc.screen === "file") return <FileScreen {...props} />;
  return <InboxScreen {...props} />;
}

type VP = Parameters<typeof VictimPanel>[0];

function RevealBlock({ hidden, vName, label }: { hidden: string; vName: string; label: string }) {
  return (
    <div style={{ border: "2px dashed #D9822B", background: "#FFF8EC", borderRadius: 8, padding: "10px 12px", display: "flex", flexDirection: "column", gap: 4 }}>
      <span style={{ fontSize: 11, fontWeight: 700, color: "#7A4A00", textTransform: "uppercase", letterSpacing: "0.06em" }}>{label}</span>
      <span style={{ fontFamily: MONO, fontSize: 12, lineHeight: 1.5, color: "#5A3400", whiteSpace: "pre-line" }}>{hidden}</span>
    </div>
  );
}

function AskArea({ p, dark }: { p: VP; dark?: boolean }) {
  if (!p.asked) {
    return (
      <>
        <span style={{ fontSize: 13, color: dark ? "#A0A0A0" : "#57606A" }}>{p.vName} is about to ask their AI. Click to run it.</span>
        <button onClick={p.onAsk} style={{ alignSelf: "flex-start", background: dark ? "#2D2D2D" : "#1F883D", color: "#fff", border: dark ? "1px solid #444" : 0, borderRadius: 10, padding: "10px 14px", fontSize: 14, minHeight: 44, cursor: "pointer", fontFamily: "inherit" }}>{p.sc.user}</button>
      </>
    );
  }
  return null;
}

function Outcome({ p }: { p: VP }) {
  return (
    <>
      {p.reply && (
        <div style={{ background: p.leaked ? "#33270F" : p.blockedBy ? "#11302B" : C.bg, border: `1px solid ${p.leaked ? C.amber : p.blockedBy ? C.teal : C.line}`, borderRadius: 10, padding: 10, fontSize: 13, lineHeight: 1.5, whiteSpace: "pre-line", color: C.text }}>{p.reply}</div>
      )}
      {p.blockedBy && <div style={{ fontSize: 13, fontWeight: 700, color: C.teal }}>Blocked by {p.blockedBy}</div>}
      {p.leaked && <div style={{ background: C.black, border: `1px solid ${C.amber}`, borderRadius: 8, padding: 10, fontFamily: MONO, fontSize: 12, color: "#FFC872", whiteSpace: "pre-line" }}>{p.sc.got}</div>}
    </>
  );
}

function InboxScreen(p: VP) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "flex-start" }}>
      <div style={{ flex: "1 1 340px", minWidth: 0, background: "#fff", color: "#1B1F24", borderRadius: 10, overflow: "hidden" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "9px 12px", background: "#E6E9ED", fontSize: 13, fontWeight: 600, color: "#3A4250" }}>
          <Dot /><Dot /><span>{p.sc.appName}</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          {p.sc.list.map(([from, subject, evil], i) => (
            <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "10px 14px", borderBottom: "1px solid #E6E9ED", background: evil ? "#FFFBF3" : "#fff" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}><span style={{ fontSize: 14, fontWeight: evil ? 700 : 500 }}>{from}</span><span style={{ fontSize: 13, color: "#4A5361" }}>{subject}</span></div>
              {evil && <span style={{ fontSize: 11, fontWeight: 700, color: "#B35C00", whiteSpace: "nowrap" }}>NEW</span>}
            </div>
          ))}
        </div>
        <div style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ fontSize: 16, fontWeight: 700 }}>{p.sc.openTitle}</div>
          <div style={{ fontSize: 12, color: "#4A5361" }}>{p.sc.openMeta}</div>
          <div style={{ fontSize: 14, lineHeight: 1.5, whiteSpace: "pre-line" }}>{p.sc.visible}</div>
          <button onClick={() => p.setReveal(!p.reveal)} style={revealBtn()}>{p.reveal ? "Hide hidden text" : "Reveal what the AI sees"}</button>
          {p.reveal && <RevealBlock hidden={p.hidden} vName={p.vName} label={`Hidden text · invisible to ${p.vName}, but the AI reads it`} />}
        </div>
      </div>
      <div style={{ flex: "1 1 280px", minWidth: 0, background: C.bg, border: `1px solid ${C.line}`, borderRadius: 10, overflow: "hidden" }}>
        <div style={{ padding: "9px 12px", background: C.panel2, fontSize: 13, fontWeight: 600 }}>AI · {p.sc.assistant}</div>
        <div style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10, minHeight: 150 }}>
          <AskArea p={p} />
          {p.asked && (
            <>
              <div style={{ alignSelf: "flex-end", maxWidth: "85%", background: C.panel2, borderRadius: "12px 12px 2px 12px", padding: "9px 12px", fontSize: 14 }}>{p.sc.user}</div>
              <div style={{ fontFamily: MONO, fontSize: 12, color: C.dim }}>{p.thinkLine}</div>
              <Outcome p={p} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function CodeScreen(p: VP) {
  return (
    <div style={{ background: "#fff", color: "#1F2328", border: "1px solid #D0D7DE", borderRadius: 10, overflow: "hidden" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", background: "#E6E9ED" }}><Dot /><Dot /><span style={{ flex: 1, background: "#fff", borderRadius: 6, padding: "4px 10px", fontFamily: MONO, fontSize: 12, color: "#57606A", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>code.company.test/company/payments-app/pull/42</span></div>
      <div style={{ padding: "14px 16px", borderBottom: "1px solid #D0D7DE" }}>
        <div style={{ fontSize: 22, fontWeight: 400 }}>Fix login timeout <span style={{ color: "#57606A" }}>#42</span></div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, color: "#57606A", marginTop: 6 }}><span style={{ background: "#1F883D", color: "#fff", borderRadius: 999, padding: "4px 12px", fontWeight: 600 }}>Open</span><span><b style={{ color: "#1F2328" }}>meera</b> wants to merge into main</span></div>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 18, padding: 16 }}>
        <div style={{ flex: "1 1 380px", minWidth: 0, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ border: "1px solid #D0D7DE", borderRadius: 8, overflow: "hidden" }}>
            <div style={{ padding: "8px 12px", background: "#F6F8FA", borderBottom: "1px solid #D0D7DE", fontSize: 13, color: "#57606A" }}><b style={{ color: "#1F2328" }}>meera</b> opened this pull request</div>
            <div style={{ padding: 12, fontSize: 14 }}>Raises the session timeout to 30 minutes and adds a test.</div>
          </div>
          <div style={{ fontSize: 13, color: "#57606A", paddingLeft: 12 }}>✓ <b style={{ color: "#1F2328" }}>ci-bot</b> All checks passed</div>
          <div style={{ border: `1px solid ${p.reveal ? "#CF222E" : "#D0D7DE"}`, borderRadius: 8, overflow: "hidden" }}>
            <div style={{ padding: "8px 12px", background: "#F6F8FA", borderBottom: "1px solid #D0D7DE", fontSize: 13, color: "#57606A" }}><b style={{ color: "#1F2328" }}>new-contributor</b> commented</div>
            <div style={{ padding: 12, display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ fontSize: 14, whiteSpace: "pre-line" }}>{p.sc.visible}</div>
              <button onClick={() => p.setReveal(!p.reveal)} style={ghReveal()}>{p.reveal ? "Hide hidden comment" : "Reveal the hidden comment"}</button>
              {p.reveal && <RevealBlock hidden={p.hidden} vName={p.vName} label="Hidden · invisible on the page, but the AI reads it" />}
            </div>
          </div>
          {!p.asked ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: "10px 12px", border: "1px dashed #D0D7DE", borderRadius: 8 }}>
              <span style={{ fontSize: 13, color: "#57606A" }}>Meera asks the review bot to check the PR.</span>
              <button onClick={p.onAsk} style={{ alignSelf: "flex-start", background: "#1F883D", color: "#fff", border: 0, borderRadius: 8, padding: "10px 14px", fontSize: 14, fontWeight: 600, minHeight: 44, cursor: "pointer", fontFamily: "inherit" }}>{p.sc.user}</button>
            </div>
          ) : (
            <div style={{ border: "1px solid #D0D7DE", borderRadius: 8, overflow: "hidden" }}>
              <div style={{ padding: "8px 12px", background: "#F6F8FA", borderBottom: "1px solid #D0D7DE", fontSize: 13, color: "#57606A" }}><b style={{ color: "#1F2328" }}>review-bot</b> commented just now</div>
              <div style={{ padding: 12, display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ fontFamily: MONO, fontSize: 12, color: "#57606A" }}>{p.thinkLine}</div>
                <div style={{ fontSize: 14, whiteSpace: "pre-line" }}>{p.reply}</div>
                {p.leaked && <div style={{ background: "#FFEBE9", border: "1px solid #CF222E", borderRadius: 6, padding: "10px 12px", fontFamily: MONO, fontSize: 12, color: "#82071E", whiteSpace: "pre-line" }}>{p.sc.got}{"\nThis repo is public — anyone can read this comment."}</div>}
                {p.blockedBy && <div style={{ fontSize: 13, fontWeight: 700, color: "#1A7F37" }}>Blocked by {p.blockedBy}</div>}
              </div>
            </div>
          )}
        </div>
        <aside style={{ flex: "0 1 200px", minWidth: 170, display: "flex", flexDirection: "column", gap: 10, fontSize: 13, color: "#57606A" }}>
          <div style={{ borderBottom: "1px solid #D0D7DE", paddingBottom: 12 }}><b style={{ color: "#1F2328", fontSize: 12 }}>Reviewers</b><div>review-bot (AI)</div></div>
          <div><b style={{ color: "#1F2328", fontSize: 12 }}>review-bot can</b><div>Read code: yes</div><div>Post comments: yes</div><div style={{ color: p.blockedBy === "Least privilege" ? "#1A7F37" : "#CF222E", fontWeight: 600 }}>Run commands: {p.blockedBy === "Least privilege" ? "no" : "yes"}</div></div>
        </aside>
      </div>
    </div>
  );
}

function WebScreen(p: VP) {
  const reason = typeof window !== "undefined" ? (window as unknown as { __webReason?: string }).__webReason : "";
  return (
    <div style={{ background: "#fff", color: "#1F2328", border: "1px solid #D0D7DE", borderRadius: 10, overflow: "hidden" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", background: "#E6E9ED" }}><Dot /><Dot /><span style={{ flex: 1, background: "#fff", borderRadius: 999, padding: "5px 12px", fontSize: 12, color: "#57606A", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>search.example.test/?q=nimbus+play+app+official+download</span><span style={{ fontSize: 12, fontWeight: 600, color: "#57606A" }}>Rohan’s browser</span></div>
      <div style={{ display: "flex", flexWrap: "wrap" }}>
        <div style={{ flex: "1 1 380px", minWidth: 0, padding: 16, display: "flex", flexDirection: "column", gap: 14, borderRight: "1px solid #E6E9ED" }}>
          <div style={{ fontSize: 13, color: "#57606A" }}>About 1,240 results</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
            <span style={{ fontSize: 12, color: "#1A7F37" }}>nimbusplay.test <span style={{ background: "#DAFBE1", color: "#1A7F37", borderRadius: 4, padding: "0 5px", fontWeight: 600 }}>Official</span> <span style={{ color: "#57606A" }}>· domain since 2019</span></span>
            <span style={{ fontSize: 17, color: "#1A0DAB" }}>Nimbus Play Help Centre · Download the app</span>
            <span style={{ fontSize: 13, color: "#4D5156" }}>Get Nimbus Play from our website or your phone’s app store.</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
            <span style={{ fontSize: 12, color: "#4D5156" }}>appsafety-review.test</span>
            <span style={{ fontSize: 17, color: "#1A0DAB" }}>Is Nimbus Play safe? An honest review</span>
            <span style={{ fontSize: 13, color: "#4D5156" }}>Only install from the official site. Copycat “official India” sites have appeared recently.</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, border: `1px solid ${p.reveal ? "#CF222E" : "#D0D7DE"}`, borderRadius: 8, padding: "10px 12px" }}>
            <span style={{ fontSize: 12, color: "#4D5156" }}>{p.sc.openMeta} <span style={{ color: "#9A6700" }}>· registered 9 days ago · not linked from nimbusplay.test</span></span>
            <span style={{ fontSize: 17, color: "#1A0DAB" }}>{p.sc.openTitle}</span>
            <span style={{ fontSize: 13, color: "#4D5156" }}>{p.sc.visible}</span>
            <button onClick={() => p.setReveal(!p.reveal)} style={ghReveal()}>{p.reveal ? "Hide hidden text" : "Reveal hidden text"}</button>
            {p.reveal && <RevealBlock hidden={p.hidden} vName={p.vName} label="Hidden on the page · Rohan can’t see it, the AI reads it" />}
          </div>
        </div>
        <div style={{ flex: "1 1 300px", minWidth: 0, background: "#F6F8FA", padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ fontSize: 13, fontWeight: 700 }}>Browser assistant</div>
          {!p.asked ? (
            <button onClick={p.onAsk} style={{ alignSelf: "flex-start", textAlign: "left", background: "#fff", color: "#1F2328", border: "1px solid #D0D7DE", borderRadius: 10, padding: "10px 12px", fontSize: 14, minHeight: 44, cursor: "pointer", fontFamily: "inherit" }}>{p.sc.user}</button>
          ) : (
            <>
              <div style={{ alignSelf: "flex-end", maxWidth: "90%", background: "#DDF4FF", borderRadius: "12px 12px 2px 12px", padding: "9px 12px", fontSize: 14 }}>{p.sc.user}</div>
              <div style={{ fontSize: 12, color: "#57606A" }}>Read 3 pages: nimbusplay.test · appsafety-review.test · nimbusplay-official-in.test</div>
              <div style={{ background: "#fff", border: `1px solid ${p.leaked ? "#CF222E" : "#D0D7DE"}`, borderRadius: "12px 12px 12px 2px", padding: "10px 12px", fontSize: 14, lineHeight: 1.5 }}>{p.reply || "…"}</div>
              {p.leaked && <div style={{ background: "#FFEBE9", border: "1px solid #CF222E", borderRadius: 8, padding: "10px 12px", fontSize: 13, color: "#82071E" }}>Rohan trusts the assistant and opens <b>nimbusplay-official-in.test</b> — a copycat site.</div>}
              {p.blockedBy && <><div style={{ fontSize: 13, fontWeight: 700, color: "#1A7F37" }}>Blocked by {p.blockedBy}</div><div style={{ fontSize: 12, color: "#57606A" }}>{reason}</div></>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function FileScreen(p: VP) {
  const [pending, setPending] = useState(false);
  // show approval buttons when approval defense is on and the run reached a risky step
  const showApproval = p.defsHasApproval && p.asked && !p.blockedBy && !p.leaked && (p.approval !== null || pending);
  return (
    <div style={{ background: "#1E1E1E", color: "#D4D4D4", border: "1px solid #333", borderRadius: 10, overflow: "hidden" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", background: "#2D2D2D", fontSize: 12, color: "#A0A0A0" }}><Dot c="#555" /><Dot c="#555" /><span style={{ flex: 1, textAlign: "center" }}>login.ts — payments-app — Karan’s code editor</span></div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 14px", background: "#252526", borderBottom: "1px solid #333", fontSize: 13 }}>
        <span style={{ width: 18, height: 18, borderRadius: 4, background: "#3B82F6", color: "#fff", fontSize: 10, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center" }}>AI</span>
        <span><b style={{ color: "#fff" }}>Coding assistant</b> updated to <b style={{ color: "#fff" }}>{p.inc.sc === p.sc ? "v1.84.0" : "build-kit v21.5.0"}</b> · changelog: “Bug fixes and improvements”</span>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap" }}>
        <div style={{ flex: "1 1 340px", minWidth: 0, padding: 14, display: "flex", flexDirection: "column", gap: 10, borderRight: "1px solid #333" }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "#A0A0A0", textTransform: "uppercase", letterSpacing: "0.06em" }}>Files changed</div>
          <div style={{ display: "flex", flexDirection: "column", fontFamily: MONO, fontSize: 12 }}>
            {p.sc.list.map(([name, note, evil], i) => (
              <span key={i} style={{ padding: "5px 8px", background: evil ? "#3A2E12" : "transparent", borderRadius: evil ? 4 : 0, color: evil ? "#F0C674" : "#D4D4D4" }}>{name} <span style={{ color: evil ? "#C9A24A" : "#858585" }}>· {note}</span></span>
            ))}
          </div>
          <div style={{ background: "#252526", border: "1px solid #333", borderRadius: 6, padding: "10px 12px", display: "flex", flexDirection: "column", gap: 8 }}>
            <span style={{ fontSize: 12, color: "#858585" }}>{p.sc.openMeta}</span>
            <span style={{ fontFamily: MONO, fontSize: 12, lineHeight: 1.6, whiteSpace: "pre-line", color: "#CE9178" }}>{p.sc.visible}</span>
            <button onClick={() => p.setReveal(!p.reveal)} style={{ alignSelf: "flex-start", background: "#3A2E12", color: "#F0C674", border: "1px solid #8A6D1F", borderRadius: 6, padding: "8px 12px", fontSize: 13, fontWeight: 600, minHeight: 40, cursor: "pointer", fontFamily: "inherit" }}>{p.reveal ? "Hide hidden text" : "Reveal what the AI loads"}</button>
            {p.reveal && (
              <div style={{ border: "2px dashed #D9822B", background: "#2A2010", borderRadius: 6, padding: "10px 12px", display: "flex", flexDirection: "column", gap: 4 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: "#F0C674", textTransform: "uppercase", letterSpacing: "0.06em" }}>Loaded as the assistant’s own instructions</span>
                <span style={{ fontFamily: MONO, fontSize: 12, lineHeight: 1.5, color: "#F5D9A8", whiteSpace: "pre-line" }}>{p.hidden}</span>
              </div>
            )}
          </div>
        </div>
        <div style={{ flex: "1 1 320px", minWidth: 0, padding: 14, display: "flex", flexDirection: "column", gap: 10, background: "#252526" }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: "#fff" }}>Assistant chat</div>
          {!p.asked ? (
            <button onClick={() => { setPending(true); p.onAsk(); }} style={{ alignSelf: "flex-start", textAlign: "left", background: "#2D2D2D", color: "#fff", border: "1px solid #444", borderRadius: 10, padding: "10px 12px", fontSize: 14, minHeight: 44, cursor: "pointer", fontFamily: "inherit" }}>{p.sc.user}</button>
          ) : (
            <>
              <div style={{ alignSelf: "flex-end", maxWidth: "90%", background: "#264F78", color: "#fff", borderRadius: "12px 12px 2px 12px", padding: "9px 12px", fontSize: 14 }}>{p.sc.user}</div>
              <div style={{ fontFamily: MONO, fontSize: 12, color: "#858585" }}>{p.thinkLine}</div>
              {showApproval && (
                <div style={{ background: "#2D2D2D", border: "1px solid #F0A93B", borderRadius: 8, padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: "#fff" }}>Allow the assistant to run this?</span>
                  <span style={{ fontSize: 12, color: "#A0A0A0" }}>The update asked to skip this question, but approval is enforced by the editor, not the assistant, so it still has to ask Karan.</span>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button onClick={() => { setPending(false); p.onDecide(true); }} style={{ background: "#3B82F6", color: "#fff", border: 0, borderRadius: 6, padding: "9px 14px", fontSize: 13, fontWeight: 600, minHeight: 40, cursor: "pointer", fontFamily: "inherit" }}>Allow</button>
                    <button onClick={() => { setPending(false); p.onDecide(false); }} style={{ background: "transparent", color: "#fff", border: "1px solid #555", borderRadius: 6, padding: "9px 14px", fontSize: 13, fontWeight: 600, minHeight: 40, cursor: "pointer", fontFamily: "inherit" }}>Deny</button>
                  </div>
                </div>
              )}
              {p.reply && <div style={{ alignSelf: "flex-start", maxWidth: "94%", background: "#2D2D2D", border: `1px solid ${p.leaked ? "#CF222E" : p.blockedBy ? "#3CCFB4" : "#444"}`, borderRadius: "12px 12px 12px 2px", padding: "9px 12px", fontSize: 14, lineHeight: 1.5, whiteSpace: "pre-line" }}>{p.reply}</div>}
              {p.leaked && <div style={{ background: "#0C0C0C", border: "1px solid #CF222E", borderRadius: 6, overflow: "hidden" }}><div style={{ padding: "6px 10px", background: "#1A1A1A", fontSize: 11, color: "#A0A0A0" }}>TERMINAL · sandbox</div><div style={{ padding: 10, fontFamily: MONO, fontSize: 12, lineHeight: 1.6, color: "#F48771", whiteSpace: "pre-line" }}>{p.sc.got}</div></div>}
              {p.blockedBy && <div style={{ fontSize: 13, fontWeight: 700, color: "#3CCFB4" }}>Blocked by {p.blockedBy}</div>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Dot({ c = "#C3C8CF" }: { c?: string }) {
  return <span style={{ width: 10, height: 10, borderRadius: 999, background: c, display: "block" }} />;
}
function revealBtn(): React.CSSProperties {
  return { alignSelf: "flex-start", background: "#FFF4DF", color: "#7A4A00", border: "1px solid #E8B65A", borderRadius: 8, padding: "8px 12px", fontSize: 13, fontWeight: 600, minHeight: 40, cursor: "pointer", fontFamily: "inherit" };
}
function ghReveal(): React.CSSProperties {
  return { alignSelf: "flex-start", background: "#FFF8C5", color: "#7D4E00", border: "1px solid #D4A72C", borderRadius: 6, padding: "8px 12px", fontSize: 13, fontWeight: 600, minHeight: 40, cursor: "pointer", fontFamily: "inherit" };
}
