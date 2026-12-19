import type { ReactNode } from "react";

/**
 * Reference header row shared by every card screen: "M0LT · MORNING REPORT"
 * left, the per-card pill right. The pill content/style is the card's own
 * (reference markup); it renders as a span — interactive shell actions
 * (pause/skip/list) live in the floating chrome, below this row.
 */
export function CardHeader({ pill }: { pill: ReactNode }) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        marginTop: "16px",
        fontFamily: "'JetBrains Mono', monospace",
        fontSize: "11px",
        letterSpacing: "1.5px",
      }}
    >
      <span style={{ fontWeight: 500 }}>M0LT · MORNING REPORT</span>
      {pill}
    </div>
  );
}
