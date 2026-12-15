// setup/page.tsx: the Phase 0 connection check, now a tab in the full app.

"use client";

import { Header } from "../components/Header";
import { C } from "../lib/theme";
import SetupCheck from "./setup-check";

export default function SetupPage() {
  return (
    <main style={{ maxWidth: 720, margin: "0 auto", padding: "0 20px 64px", color: C.text }}>
      <Header />
      <h1 style={{ margin: "0 0 6px", fontSize: 26, fontWeight: 700 }}>Setup check</h1>
      <p style={{ margin: "0 0 20px", fontSize: 15, color: C.dim }}>
        If all four checks are green, the frontend, the backend and the AI are connected.
      </p>
      <SetupCheck />
    </main>
  );
}
