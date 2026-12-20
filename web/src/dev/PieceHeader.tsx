import type { CSSProperties } from "react";

/** Shared header row for the dev piece benches (see PiecesView). Dev-only. */
export function PieceHeader({
  right,
  border,
  pillHref,
}: {
  right: string;
  border?: string;
  pillHref?: string;
}) {
  const pillStyle: CSSProperties = {
    border: `1px solid ${border ?? "currentColor"}`,
    borderRadius: "999px",
    padding: "8px 12px",
  };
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
      <span style={{ fontWeight: 500 }}>M0LT &middot; MORNING REPORT</span>
      {pillHref ? (
        <a
          href={pillHref}
          style={{ ...pillStyle, color: "inherit", textDecoration: "none" }}
        >
          {right}
        </a>
      ) : (
        <span style={pillStyle}>{right}</span>
      )}
    </div>
  );
}
