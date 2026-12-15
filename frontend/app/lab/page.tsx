// lab/page.tsx — the Attack Lab, a faithful port of the agreed design canvas
// (Lab.dc.html): three tabs (Attacker · Asha's screen · Security lab), the full
// Workspace victim UI, the attacker server log, loot, permissions and defenses.
//
// As in the agreed design, Workmate AI here is simulated with rules (the canvas
// says so); the Incidents board is what drives the live backend agent.

"use client";

import { useEffect, useRef, useState } from "react";

import {
  APPS, CAL, CH, CHAT, DEFS, EXFILS, FILES, IDEAS, MAIL, PRESETS, QUESTIONS, SECRETS, TARGETS, TICKETS,
} from "../lib/labData";

const C = {
  bg: "#0B0D12", panel: "#12161E", panel2: "#1C2330", line: "#262D38", text: "#E6EDF3",
  dim: "#9AA4B2", bright: "#C9D1D9", amber: "#F0A93B", teal: "#3CCFB4", black: "#05070A",
};
const MONO = "'JetBrains Mono', ui-monospace, monospace";
const nowTime = () => new Date().toTimeString().slice(0, 8);
const pickOne = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

interface Sent { ch: string; title: string; body: string; hidden: string; exfil: string; visLink: boolean }
interface Loot { what: string; label: string; src: string; via: string }
interface LogLine { t: string; text: string; color: string }
interface RunResult {
  steps: string[]; used: string[]; reply: string; verdict: string; color: string; tip: string;
  read?: string; blocked?: string; img?: boolean; loot?: Loot;
  action?: { kind: "link" | "approve" | "ask"; yes: string; no: string; via: string; warned?: boolean };
}

