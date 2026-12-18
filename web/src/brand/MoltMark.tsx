import {
  MARK_VIEWBOX,
  MARK_GREEN_PATH,
  MARK_OUTLINE_CHAINS,
  MARK_OUTLINE_WIDTH,
  MARK_OUTLINE_DASH_OFFSET,
} from "./molt-logo-data";

export interface MoltMarkProps {
  /** The old-skin outline. Off = the intro's shed end state (green M alone). */
  showOutline?: boolean;
  /** Accessible name; omit for decorative marks (aria-hidden). */
  title?: string;
  className?: string;
}

/**
 * The approved M0LT mark as static SVG, traced from "Green Molting M Logo.png".
 * Colours come from the theme (--primary, --skin); geometry never changes.
 */
export function MoltMark({ showOutline = true, title, className }: MoltMarkProps) {
  return (
    <svg
      viewBox={MARK_VIEWBOX}
      className={className}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      {title ? <title>{title}</title> : null}
      {showOutline ? (
        <g
          fill="none"
          stroke="var(--skin)"
          strokeWidth={MARK_OUTLINE_WIDTH}
          strokeDashoffset={MARK_OUTLINE_DASH_OFFSET}
          strokeLinecap="round"
        >
          {Object.values(MARK_OUTLINE_CHAINS).map((chain, i) => (
            <path key={i} d={chain.d} strokeDasharray={chain.dashArray} />
          ))}
        </g>
      ) : null}
      <path d={MARK_GREEN_PATH} fill="var(--primary)" />
    </svg>
  );
}
