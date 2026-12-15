// ui.tsx: small styled building blocks used across the app, in the design's
// dark palette. Plain components, no library, so the look stays exactly as agreed.

"use client";

import type { CSSProperties, ReactNode } from "react";

import { C, MONO } from "../lib/theme";

export function Card({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <section style={{ background: C.panel, border: `1px solid ${C.line}`, borderRadius: 12, padding: 18, ...style }}>
      {children}
    </section>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <h2 style={{ margin: 0, fontSize: 13, textTransform: "uppercase", letterSpacing: "0.08em", color: C.dim, fontWeight: 600 }}>
      {children}
    </h2>
  );
}

export function Mono({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return <span style={{ fontFamily: MONO, ...style }}>{children}</span>;
}

export function Pill({ children, color = C.dim, bg = "transparent" }: { children: ReactNode; color?: string; bg?: string }) {
  return (
    <span style={{ fontFamily: MONO, fontSize: 11, fontWeight: 600, color, background: bg, border: `1px solid ${C.line}`, borderRadius: 999, padding: "3px 9px" }}>
      {children}
    </span>
  );
}

export function Button({
  children, onClick, kind = "ghost", disabled, pressed, style,
}: {
  children: ReactNode; onClick?: () => void; kind?: "primary" | "ghost" | "danger"; disabled?: boolean; pressed?: boolean; style?: CSSProperties;
}) {
  const bg = kind === "primary" ? C.amber : kind === "danger" ? C.red : pressed ? C.panel2 : "transparent";
  const color = kind === "primary" ? C.bg : C.text;
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-pressed={pressed}
      style={{
        background: bg, color, border: `1px solid ${kind === "primary" ? C.amber : C.line}`,
        borderRadius: 8, padding: "10px 15px", fontSize: 14, fontWeight: 600, minHeight: 44,
        cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? 0.4 : 1, fontFamily: "inherit", ...style,
      }}
    >
      {children}
    </button>
  );
}

// A faithful little window frame used for the victim/attacker screens.
export function Screen({ title, right, children, tone = "neutral" }: { title: string; right?: ReactNode; children: ReactNode; tone?: "neutral" | "leak" | "safe" }) {
  const border = tone === "leak" ? C.amber : tone === "safe" ? C.teal : C.line;
  return (
    <div style={{ background: C.codeBlack, border: `1px solid ${border}`, borderRadius: 10, overflow: "hidden" }}>
      <div style={{ padding: "9px 12px", background: C.panel2, fontSize: 13, fontWeight: 600, display: "flex", justifyContent: "space-between", gap: 8 }}>
        <span>{title}</span>
        {right}
      </div>
      <div style={{ padding: "12px 14px" }}>{children}</div>
    </div>
  );
}