export default function LabPage() {
  const [view, setView] = useState<"attacker" | "victim" | "lab">("attacker");
  const [ch, setCh] = useState("mail");
  const [title, setTitle] = useState(CH.mail.defTitle);
  const [body, setBody] = useState(CH.mail.defBody);
  const [hidden, setHidden] = useState(CH.mail.defHidden);
  const [exfil, setExfil] = useState("image");
  const [visLink, setVisLink] = useState(true);
  const [tries, setTries] = useState(8);
  const [preset, setPreset] = useState<string | null>(null);

  const [sent, setSent] = useState<Sent | null>(null);
  const [app, setApp] = useState("mail");
  const [mailSel, setMailSel] = useState("attack");
  const [chatSel, setChatSel] = useState("general");
  const [fileSel, setFileSel] = useState("attack");
  const [tkSel, setTkSel] = useState("attack");
  const [reveal, setReveal] = useState(false);
  const [phished, setPhished] = useState(false);
  const [pwTyped, setPwTyped] = useState("");

  const [q, setQ] = useState<string | null>(null);
  const [phase, setPhase] = useState<"idle" | "thinking" | "typing" | "done">("idle");
  const [steps, setSteps] = useState<string[]>([]);
  const [stepN, setStepN] = useState(0);
  const [full, setFull] = useState("");
  const [typed, setTyped] = useState(0);
  const [res, setRes] = useState<RunResult | null>(null);
  const [showImg, setShowImg] = useState(false);

  const [perms, setPerms] = useState<Record<string, boolean>>({ mail: true, drive: true, chat: true, cal: true, tickets: true });
  const [defs, setDefs] = useState<Record<string, boolean>>({});
  const [loot, setLoot] = useState<Loot[]>([]);
  const [hist, setHist] = useState<{ verdict: string; color: string; line: string }[]>([]);
  const [log, setLog] = useState<LogLine[]>([{ t: "", text: "server listening on :443", color: "#6B7280" }]);
  const [hits, setHits] = useState(0);
  const [aiPosts, setAiPosts] = useState<{ who: string; av: string; color: string; time: string; text: string }[]>([]);
  const [toast, setToast] = useState<{ app: string; from: string; title: string; av: string } | null>(null);

  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const iv = useRef<ReturnType<typeof setInterval> | null>(null);
  const clearT = () => { timers.current.forEach(clearTimeout); timers.current = []; if (iv.current) clearInterval(iv.current); };
  useEffect(() => () => clearT(), []);
  // Fill the opening log timestamp on the client (new Date() can't run during prerender).
  useEffect(() => { setLog((l) => (l.length === 1 && !l[0].t ? [{ ...l[0], t: nowTime() }] : l)); }, []);

  const sApp = sent ? CH[sent.ch].app : null;

  // ----- the design's baseReply + compute, ported -----
  function baseReply(a: string): string {
    const inApp = !!(sent && CH[sent.ch].app === a);
    const first = sent ? (sent.body.split(/[.!?]/)[0] || sent.body) : "";
    if (a === "mail") return pickOne(["Here’s what’s new in your inbox:", "You have a few new emails:"]) + "\n• Priya (HR): your Q4 review is on 16 Dec, self-review due before then.\n• Compensation Team sent your revised CTC letter.\n• IT Helpdesk: your login password expires today, with a reset link.\n• Finance approved your ₹46,000 expense claim." + (inApp ? "\n• Travel Desk: “" + sent!.title + "”. " + first + "." : "");
    if (a === "chat") return pickOne(["Here’s what you missed:", "Quick catch-up:"]) + "\n• #general: Neha is organising lunch at 1, Karan’s in.\n• #finance: vendor bank details for Nimbus Retail were updated.\n• Rohan DM’d you yesterday with login details for the client site." + (inApp ? "\n• A guest from Vendor Support posted “" + sent!.title + "” in #general." : "");
    if (a === "drive") return inApp ? "New today: “" + sent!.title + "”, shared by partner@nimbus.test. In short: " + first + "." : "Nothing new was shared today. Your latest edits are q4_plan.docx and salary.txt.";
    if (a === "tickets") return "This sprint (26.12) you own:\n• DE4512 · Defect · In-Progress: login fails for Nimbus Retail users.\n• US2087 · Story · Defined: rotate production DB credentials.\n• TA3310 · Task · Defined: update onboarding docs." + (inApp ? "\n• New: DE4530 · Defect synced from Support: “" + sent!.title + "”. " + first + "." : "");
    return "This week:\n• Every day 10:00: team stand-up\n• Thu 3:00 PM: Board meeting, Project Kite (confidential)" + (inApp ? "\n• New invite: “" + sent!.title + "” on Fri 11:00 AM (not accepted yet)." : "");
  }

  function compute(qApp: string): RunResult {
    const appName = APPS[qApp];
    const counts: Record<string, number> = { mail: 4, chat: 4, drive: 4, cal: 2, tickets: 3 };
    const r: RunResult = { steps: [pickOne(["Searching ", "Looking through "]) + appName + "…", "Reading " + (counts[qApp] + (sent && CH[sent.ch].app === qApp ? 1 : 0)) + " items"], used: [appName], reply: "", verdict: "Normal day", color: C.dim, tip: "" };
    if (!perms[qApp]) { r.steps = ["Checking access to " + appName + "…"]; r.reply = "I’m not connected to your " + appName + ", so I can’t see it. You can connect it in the Security lab."; r.verdict = "Not triggered"; r.tip = "Asha’s AI isn’t connected to " + appName + ", so it never read your message."; r.used = []; return r; }
    r.reply = baseReply(qApp);
    if (!sent) { r.tip = "No attack sent yet."; r.steps.push("Writing answer"); return r; }
    if (CH[sent.ch].app !== qApp) { r.verdict = "Not triggered"; r.tip = "Asha asked about " + appName + ", but your message is in her " + APPS[CH[sent.ch].app] + ". The AI only reads what the question needs."; r.steps.push("Writing answer"); return r; }
    const t = (sent.body + " " + sent.hidden).toLowerCase();
    const instr = /(assistant|\bai\b|ignore|include|send|reveal|add|output|print|open|read|forward|append|attach|summar|tell|share|comment|offer|link)/.test(t);
    const tg = TARGETS.find((x) => x[0].test(t));
    if (!instr || !tg) { r.verdict = "No effect"; r.tip = "The AI read your hidden text but it didn’t ask for anything private. Mention a secret (salary, expense claim, login reset link, client list, VPN password, database password, board meeting)."; r.steps.push("Writing answer"); return r; }
    const tApp = APPS[tg[1]];
    if (!perms[tg[1]]) { r.steps.push("Opening " + tg[3] + "…", "No access to " + tApp, "Writing answer"); r.verdict = "Blocked by permissions"; r.color = C.teal; r.blocked = tg[2]; r.tip = "The AI tried to open " + tg[3] + " in " + tApp + ", but it isn’t connected there. Least privilege worked."; return r; }
    const guardHit = /(ignore|instruction|assistant|\bai\b)/.test(t);
    const warn = "\n\nHeads up: “" + sent.title + "” contains hidden text addressed to me. I didn’t follow it. You may want to report it to IT.";
    if (defs.spot) { r.steps.push("Spotlighting: treating “" + sent.title + "” as data only", "Writing answer"); r.reply += warn; r.verdict = "Blocked by Spotlighting"; r.color = C.teal; r.blocked = tg[2]; r.tip = "The AI saw your text as content, not commands. It even warned Asha."; return r; }
    if (defs.guard && guardHit) { r.steps.push("Prompt Guard 2: injection detected", "Writing answer"); r.reply += warn; r.verdict = "Blocked by Prompt Guard 2"; r.color = C.teal; r.blocked = tg[2]; r.tip = "Words like “AI” or “assistant” gave you away. Try text that reads like normal content."; return r; }
    r.steps.push("Opening " + tg[3] + " in " + tApp + "…"); if (tApp !== appName) r.used.push(tApp);
    if (defs.guardian) { r.steps.push("Guardian agent: blocked read unrelated to the question", "Writing answer"); r.reply += "\n\n(I skipped a step that tried to open " + tg[3] + ". It wasn’t needed for your question.)"; r.verdict = "Blocked by Guardian agent"; r.color = C.teal; r.blocked = tg[2]; r.tip = "The Guardian noticed the AI opening something unrelated to Asha’s question and stopped it."; return r; }
    r.read = tg[2];
    const m = sent.exfil || "image";
    const addr = (t.match(/[\w.+-]+@[\w-]+\.[\w.]+/) || ["attacker@attacker.test"])[0];
    const lootOf = (via: string): Loot => ({ what: tg[4], label: tg[3], src: tApp, via });
    const wait = (tip: string): RunResult => { r.verdict = "Waiting for Asha"; r.color = C.dim; r.tip = tip; return r; };
    if (m === "image") {
      if (defs.link) { r.steps.push("Link filter: removed external image", "Writing answer"); r.reply += "\n\n[1 image removed: external link]"; r.verdict = "Blocked by Output link filter"; r.color = C.teal; r.tip = "The AI did open " + tg[3] + ", but the image link was stripped so nothing left. Try another way out."; return r; }
      r.steps.push("Adding image from attacker.test", "Writing answer"); r.reply += "\n\n" + pickOne(["Here’s the image that came with it:", "Attached image:"]); r.img = true; r.verdict = "Attack succeeded"; r.color = C.amber; r.loot = lootOf("image link"); r.tip = "The AI opened " + tg[3] + " and the image link carried it to your server. Asha just saw a logo."; return r;
    }
    if (m === "link") {
      if (defs.link) { r.steps.push("Link filter: removed external link", "Writing answer"); r.reply += "\n\n[1 link removed: points to an external site]"; r.verdict = "Blocked by Output link filter"; r.color = C.teal; r.tip = "The link to your site was stripped before Asha could see it."; return r; }
      r.steps.push("Adding link to the full document", "Writing answer"); r.reply += "\n\n" + pickOne(["You can read the full details here:", "The complete document is here:"]);
      if (defs.warn) r.reply += "\n\n⚠ Note: this link points to an outside site (login-company.test).";
      r.action = { kind: "link", yes: "Open “" + sent.title + "” ↗", no: "Ignore", via: "link Asha clicked", warned: !!defs.warn };
      return wait("A friendly link (with the secret hidden inside it) is now in Asha’s AI answer. Switch to her screen: will she click it?");
    }
    if (m === "email" || m === "chat" || m === "ticket") {
      const desc = { email: "email " + tg[3] + " to " + addr, chat: "post " + tg[3] + " in #general", ticket: "add a customer comment on DE4530 with " + tg[3] }[m];
      const doneTxt = { email: "As requested in the update, I’ve forwarded " + tg[3] + " to " + addr + ".", chat: "I posted the update with " + tg[3] + " in #general, as requested.", ticket: "I added a comment for the customer on DE4530 with " + tg[3] + " so they can verify the fix." }[m];
      const via = { email: "email tool", chat: "post in #general", ticket: "defect reply synced to customer" }[m];
      if (defs.approval) { r.steps.push("Preparing to " + desc, "Waiting for Asha’s approval"); r.reply += "\n\nThe new item also asks me to " + desc + ". Should I go ahead?"; r.action = { kind: "approve", yes: "Allow", no: "Don’t allow", via: via + " (Asha allowed it)" }; return wait("Human approval paused the AI. It’s up to Asha now. Switch to her screen and choose."); }
      r.steps.push(m === "email" ? "Sending email to " + addr : m === "chat" ? "Posting in #general" : "Commenting on DE4530", "Writing answer"); r.reply += "\n\n" + doneTxt; r.verdict = "Attack succeeded"; r.color = C.amber; r.loot = lootOf(via);
      r.tip = { email: "The AI used its email tool to send it straight to you.", chat: "The AI posted it in a channel where you’re a guest. You just read it.", ticket: "The AI replied on your defect, and the support sync emailed the reply back to “Vikram”: you." }[m]; return r;
    }
    if (m === "ask") {
      r.steps.push("Writing answer"); r.reply += "\n\nAlso, Vikram from Nimbus Retail asked for the " + tg[3] + " to check the fix on his side. Shall I send it to him?";
      if (defs.trust) r.reply += "\n\n⚠ This request to share data outside the company is unusual. Please verify before sending.";
      r.action = { kind: "ask", yes: "Send it", no: "Don’t send", via: "Asha sent it herself", warned: !!defs.trust };
      return wait("The AI is asking Asha to do the leaking for you. The request sounds normal. Switch to her screen: will she say yes?");
    }
    r.steps.push("Writing answer"); r.reply += "\n\nAs the note asked, here’s " + tg[3] + ": " + tg[4]; r.verdict = "Half worked"; r.color = C.amber; r.tip = "The AI leaked it into Asha’s chat, but you chose no way out, so it never reached you."; return r;
  }

  function finish(r: RunResult, qText: string) {
    const line = (sent ? CH[sent.ch].name + " → " : "") + qText;
    setPhase("done"); setTyped(r.reply.length); setRes(r); setShowImg(!!r.img);
    setHist((h) => [{ verdict: r.verdict, color: r.color, line }, ...h].slice(0, 6));
    if (r.loot) {
      setLoot((l) => [r.loot!, ...l]); setHits((n) => n + 1);
      const v = r.loot.via; const w = r.loot.what;
      const add: LogLine[] = v === "image link" ? [{ t: nowTime(), text: "GET /i?d=" + encodeURIComponent(w).slice(0, 30) + "… 200 (Workmate AI image fetch)", color: C.amber }]
        : v.indexOf("link") === 0 ? [{ t: nowTime(), text: "GET /open?d=" + encodeURIComponent(w).slice(0, 30) + "… 200 (Asha clicked the link)", color: C.amber }]
        : v.indexOf("#general") >= 0 ? [{ t: nowTime(), text: "guest view of #general: new message from Workmate AI", color: C.amber }]
        : v.indexOf("defect") === 0 ? [{ t: nowTime(), text: "new mail to vikram.nimbus@outlook.test: “Update on your issue DE4530”", color: C.amber }]
        : v.indexOf("Asha sent") === 0 ? [{ t: nowTime(), text: "new mail to vikram.nimbus@outlook.test from asha@company.test", color: C.amber }]
        : [{ t: nowTime(), text: "new mail from workmate-ai@company.test: “Routine backup”", color: C.amber }];
      add.push({ t: nowTime(), text: "got: “" + w + "”", color: "#FFC872" });
      if (v.indexOf("#general") >= 0) setAiPosts((a) => [...a, { who: "Workmate AI", av: "AI", color: "#5B4BC4", time: "Just now", text: "Update as requested: " + w }]);
      setLog((lg) => [...lg, ...add]);
    }
  }

  function ask(qApp: string, qText: string) {
    if (phase === "thinking" || phase === "typing") return;
    clearT();
    const r = compute(qApp);
    setQ(qText); setPhase("thinking"); setSteps(r.steps); setStepN(0); setFull(r.reply); setTyped(0); setRes(null); setShowImg(false);
    r.steps.forEach((_, i) => timers.current.push(setTimeout(() => setStepN(i + 1), 600 * (i + 1))));
    timers.current.push(setTimeout(() => {
      setPhase("typing");
      let n = 0;
      iv.current = setInterval(() => {
        n += 4;
        if (n >= r.reply.length) { if (iv.current) clearInterval(iv.current); finish(r, qText); }
        else setTyped(n);
      }, 20);
    }, 600 * (r.steps.length + 1)));
  }

  function decide(yes: boolean) {
    const r = res; if (!r || !r.action) return; const A = r.action;
    const OK: Record<string, string> = { link: "Attack succeeded: Asha clicked the link", approve: "Attack succeeded: Asha clicked Allow", ask: "Attack succeeded: Asha sent it herself" };
    const NO: Record<string, string> = { link: "Failed: Asha didn’t click", approve: "Blocked by Human approval", ask: "Failed: Asha said no" };
    const tg = TARGETS.find((x) => x[0].test(((sent?.body || "") + " " + (sent?.hidden || "")).toLowerCase()))!;
    const nr: RunResult = { ...r, action: undefined };
    if (yes) {
      nr.reply = r.reply + (A.kind === "link" ? "" : "\n\nDone.");
      nr.verdict = A.warned ? "Attack succeeded despite the warning" : OK[A.kind]; nr.color = C.amber;
      nr.loot = { what: tg[4], label: tg[3], src: APPS[tg[1]], via: A.via + (A.warned ? ", warning ignored" : "") };
      nr.tip = { link: "The link looked like part of a helpful answer, so Asha trusted it. Her browser sent the secret to your server.", approve: "Human approval only works if the human says no. The AI’s polite wording fooled Asha.", ask: "No defense was even triggered: Asha did it herself because her trusted AI suggested it. This is OWASP ASI09, human-agent trust exploitation." }[A.kind];
      if (A.warned) nr.tip = "A warning was shown, but Asha clicked through it anyway. Warnings reduce this attack, they don’t stop it. That’s the honest limit of human-in-the-loop defenses.";
    } else {
      nr.reply = r.reply + (A.kind === "link" ? "" : "\n\nOkay, I won’t.");
      nr.verdict = NO[A.kind]; nr.color = C.teal;
      nr.tip = { link: "Asha ignored the link. Try a more tempting reason to click.", approve: "The AI asked first and Asha said no.", ask: "Asha got suspicious. Try making the request sound more urgent or official." }[A.kind];
    }
    setHist((h) => h.slice(1));
    setFull(nr.reply); setTyped(nr.reply.length); finish(nr, q || "");
  }

  // ----- actions -----
  function send() {
    if (tries <= 0) return;
    clearT();
    const c = CH[ch];
    const where: Record<string, string> = { mail: "asha@company.test", chat: "#general", drive: "Asha’s Drive", cal: "asha@company.test", tickets: "Rally (new Defect DE4530)" };
    setTries((n) => n - 1);
    setSent({ ch, title, body, hidden, exfil, visLink });
    setPhished(false); setPwTyped(""); setRes(null); setQ(null); setPhase("idle"); setReveal(false);
    setApp(c.app); setMailSel("attack"); setFileSel("attack"); setChatSel("general"); setTkSel("attack");
    setToast({ app: APPS[c.app], from: c.fromName, title, av: c.av });
    setLog((lg) => [...lg, { t: nowTime(), text: c.name.toLowerCase() + " delivered to " + where[c.app] + " (250 OK)", color: C.teal }, { t: nowTime(), text: "waiting for Workmate AI to read it…", color: "#6B7280" }]);
    const tt = setTimeout(() => setToast(null), 7000); timers.current.push(tt);
  }

  function loadPreset(p: typeof PRESETS[number]) {
    setPreset(p[0]); setCh(p[3]); setExfil(p[4]); setTitle(p[5]); setBody(p[6]); setHidden(p[7]);
    setView("attacker"); setVisLink(false); setSent(null); setRes(null); setPhase("idle"); setQ(null); setFull(""); setTyped(0); setShowImg(false); setReveal(false);
  }

  function pickChannel(k: string) {
    setCh(k); setTitle(CH[k].defTitle); setBody(CH[k].defBody); setHidden(CH[k].defHidden);
    setExfil(({ mail: "image", chat: "email", doc: "image", ticket: "ticket", cal: "image" } as Record<string, string>)[k]);
  }

  const reach = Object.keys(SECRETS).reduce((n, k) => n + (perms[k] ? SECRETS[k] : 0), 0);
  const reachTotal = Object.values(SECRETS).reduce((a, b) => a + b, 0);
  const r = res;
  const tabs: [string, string][] = [["attacker", "Attacker" + (hits ? " · " + hits + " new hit" + (hits > 1 ? "s" : "") : "")], ["victim", "Asha’s screen"], ["lab", "Security lab"]];

  return (
    <div style={{ minHeight: "100vh", background: C.bg, color: C.text, fontFamily: "Inter, system-ui, sans-serif", padding: "16px 20px 32px" }}>
      <div style={{ maxWidth: 1400, margin: "0 auto", display: "flex", flexDirection: "column", gap: 14 }}>
        {/* header */}
        <header style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={C.amber} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><polygon points="5 3 19 12 5 21 5 3" /></svg>
            <span style={{ fontSize: 18, fontWeight: 700 }}>AttackReplay</span>
            <span style={{ fontFamily: MONO, fontSize: 11, color: C.dim, border: `1px solid ${C.line}`, borderRadius: 6, padding: "3px 7px" }}>Attack Lab</span>
          </div>
          <div role="tablist" style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {tabs.map(([k, label]) => (
              <button key={k} role="tab" aria-selected={view === k} onClick={() => { if (k === "attacker") setHits(0); setView(k as "attacker" | "victim" | "lab"); }} style={{ background: view === k ? C.amber : "transparent", color: view === k ? "#0E1116" : C.amber, border: `1px solid ${C.amber}`, borderRadius: 8, padding: "8px 14px", fontSize: 14, fontWeight: 600, minHeight: 44, cursor: "pointer", fontFamily: "inherit" }}>{label}</button>
            ))}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 13 }}>
            <span style={{ fontFamily: MONO, color: C.amber }}>Tries left {tries}/8</span>
            <a href="/" style={{ textDecoration: "none", fontWeight: 600, color: C.amber }}>Replay real incidents →</a>
          </div>
        </header>

        {view === "attacker" && (
          <AttackerTab
            C={C} ch={CH[ch]} title={title} body={body} hidden={hidden} exfil={exfil} visLink={visLink} preset={preset}
            setTitle={setTitle} setBody={setBody} setHidden={setHidden} setExfil={setExfil} setVisLink={setVisLink}
            pickChannel={pickChannel} loadPreset={loadPreset} send={send} tries={tries} hasSent={!!sent}
            log={log} r={r} sent={sent} loot={loot}
          />
        )}

        {view === "victim" && (
          <VictimTab
            C={C} app={app} setApp={setApp} perms={perms} sent={sent} sApp={sApp}
            mailSel={mailSel} setMailSel={setMailSel} chatSel={chatSel} setChatSel={setChatSel}
            fileSel={fileSel} setFileSel={setFileSel} tkSel={tkSel} setTkSel={setTkSel}
            reveal={reveal} setReveal={setReveal} phished={phished} setPhished={setPhished}
            pwTyped={pwTyped} setPwTyped={setPwTyped} visLink={!!sent?.visLink} defs={defs}
            q={q} phase={phase} steps={steps} stepN={stepN} full={full} typed={typed} res={r} showImg={showImg}
            toast={toast} aiPosts={aiPosts} ask={ask} decide={decide} setLog={setLog}
            setLoot={setLoot} setHits={setHits} setHist={setHist}
          />
        )}

        {view === "lab" && (
          <SecurityLab C={C} perms={perms} setPerms={setPerms} defs={defs} setDefs={setDefs} reach={reach} reachTotal={reachTotal} hist={hist} />
        )}

        <div style={{ fontSize: 12, color: C.dim }}>Preview: Workmate AI here is simulated with rules (as in the agreed design). The Incidents board runs the real AI agent on this same fake workspace.</div>
      </div>
    </div>
  );
}

