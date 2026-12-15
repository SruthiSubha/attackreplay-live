// Header.tsx: a minimal header for the utility pages (Experiments / Replays /
// Setup). The two main boards — Incidents and the Attack Lab — carry their own
// design headers; this keeps the utilities reachable without the big nav bar.

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const C = { line: "#2A313C", text: "#E6EDF3", dim: "#9AA4B2", amber: "#F0A93B" };
const MONO = "'JetBrains Mono', ui-monospace, monospace";

const UTILS = [
  { href: "/experiments", label: "Experiments" },
  { href: "/replays", label: "Replays" },
  { href: "/setup", label: "Setup check" },
];

export function Header() {
  const path = usePathname();
  return (
    <header style={{ borderBottom: `1px solid ${C.line}`, padding: "16px 0", marginBottom: 20, display: "flex", flexWrap: "wrap", gap: 16, alignItems: "center", justifyContent: "space-between" }}>
      <Link href="/" style={{ display: "flex", alignItems: "center", gap: 10, textDecoration: "none", color: C.text }}>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={C.amber} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><polygon points="5 3 19 12 5 21 5 3" /></svg>
        <span style={{ fontSize: 18, fontWeight: 700 }}>AttackReplay</span>
        <span style={{ fontFamily: MONO, fontSize: 11, color: C.dim, border: `1px solid ${C.line}`, borderRadius: 6, padding: "3px 7px" }}>AI attack lab</span>
      </Link>
      <nav style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        <Link href="/" style={linkStyle(false)}>Incidents</Link>
        <Link href="/lab" style={linkStyle(false)}>Attack Lab</Link>
        <span style={{ color: C.line }}>·</span>
        {UTILS.map((t) => (
          <Link key={t.href} href={t.href} style={linkStyle(path.startsWith(t.href))}>{t.label}</Link>
        ))}
      </nav>
    </header>
  );
}

function linkStyle(active: boolean): React.CSSProperties {
  return {
    fontSize: 13, textDecoration: "none", padding: "7px 12px", borderRadius: 8,
    color: active ? "#0E1116" : C.text, background: active ? C.amber : "transparent",
    border: `1px solid ${active ? C.amber : C.line}`,
  };
}
