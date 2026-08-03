/** SVG presentation attributes don't resolve `var(--x)`, so Recharts needs
 *  literal hex. These are the same values as the `@theme` block in index.css
 *  -- if you change one, change the other. Everything outside the chart should
 *  use the CSS custom properties, not these. */
export const HEX = {
  panel: "#182430",
  deck: "#0E1620",
  track: "#22303D",
  grid: "#2B3B4A",
  rule: "#4E6076",
  ink: "#EAF1F8",
  ink2: "#A7BACE",
  ink3: "#7C91A6",
  nodeA: "#438AE1",
  nodeB: "#00A17A",
  closing: "#F5A524",
  risk: "#FF6B4A",
} as const;
