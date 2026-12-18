import type { Verdict } from "../types/report";

/**
 * One pill for every verdict — colour + text label (reference-exact: the
 * reference pills are border + coloured mono text, no icon; confirmed with
 * Gerald). Colours follow the spec's "meaning = colour" tokens.
 * REVIEW/BREAKS match docs/design/reference-screens/Review.html byte-for-byte;
 * SAFE/FIXED/URGENT use the same shape for the list view (no reference card
 * shows them in-card).
 */
const STYLES: Record<Verdict, { label: string; color: string }> = {
  URGENT: { label: "URGENT", color: "#FF5F52" },
  FIXED: { label: "FIXED", color: "#D1FADF" },
  SAFE: { label: "SAFE", color: "#3DDC84" },
  REVIEW: { label: "REVIEW", color: "#F5B54A" },
  BREAKS: { label: "BREAKS", color: "#FF8A80" },
};

export interface VerdictPillProps {
  verdict: Verdict;
  className?: string;
}

export function VerdictPill({ verdict, className }: VerdictPillProps) {
  const style = STYLES[verdict];
  return (
    <span
      className={className}
      style={{
        fontFamily: "'JetBrains Mono', monospace",
        fontSize: "11px",
        letterSpacing: "1px",
        color: style.color,
        border: `1px solid ${style.color}`,
        borderRadius: "999px",
        padding: "5px 10px",
        whiteSpace: "nowrap",
      }}
    >
      {style.label}
    </span>
  );
}

export default VerdictPill;
