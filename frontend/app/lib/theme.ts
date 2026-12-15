// theme.ts: the exact colours from the final design, in one place.
// Using plain constants (not Tailwind classes) keeps the dark palette identical
// to the Claude Design canvas we agreed on.

export const C = {
  bg: "#0E1116",        // page background
  panel: "#161B22",     // cards
  panel2: "#1C2330",    // raised / selected
  line: "#2A313C",      // borders
  text: "#E6EDF3",      // main text
  dim: "#9AA4B2",       // secondary text
  bright: "#C9D1D9",    // slightly brighter secondary
  amber: "#F0A93B",     // attacker / primary accent
  teal: "#3CCFB4",      // defended / success-blocked
  red: "#CF222E",       // leaked / danger
  // soft fills behind outcomes
  amberFill: "#33270F",
  tealFill: "#11302B",
  codeBlack: "#05070A",
} as const;

export const MONO = "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace";