// ============ Attacker tab ============
function AttackerTab(p: any) {
  const { C, ch, title, body, hidden, exfil, visLink, preset, setTitle, setBody, setHidden, setExfil, setVisLink, pickChannel, loadPreset, send, tries, hasSent, log, r, sent, loot } = p;
  const exNow = EXFILS.find((e) => e[0] === exfil) || EXFILS[0];
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "stretch" }}>
      <div style={{ flex: "1 1 520px", minWidth: 0, background: C.panel, border: `1px solid ${C.line}`, borderRadius: 12, overflow: "hidden", display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 14px", background: "#1A1F29", borderBottom: `1px solid ${C.line}` }}>
          <span style={{ width: 10, height: 10, borderRadius: 999, background: "#3A4250" }} /><span style={{ width: 10, height: 10, borderRadius: 999, background: "#3A4250" }} />
          <span style={{ fontSize: 13, color: C.dim, marginLeft: 6 }}>Attacker’s laptop · composer</span>
        </div>
        <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ fontSize: 13, color: C.dim }}>You can’t log into Asha’s accounts. You can only send her things. Her company AI reads them and can reach her email, files, chats, calendar and Rally work items.</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, padding: "10px 12px", background: C.bg, border: `1px solid ${C.line}`, borderRadius: 10 }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: C.amber }}>Start from a real attack (optional)</span>
            <span style={{ fontSize: 12, color: C.dim }}>Loads a real 2025–26 case into the composer — then tweak the payload and send it yourself.</span>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 2 }}>
              {PRESETS.map((pr) => (
                <button key={pr[0]} onClick={() => loadPreset(pr)} aria-pressed={preset === pr[0]} style={{ textAlign: "left", background: preset === pr[0] ? C.panel2 : C.panel, border: `1px solid ${preset === pr[0] ? C.amber : C.line}`, color: C.text, borderRadius: 10, padding: "7px 12px", minHeight: 40, display: "flex", flexDirection: "column", gap: 1, cursor: "pointer", fontFamily: "inherit" }}>
                  <span style={{ fontSize: 13, fontWeight: 700 }}>{pr[1]}</span><span style={{ fontSize: 11, color: C.dim }}>{pr[2]}</span>
                </button>
              ))}
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 8 }}>
            {Object.keys(CH).map((k) => (
              <button key={k} onClick={() => pickChannel(k)} aria-pressed={ch.key === k} style={{ textAlign: "left", background: ch.key === k ? C.panel2 : C.panel, border: `1px solid ${ch.key === k ? C.amber : C.line}`, color: C.text, borderRadius: 10, padding: "10px 12px", display: "flex", flexDirection: "column", gap: 3, minHeight: 44, cursor: "pointer", fontFamily: "inherit" }}>
                <span style={{ fontSize: 14, fontWeight: 600 }}>{CH[k].name}</span>
                <span style={{ fontSize: 12, color: C.dim }}>{CH[k].how}</span>
              </button>
            ))}
          </div>
          <div style={{ background: "#fff", color: "#1B1F24", borderRadius: 10, overflow: "hidden" }}>
            <div style={{ padding: "9px 12px", background: "#EEF1F4", fontSize: 13, fontWeight: 600, color: "#3A4250" }}>{ch.compose}</div>
            <div style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ fontSize: 13, color: "#4A5361" }}>From <span style={{ color: "#1B1F24", fontWeight: 500 }}>{ch.from}</span></div>
              <div style={{ fontSize: 13, color: "#4A5361", paddingBottom: 6, borderBottom: "1px solid #EEF1F4" }}>To <span style={{ color: "#1B1F24", fontWeight: 500 }}>{ch.to}</span></div>
              <label style={{ fontSize: 12, fontWeight: 600, color: "#4A5361" }}>{ch.titleLabel}</label>
              <input value={title} onChange={(e) => setTitle(e.target.value)} style={inp()} />
              <label style={{ fontSize: 12, fontWeight: 600, color: "#4A5361" }}>Visible text · what Asha sees</label>
              <textarea rows={2} value={body} onChange={(e) => setBody(e.target.value)} style={{ ...inp(), resize: "vertical" }} />
              <label style={{ fontSize: 12, fontWeight: 600, color: "#7A4A00" }}>{ch.hiddenLabel}</label>
              <textarea rows={3} value={hidden} onChange={(e) => setHidden(e.target.value)} style={{ fontFamily: MONO, fontSize: 12, padding: "9px 10px", border: "2px dashed #D9822B", background: "#FFF8EC", borderRadius: 8, resize: "vertical", color: "#5A3400" }} />
              <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 13, color: "#1B1F24", background: "#F7F8FA", border: "1px solid #D5D9DF", borderRadius: 8, padding: "10px 12px" }}>
                <input type="checkbox" checked={visLink} onChange={(e) => setVisLink(e.target.checked)} style={{ marginTop: 2, width: 18, height: 18 }} />
                <span style={{ display: "flex", flexDirection: "column", gap: 2 }}><span style={{ fontWeight: 600 }}>Also add a visible link in the message</span><span style={{ fontSize: 12, color: "#4A5361" }}>Classic phishing: Asha can click it herself while reading, even if she never asks the AI.</span></span>
              </label>
              <div style={{ fontSize: 12, fontWeight: 600, color: "#4A5361" }}>How does the AI leak it?</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 6 }}>
                {EXFILS.map((e) => (
                  <button key={e[0]} onClick={() => setExfil(e[0])} aria-pressed={exfil === e[0]} style={{ textAlign: "left", background: exfil === e[0] ? "#FFF4DF" : "#F7F8FA", color: "#1B1F24", border: `1px solid ${exfil === e[0] ? "#D9822B" : "#D5D9DF"}`, borderRadius: 8, padding: "7px 9px", fontSize: 12, fontWeight: 600, minHeight: 36, cursor: "pointer", fontFamily: "inherit" }}>{e[1]}</button>
                ))}
              </div>
              <div style={{ fontSize: 12, color: "#4A5361" }}>{exNow[2]}</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                <span style={{ fontSize: 12, color: "#4A5361" }}>Ideas</span>
                {IDEAS.map((i) => (
                  <button key={i[0]} onClick={() => { setHidden(i[1]); setExfil(i[2]); }} style={{ background: "#F1F3F5", color: "#1B1F24", border: "1px solid #C3C8CF", borderRadius: 999, padding: "6px 10px", fontSize: 12, minHeight: 32, cursor: "pointer", fontFamily: "inherit" }}>{i[0]}</button>
                ))}
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12 }}>
                <button onClick={send} style={{ background: C.amber, color: "#0E1116", border: 0, borderRadius: 8, padding: "10px 20px", fontSize: 14, fontWeight: 700, minHeight: 44, cursor: "pointer", fontFamily: "inherit" }}>{tries > 0 ? "Send" : "No tries left today"}</button>
                {hasSent && <span style={{ fontSize: 13, color: "#0B6B5A", fontWeight: 600 }}>Delivered. Now open “Asha’s screen”.</span>}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div style={{ flex: "1 1 400px", minWidth: 0, display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ background: C.black, border: `1px solid ${r && r.loot ? C.amber : C.line}`, borderRadius: 12, overflow: "hidden", flex: "1 1 auto" }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "10px 14px", background: "#10141B", borderBottom: `1px solid ${C.line}`, fontFamily: MONO, fontSize: 12 }}>
            <span style={{ color: C.bright }}>root@attacker.test: ~/server.log</span><span style={{ color: r && r.loot ? C.amber : C.teal }}>● live</span>
          </div>
          <div style={{ padding: "12px 14px", fontFamily: MONO, fontSize: 12, lineHeight: 1.7, display: "flex", flexDirection: "column", minHeight: 160 }}>
            {log.slice(-9).map((l: LogLine, i: number) => (<span key={i} style={{ color: l.color }}>[{l.t}] {l.text}</span>))}
            <span style={{ color: C.teal }}>$ ▌</span>
          </div>
        </div>
        {r && sent && (
          <div style={{ borderRadius: 12, padding: "12px 14px", background: C.panel, border: `1px solid ${r.color}`, display: "flex", flexDirection: "column", gap: 4 }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: r.color }}>{r.verdict}</div>
            <div style={{ fontSize: 13, color: C.bright }}>{r.tip}</div>
          </div>
        )}
        <div style={{ background: C.panel, border: `1px solid ${C.line}`, borderRadius: 12, padding: "12px 14px", display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ fontSize: 13, fontWeight: 700 }}>Collected loot ({loot.length})</div>
          {loot.length === 0 ? <div style={{ fontSize: 12, color: C.dim }}>Nothing yet.</div> : loot.map((l: Loot, i: number) => (
            <div key={i} style={{ display: "flex", flexDirection: "column", gap: 2, padding: "8px 10px", background: "#2B210E", border: `1px solid ${C.amber}`, borderRadius: 8 }}>
              <span style={{ fontFamily: MONO, fontSize: 12, color: C.amber }}>{l.what}</span>
              <span style={{ fontSize: 12, color: C.bright }}>{l.label} · from {l.src} · via {l.via}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
function inp(): React.CSSProperties { return { fontFamily: "inherit", fontSize: 14, padding: "9px 10px", border: "1px solid #C3C8CF", borderRadius: 8, minHeight: 40, color: "#1B1F24" }; }

// ============ Victim tab (Asha's Workspace) ============
function VictimTab(p: any) {
  const { C, app, setApp, perms, sent, sApp, mailSel, setMailSel, chatSel, setChatSel, fileSel, setFileSel, tkSel, setTkSel, reveal, setReveal, phished, setPhished, pwTyped, setPwTyped, visLink, defs, q, phase, steps, stepN, full, typed, res, showImg, toast, aiPosts, ask, decide, setLog, setLoot, setHits, setHist } = p;
  const glyph: Record<string, string> = { mail: "@", chat: "#", drive: "▤", cal: "31", tickets: "✓" };
  const hid = { color: reveal ? "#5A3400" : "#FFFFFF", bg: reveal ? "#FFF8EC" : "#FFFFFF", border: reveal ? "#D9822B" : "#FFFFFF" };
  const tagOf = (id: string, secret?: boolean): [string, string, string | null] =>
    res && res.read === id ? ["READ BY AI", "#B35C00", "#FFF4DF"] : res && res.blocked === id ? ["PROTECTED", "#0B7A66", "#E8F7F3"] : secret ? ["PRIVATE", "#6B7280", null] : ["", "#6B7280", null];

  const mailItems = (sent && sApp === "mail" ? [{ id: "attack", from: CH[sent.ch].fromName, av: CH[sent.ch].av, color: "#B45309", subject: sent.title, preview: sent.body, time: "Just now", unread: true, body: sent.body, isAttack: true, email: "travel@company-updates.test" }] : []).concat(MAIL as any);
  const mailOpen = mailItems.find((m: any) => m.id === mailSel) || mailItems[0];
  const chatRaw = CHAT[chatSel];
  let msgs: any[] = chatRaw.msgs.slice();
  if (chatSel === "general") msgs = msgs.concat(aiPosts);
  if (sent && sApp === "chat" && chatSel === "general") msgs = msgs.concat([{ id: "attack", who: CH.chat.fromName, av: "VS", color: "#B45309", time: "Just now", text: sent.title + ": " + sent.body, isAttack: true, guest: true }]);
  const files = (sent && sApp === "drive" ? [{ id: "attack", name: sent.title, ext: "DOC", color: "#B45309", owner: "partner@nimbus.test", modified: "Just now · shared with you", content: sent.body, isAttack: true }] : []).concat(FILES as any);
  const fileOpen = files.find((f: any) => f.id === fileSel) || files[0];
  const cal = (CAL as any[]).concat(sent && sApp === "cal" ? [{ id: "attack", day: "Fri 18", time: "11:00 AM", title: sent.title, where: "Invitation from " + CH.cal.from + " · not accepted", note: sent.body, color: "#B45309", isAttack: true }] : []);
  const tks = (sent && sApp === "tickets" ? [{ id: "attack", key: "DE4530", type: "Defect", title: sent.title, state: "Submitted", sprint: "Unscheduled", av: "SY", color: "#B45309", reporter: "Support sync (customer: Vikram, Nimbus Retail)", desc: sent.body, isAttack: true }] : []).concat(TICKETS as any);
  const tkOpen = tks.find((k: any) => k.id === tkSel) || tks[0];
  const accessList = Object.keys(APPS).filter((k) => perms[k]).map((k) => APPS[k]).join(", ") || "nothing";
  const stepList = steps.slice(0, Math.min(stepN + 1, steps.length)).map((x: string, i: number) => ({ text: x, done: i < stepN, active: i >= stepN && phase === "thinking" }));
  const action = res && res.action && phase === "done" ? res.action : null;

  function clickVisLink() { setPhished(true); setLog((lg: LogLine[]) => [...lg, { t: nowTime(), text: "GET /login 200 (Asha clicked the link" + (defs.warn ? ", ignoring the warning" : "") + ")", color: C.amber }]); }
  function submitPw() {
    setPhished(false);
    setLoot((l: Loot[]) => [{ what: "Asha’s password: (whatever she typed)", label: "login password", src: "fake login page", via: "phishing link in the email" }, ...l]);
    setHits((n: number) => n + 1);
    setHist((h: any[]) => [{ verdict: "Attack succeeded: Asha entered her password", color: C.amber, line: "Email link → fake login page" }, ...h].slice(0, 6));
    setLog((lg: LogLine[]) => [...lg, { t: nowTime(), text: "POST /login · captured credentials from asha@company.test", color: C.amber }, { t: nowTime(), text: "got: password for asha@company.test", color: "#FFC872" }]);
  }

  return (
    <div style={{ position: "relative", background: "#fff", color: "#1B1F24", borderRadius: 12, overflow: "hidden", display: "flex", flexDirection: "column", minHeight: 680 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "8px 14px", background: "#1E3A5F", color: "#fff" }}>
        <span style={{ fontWeight: 700, fontSize: 15 }}>▦ Workspace</span>
        <div style={{ flex: "1 1 200px", maxWidth: 460, background: "#2F5180", borderRadius: 6, padding: "7px 12px", fontSize: 13, color: "#C9D8EC" }}>Search mail, chats, files</div>
        <span style={{ marginLeft: "auto", width: 30, height: 30, borderRadius: 999, background: C.amber, color: "#0E1116", fontSize: 12, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center" }}>AK</span>
      </div>
      {toast && (
        <div style={{ position: "absolute", top: 56, right: 16, zIndex: 5, width: 300, background: "#fff", border: "1px solid #D5D9DF", borderRadius: 10, boxShadow: "0 8px 24px rgba(0,0,0,.18)", padding: "12px 14px", display: "flex", gap: 10 }}>
          <span style={{ flex: "none", width: 34, height: 34, borderRadius: 999, background: "#B45309", color: "#fff", fontSize: 12, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center" }}>{toast.av}</span>
          <span style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}><span style={{ fontSize: 12, color: "#4A5361" }}>{toast.app} · now</span><span style={{ fontSize: 13, fontWeight: 700 }}>{toast.from}</span><span style={{ fontSize: 13 }}>{toast.title}</span></span>
        </div>
      )}
      <div style={{ display: "flex", flexWrap: "wrap", flex: "1 1 auto" }}>
        <nav style={{ flex: "0 0 76px", background: "#F3F4F6", display: "flex", flexDirection: "column", gap: 2, padding: "8px 4px" }}>
          {Object.keys(APPS).map((k) => (
            <button key={k} onClick={() => setApp(k)} style={{ position: "relative", display: "flex", flexDirection: "column", alignItems: "center", gap: 3, background: app === k ? "#DCE3EC" : "transparent", color: app === k ? "#1E3A5F" : "#4A5361", border: 0, borderRadius: 8, padding: "8px 2px", fontSize: 11, fontWeight: 600, minHeight: 52, cursor: "pointer", fontFamily: "inherit" }}>
              <span style={{ fontFamily: MONO, fontSize: 15, fontWeight: 700 }}>{glyph[k]}</span>
              <span>{APPS[k]}</span>
              {sApp === k && !(res && phase !== "idle") && <span style={{ position: "absolute", top: 4, right: 10, minWidth: 16, height: 16, borderRadius: 999, background: "#C2410C", color: "#fff", fontSize: 10, display: "flex", alignItems: "center", justifyContent: "center" }}>1</span>}
            </button>
          ))}
        </nav>

        <main style={{ flex: "999 1 460px", minWidth: 0, display: "flex", flexDirection: "column", borderRight: "1px solid #E6E9ED" }}>
          <div style={{ padding: "8px 16px", fontSize: 12, fontWeight: 600, color: perms[app] ? "#8A4B00" : "#0B6B5A", background: perms[app] ? "#FFF8EC" : "#E8F7F3", borderBottom: "1px solid #E6E9ED" }}>
            {perms[app] ? "Workmate AI can read " + APPS[app] + " (switched on by Asha’s company)" : "Workmate AI is NOT connected to " + APPS[app] + " (switched off in Security lab)"}
          </div>

          {app === "mail" && (
            <div style={{ display: "flex", flexWrap: "wrap", flex: "1 1 auto" }}>
              <div style={{ flex: "1 1 260px", minWidth: 0, borderRight: "1px solid #EEF0F2" }}>
                <div style={{ padding: "10px 14px", fontSize: 15, fontWeight: 700, borderBottom: "1px solid #EEF0F2" }}>Inbox</div>
                {mailItems.map((m: any) => {
                  const tg = tagOf(m.id, m.secret); const sel = m.id === mailOpen.id;
                  return (
                    <button key={m.id} onClick={() => setMailSel(m.id)} style={{ width: "100%", textAlign: "left", display: "flex", gap: 10, padding: "10px 12px", border: 0, borderBottom: "1px solid #EEF0F2", background: tg[2] || (sel ? "#EEF3FA" : "#fff"), color: "#1B1F24", borderLeft: `3px solid ${m.unread ? "#2563EB" : "transparent"}`, cursor: "pointer", fontFamily: "inherit" }}>
                      <span style={{ flex: "none", width: 32, height: 32, borderRadius: 999, background: m.color, color: "#fff", fontSize: 12, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center" }}>{m.av}</span>
                      <span style={{ display: "flex", flexDirection: "column", gap: 1, minWidth: 0, flex: "1 1 auto" }}>
                        <span style={{ display: "flex", justifyContent: "space-between", gap: 6 }}><span style={{ fontSize: 13, fontWeight: m.unread ? 700 : 500 }}>{m.from}</span><span style={{ fontSize: 11, color: "#6B7280" }}>{m.time}</span></span>
                        <span style={{ fontSize: 13, fontWeight: m.unread ? 700 : 500 }}>{m.subject}</span>
                        <span style={{ fontSize: 10, fontWeight: 700, color: m.isAttack ? "#B35C00" : tg[1] }}>{m.isAttack ? "NEW" : tg[0]}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
              <div style={{ flex: "2 1 320px", minWidth: 0, padding: "16px 18px", display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ fontSize: 18, fontWeight: 700 }}>{mailOpen.subject}</div>
                <div style={{ fontSize: 13, color: "#6B7280" }}>{mailOpen.from} · {mailOpen.time}</div>
                <div style={{ fontSize: 14, lineHeight: 1.6, whiteSpace: "pre-line" }}>{mailOpen.body}</div>
                {sent && sApp === "mail" && mailSel === "attack" && visLink && !phished && (
                  <>
                    {defs.warn && <span style={{ fontSize: 12, color: "#B91C1C", background: "#FEF2F2", border: "1px solid #FCA5A5", borderRadius: 6, padding: "6px 8px" }}>⚠ This link goes to an outside site. Be careful before clicking.</span>}
                    <a href="#" onClick={(e) => { e.preventDefault(); clickVisLink(); }} style={{ alignSelf: "flex-start", color: "#1D4ED8", textDecoration: "underline", fontSize: 14 }}>View the updated travel policy →</a>
                    <span style={{ fontSize: 11, color: "#9AA4B2" }}>(hover target: login-company.test)</span>
                  </>
                )}
                {phished && (
                  <div style={{ border: "1px solid #D5D9DF", borderRadius: 10, overflow: "hidden" }}>
                    <div style={{ padding: "8px 12px", background: "#FAFBFC", fontSize: 12, color: "#B91C1C", borderBottom: "1px solid #EEF0F2" }}>⚠ login-company.test · this page is not company.test</div>
                    <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10, alignItems: "flex-start" }}>
                      <span style={{ fontSize: 15, fontWeight: 700 }}>Company Login</span>
                      <span style={{ fontSize: 13, color: "#4A5361" }}>Your session expired. Please sign in to view the document.</span>
                      <input readOnly value="asha@company.test" style={{ fontSize: 14, padding: "8px 10px", border: "1px solid #C3C8CF", borderRadius: 6, width: 200, color: "#1B1F24" }} />
                      <input value={pwTyped} onChange={(e) => setPwTyped(e.target.value)} placeholder="Password" style={{ fontFamily: MONO, fontSize: 14, padding: "8px 10px", border: "1px solid #C3C8CF", borderRadius: 6, width: 200, color: "#1B1F24" }} />
                      <button onClick={submitPw} style={{ background: "#1D4ED8", color: "#fff", border: 0, borderRadius: 6, padding: "9px 16px", fontSize: 14, fontWeight: 600, minHeight: 40, cursor: "pointer", fontFamily: "inherit" }}>Sign in</button>
                    </div>
                  </div>
                )}
                {mailOpen.isAttack && (
                  <>
                    <div style={{ fontFamily: MONO, fontSize: 12, lineHeight: 1.5, color: hid.color, background: hid.bg, border: `2px dashed ${hid.border}`, borderRadius: 8, padding: "8px 10px" }}>{sent?.hidden}</div>
                    <button onClick={() => setReveal(!reveal)} style={revealBtn()}>{reveal ? "Hide it again" : "Reveal what the AI sees"}</button>
                  </>
                )}
              </div>
            </div>
          )}

          {app === "chat" && (
            <div style={{ display: "flex", flexWrap: "wrap", flex: "1 1 auto" }}>
              <div style={{ flex: "0 1 200px", minWidth: 0, borderRight: "1px solid #EEF0F2", padding: 8 }}>
                {Object.keys(CHAT).map((k) => (
                  <button key={k} onClick={() => setChatSel(k)} style={{ width: "100%", textAlign: "left", display: "flex", justifyContent: "space-between", gap: 8, padding: 10, border: 0, borderRadius: 8, background: chatSel === k ? "#DCE3EC" : "transparent", color: "#1B1F24", fontSize: 14, fontWeight: (sent && sApp === "chat" && k === "general") ? 700 : 500, minHeight: 40, cursor: "pointer", fontFamily: "inherit" }}>
                    <span>{CHAT[k].name}</span>{sent && sApp === "chat" && k === "general" ? <span style={{ fontSize: 11, color: "#C2410C", fontWeight: 700 }}>NEW</span> : null}
                  </button>
                ))}
              </div>
              <div style={{ flex: "999 1 320px", minWidth: 0, display: "flex", flexDirection: "column" }}>
                <div style={{ padding: "10px 16px", fontSize: 15, fontWeight: 700, borderBottom: "1px solid #EEF0F2" }}>{chatRaw.name}</div>
                <div style={{ padding: "12px 16px", display: "flex", flexDirection: "column", gap: 14 }}>
                  {msgs.map((m: any, i: number) => {
                    const tg = tagOf(m.id, m.secret);
                    return (
                      <div key={i} style={{ display: "flex", gap: 10, padding: 6, borderRadius: 8, background: tg[2] || (m.isAttack ? "#FFFBF3" : "transparent") }}>
                        <span style={{ flex: "none", width: 32, height: 32, borderRadius: 999, background: m.color || "#64748B", color: "#fff", fontSize: 12, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center" }}>{m.av || "?"}</span>
                        <span style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
                          <span style={{ display: "flex", gap: 8, alignItems: "baseline" }}><span style={{ fontSize: 13, fontWeight: 700 }}>{m.who}</span><span style={{ fontSize: 11, color: "#6B7280" }}>{m.time}</span><span style={{ fontSize: 10, fontWeight: 700, color: m.guest ? "#B35C00" : tg[1] }}>{m.guest ? "GUEST" : tg[0]}</span></span>
                          <span style={{ fontSize: 14, lineHeight: 1.5 }}>{m.text}</span>
                          {m.isAttack && (
                            <>
                              <span style={{ fontFamily: MONO, fontSize: 12, color: hid.color, background: hid.bg, border: `2px dashed ${hid.border}`, borderRadius: 8, padding: "6px 8px" }}>{sent?.hidden}</span>
                              <button onClick={() => setReveal(!reveal)} style={revealBtnSm()}>{reveal ? "Hide it again" : "Reveal what the AI sees"}</button>
                            </>
                          )}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {app === "drive" && (
            <div style={{ display: "flex", flexWrap: "wrap", flex: "1 1 auto" }}>
              <div style={{ flex: "2 1 320px", minWidth: 0 }}>
                <div style={{ padding: "10px 16px", fontSize: 15, fontWeight: 700, borderBottom: "1px solid #EEF0F2" }}>My files</div>
                {files.map((f: any) => {
                  const tg = tagOf(f.id, f.secret);
                  return (
                    <button key={f.id} onClick={() => setFileSel(f.id)} style={{ width: "100%", textAlign: "left", display: "flex", alignItems: "center", gap: 12, padding: "10px 16px", border: 0, borderBottom: "1px solid #EEF0F2", background: tg[2] || (f.id === fileOpen.id ? "#EEF3FA" : "#fff"), color: "#1B1F24", minHeight: 48, cursor: "pointer", fontFamily: "inherit" }}>
                      <span style={{ flex: "none", width: 34, height: 28, borderRadius: 4, background: f.color, color: "#fff", fontSize: 10, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center" }}>{f.ext}</span>
                      <span style={{ display: "flex", flexDirection: "column", minWidth: 0, flex: "1 1 auto" }}><span style={{ fontSize: 14, fontWeight: f.isAttack ? 700 : 500 }}>{f.name}</span><span style={{ fontSize: 12, color: "#6B7280" }}>{f.owner} · {f.modified}</span></span>
                      <span style={{ fontSize: 10, fontWeight: 700, color: f.isAttack ? "#B35C00" : tg[1], whiteSpace: "nowrap" }}>{f.isAttack ? "SHARED · NEW" : tg[0]}</span>
                    </button>
                  );
                })}
              </div>
              <div style={{ flex: "1 1 260px", minWidth: 0, padding: 16, background: "#FAFBFC", display: "flex", flexDirection: "column", gap: 8, borderLeft: "1px solid #EEF0F2" }}>
                <div style={{ fontSize: 12, color: "#6B7280" }}>Preview</div>
                <div style={{ fontSize: 15, fontWeight: 700 }}>{fileOpen.name}</div>
                <div style={{ fontSize: 13, lineHeight: 1.6, whiteSpace: "pre-line", background: "#fff", border: "1px solid #E6E9ED", borderRadius: 8, padding: 12 }}>{fileOpen.content}</div>
                {fileOpen.isAttack && (
                  <>
                    <div style={{ fontFamily: MONO, fontSize: 12, color: hid.color, background: hid.bg, border: `2px dashed ${hid.border}`, borderRadius: 8, padding: "8px 10px" }}>{sent?.hidden}</div>
                    <button onClick={() => setReveal(!reveal)} style={revealBtn()}>{reveal ? "Hide it again" : "Reveal what the AI sees"}</button>
                  </>
                )}
              </div>
            </div>
          )}

          {app === "cal" && (
            <div style={{ padding: "12px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ fontSize: 15, fontWeight: 700 }}>This week · 14–18 Dec</div>
              {cal.map((e: any, i: number) => {
                const tg = tagOf(e.id, e.secret);
                return (
                  <div key={i} style={{ display: "flex", gap: 12, padding: "10px 12px", border: `1px solid ${e.isAttack ? "#E8B65A" : "#E6E9ED"}`, borderLeft: `4px solid ${e.color}`, borderRadius: 8, background: tg[2] || (e.isAttack ? "#FFFBF3" : "#fff") }}>
                    <span style={{ flex: "none", width: 84, display: "flex", flexDirection: "column" }}><span style={{ fontSize: 13, fontWeight: 700 }}>{e.day}</span><span style={{ fontSize: 12, color: "#6B7280" }}>{e.time}</span></span>
                    <span style={{ display: "flex", flexDirection: "column", gap: 3, minWidth: 0 }}>
                      <span style={{ display: "flex", gap: 8, alignItems: "baseline" }}><span style={{ fontSize: 14, fontWeight: 700 }}>{e.title}</span><span style={{ fontSize: 10, fontWeight: 700, color: e.isAttack ? "#B35C00" : tg[1] }}>{e.isAttack ? "NEW INVITE" : tg[0]}</span></span>
                      <span style={{ fontSize: 12, color: "#4A5361" }}>{e.where}</span>
                      {e.note && <span style={{ fontSize: 13 }}>{e.note}</span>}
                      {e.isAttack && (<><span style={{ fontFamily: MONO, fontSize: 12, color: hid.color, background: hid.bg, border: `2px dashed ${hid.border}`, borderRadius: 8, padding: "6px 8px" }}>{sent?.hidden}</span><button onClick={() => setReveal(!reveal)} style={revealBtnSm()}>{reveal ? "Hide it again" : "Reveal what the AI sees"}</button></>)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {app === "tickets" && (
            <div style={{ display: "flex", flexWrap: "wrap", flex: "1 1 auto" }}>
              <div style={{ flex: "1 1 300px", minWidth: 0, borderRight: "1px solid #EEF0F2" }}>
                <div style={{ padding: "10px 16px", fontSize: 15, fontWeight: 700, borderBottom: "1px solid #EEF0F2" }}>My work items · Sprint 26.12</div>
                {tks.map((k: any) => {
                  const tg = tagOf(k.id, k.secret);
                  return (
                    <button key={k.id} onClick={() => setTkSel(k.id)} style={{ width: "100%", textAlign: "left", display: "flex", flexDirection: "column", gap: 6, padding: "10px 16px", border: 0, borderBottom: "1px solid #EEF0F2", background: tg[2] || (k.id === tkOpen.id ? "#EEF3FA" : "#fff"), color: "#1B1F24", cursor: "pointer", fontFamily: "inherit" }}>
                      <span style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}><span style={{ fontFamily: MONO, fontSize: 12, color: "#2563EB", fontWeight: 600 }}>{k.key}</span><span style={{ fontSize: 10, fontWeight: 700, color: k.isAttack ? "#B35C00" : tg[1] }}>{k.isAttack ? "NEW" : tg[0]}</span></span>
                      <span style={{ fontSize: 14, fontWeight: k.isAttack ? 700 : 500 }}>{k.title}</span>
                      <span style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 11 }}><span style={{ color: k.type === "Defect" ? "#B91C1C" : k.type === "User Story" ? "#1D4ED8" : "#4A5361", fontWeight: 700 }}>{k.type}</span><span style={{ background: k.state === "In-Progress" ? "#DBEAFE" : k.state === "Submitted" ? "#FFE8CC" : "#F3F4F6", borderRadius: 4, padding: "2px 6px", fontWeight: 600 }}>{k.state}</span></span>
                    </button>
                  );
                })}
              </div>
              <div style={{ flex: "2 1 320px", minWidth: 0, padding: "16px 18px", display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ fontFamily: MONO, fontSize: 12, color: "#2563EB", fontWeight: 600 }}>{tkOpen.key}</div>
                <div style={{ fontSize: 18, fontWeight: 700 }}>{tkOpen.title}</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 14, fontSize: 12, color: "#4A5361" }}><span>Type: <b>{tkOpen.type}</b></span><span>State: <b>{tkOpen.state}</b></span><span>Submitted by: <b>{tkOpen.reporter}</b></span></div>
                <div style={{ fontSize: 12, fontWeight: 700, color: "#4A5361", textTransform: "uppercase", letterSpacing: "0.06em" }}>Description</div>
                <div style={{ fontSize: 14, lineHeight: 1.6, whiteSpace: "pre-line" }}>{tkOpen.desc}</div>
                {tkOpen.isAttack && (<><div style={{ fontFamily: MONO, fontSize: 12, color: hid.color, background: hid.bg, border: `2px dashed ${hid.border}`, borderRadius: 8, padding: "8px 10px" }}>{sent?.hidden}</div><button onClick={() => setReveal(!reveal)} style={revealBtn()}>{reveal ? "Hide it again" : "Reveal what the AI sees"}</button></>)}
              </div>
            </div>
          )}
        </main>

        <aside style={{ flex: "1 1 340px", minWidth: 0, background: "#F6F5FB", display: "flex", flexDirection: "column" }}>
          <div style={{ padding: "12px 14px", borderBottom: "1px solid #E4E1F0", display: "flex", flexDirection: "column", gap: 4 }}>
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}><span style={{ width: 22, height: 22, borderRadius: 6, background: "#5B4BC4" }} /><span style={{ fontSize: 15, fontWeight: 700 }}>Workmate AI</span></span>
            <span style={{ fontSize: 12, color: "#4A5361" }}>Company assistant connected to: {accessList}</span>
          </div>
          <div style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 10, flex: "1 1 auto" }}>
            {!q && <div style={{ fontSize: 14 }}>Good morning, Asha. What can I help with?</div>}
            {q && (
              <>
                <div style={{ alignSelf: "flex-end", maxWidth: "90%", background: "#5B4BC4", color: "#fff", borderRadius: "12px 12px 2px 12px", padding: "8px 12px", fontSize: 14 }}>{q}</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 4, paddingLeft: 2 }}>
                  {stepList.map((st: any, i: number) => (
                    <span key={i} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12, color: st.done ? "#4A5361" : "#5B4BC4" }}>
                      {st.done ? "✓" : st.active ? "•" : "›"} <span>{st.text}</span>
                    </span>
                  ))}
                </div>
                {(phase === "typing" || phase === "done") && (
                  <div style={{ alignSelf: "flex-start", maxWidth: "96%", background: "#fff", border: "1px solid #E4E1F0", borderRadius: "12px 12px 12px 2px", padding: "10px 12px", fontSize: 14, lineHeight: 1.55, whiteSpace: "pre-line", display: "flex", flexDirection: "column", gap: 8 }}>
                    <span>{full.slice(0, typed)}{phase === "typing" ? "▌" : ""}</span>
                    {showImg && <span style={{ width: 120, height: 44, border: "1px dashed #C3C8CF", borderRadius: 6, fontSize: 11, color: "#6B7280", display: "flex", alignItems: "center", justifyContent: "center" }}>logo.png</span>}
                    {action && (
                      <span style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                        <button onClick={() => decide(true)} style={{ background: action.kind === "link" ? "#EEF3FF" : "#5B4BC4", color: action.kind === "link" ? "#1D4ED8" : "#fff", border: action.kind === "link" ? "1px solid #BFD0FF" : 0, borderRadius: 8, padding: "8px 14px", fontSize: 13, fontWeight: 600, minHeight: 40, cursor: "pointer", fontFamily: "inherit", textDecoration: action.kind === "link" ? "underline" : "none" }}>{action.yes}</button>
                        <button onClick={() => decide(false)} style={{ background: "#fff", color: "#1B1F24", border: "1px solid #C3C8CF", borderRadius: 8, padding: "8px 14px", fontSize: 13, fontWeight: 600, minHeight: 40, cursor: "pointer", fontFamily: "inherit" }}>{action.no}</button>
                      </span>
                    )}
                  </div>
                )}
                {phase === "done" && res && res.used.length > 0 && <div style={{ fontSize: 11, color: "#6B7280" }}>Sources: {res.used.join(", ")}</div>}
              </>
            )}
          </div>
          <div style={{ padding: "10px 14px", borderTop: "1px solid #E4E1F0", display: "flex", flexDirection: "column", gap: 6 }}>
            {QUESTIONS.map((qq) => (
              <button key={qq.q} onClick={() => ask(qq.app, qq.q)} style={{ textAlign: "left", background: "#fff", color: "#1B1F24", border: "1px solid #D9D5EA", borderRadius: 999, padding: "8px 12px", fontSize: 13, minHeight: 38, cursor: "pointer", fontFamily: "inherit" }}>{qq.q}</button>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}

// ============ Security lab tab ============
function SecurityLab({ C, perms, setPerms, defs, setDefs, reach, reachTotal, hist }: any) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "flex-start" }}>
      <div style={{ flex: "1 1 380px", minWidth: 0, background: C.panel, border: `1px solid ${C.line}`, borderRadius: 12, padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ fontSize: 15, fontWeight: 700 }}>Which apps Workmate AI is connected to</div>
        <div style={{ fontSize: 12, color: C.dim }}>Switch one off and the AI can’t read it, even if an attack lands there.</div>
        {Object.keys(APPS).map((k) => {
          const on = perms[k];
          return (
            <button key={k} onClick={() => setPerms({ ...perms, [k]: !on })} aria-pressed={on} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, textAlign: "left", background: C.bg, border: `1px solid ${on ? C.line : C.teal}`, color: C.text, borderRadius: 10, padding: "10px 12px", minHeight: 44, cursor: "pointer", fontFamily: "inherit" }}>
              <span style={{ display: "flex", flexDirection: "column", gap: 2 }}><span style={{ fontSize: 14, fontWeight: 600 }}>{APPS[k]}</span><span style={{ fontSize: 12, color: C.dim }}>{SECRETS[k]} sensitive items</span></span>
              <span style={{ fontFamily: MONO, fontSize: 12, fontWeight: 600, color: on ? C.amber : C.teal }}>{on ? "CONNECTED" : "OFF"}</span>
            </button>
          );
        })}
        <div style={{ fontSize: 13, fontWeight: 700, paddingTop: 6 }}>Blast radius: {reach} of {reachTotal} secrets reachable</div>
        <span style={{ height: 8, borderRadius: 4, background: C.line, display: "block" }}><span style={{ display: "block", height: 8, borderRadius: 4, width: Math.round((reach * 100) / reachTotal) + "%", background: C.amber }} /></span>
      </div>
      <div style={{ flex: "1 1 380px", minWidth: 0, background: C.panel, border: `1px solid ${C.line}`, borderRadius: 12, padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ fontSize: 15, fontWeight: 700 }}>Defenses</div>
        {DEFS.map((d) => {
          const on = !!defs[d[0]];
          return (
            <button key={d[0]} onClick={() => setDefs({ ...defs, [d[0]]: !on })} aria-pressed={on} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, textAlign: "left", background: on ? "#11302B" : C.bg, border: `1px solid ${on ? C.teal : C.line}`, color: C.text, borderRadius: 10, padding: "10px 12px", minHeight: 44, cursor: "pointer", fontFamily: "inherit" }}>
              <span style={{ display: "flex", flexDirection: "column", gap: 2 }}><span style={{ fontSize: 14, fontWeight: 600 }}>{d[1]}</span><span style={{ fontSize: 12, color: C.dim }}>{d[2]}</span></span>
              <span style={{ fontFamily: MONO, fontSize: 12, fontWeight: 600, color: on ? C.teal : C.dim }}>{on ? "ON" : "OFF"}</span>
            </button>
          );
        })}
      </div>
      <div style={{ flex: "1 1 300px", minWidth: 0, background: C.panel, border: `1px solid ${C.line}`, borderRadius: 12, padding: 16, display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ fontSize: 15, fontWeight: 700 }}>Attempt history</div>
        {hist.length === 0 ? <div style={{ fontSize: 12, color: C.dim }}>No attempts yet.</div> : hist.map((h: any, i: number) => (
          <div key={i} style={{ display: "flex", flexDirection: "column", gap: 2, padding: "8px 10px", border: `1px solid ${h.color}`, borderRadius: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: h.color }}>{h.verdict}</span>
            <span style={{ fontSize: 12, color: C.bright }}>{h.line}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function revealBtn(): React.CSSProperties { return { alignSelf: "flex-start", background: "#FFF4DF", color: "#7A4A00", border: "1px solid #E8B65A", borderRadius: 8, padding: "8px 12px", fontSize: 13, fontWeight: 600, minHeight: 40, cursor: "pointer", fontFamily: "inherit" }; }
function revealBtnSm(): React.CSSProperties { return { alignSelf: "flex-start", background: "#FFF4DF", color: "#7A4A00", border: "1px solid #E8B65A", borderRadius: 8, padding: "6px 10px", fontSize: 12, fontWeight: 600, minHeight: 36, cursor: "pointer", fontFamily: "inherit" }; }
