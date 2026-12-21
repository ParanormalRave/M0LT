import type { CSSProperties } from "react";

/**
 * Story progress — row of pill dashes (design v2 frames 06-13): pointed-end
 * segments, gap 5px, height 10px (13px at >=900px, via .m0lt-progress-seg).
 * Done segments are solid card ink; the
 * current segment fills left → right over `durationMs` (frozen when paused);
 * upcoming segments are ink at 22% opacity. Under prefers-reduced-motion
 * the fill is instant (CSS in styles.css).
 */
export interface ProgressBarProps {
  /** Number of visible segments (one per card). */
  count: number;
  /** Index of the current card. */
  index: number;
  /** Card ink colour (hex) for done/current segments. */
  ink?: string;
  /** Fill duration for the current segment (matches auto-advance). */
  durationMs?: number;
  /** Freeze the fill (hold/pause/tab hidden/reduced motion). */
  paused?: boolean;
  className?: string;
  style?: CSSProperties;
}

const SEGMENT_CLIP =
  "polygon(4px 0, calc(100% - 4px) 0, 100% 50%, calc(100% - 4px) 100%, 4px 100%, 0 50%)";

export function ProgressBar({
  count,
  index,
  ink = "#F2F2F0",
  durationMs = 5000,
  paused = false,
  className,
  style,
}: ProgressBarProps) {
  const total = Math.max(0, count);
  const current = total === 0 ? 0 : Math.min(Math.max(0, index), total - 1);

  return (
    <div
      className={className}
      style={{ display: "flex", gap: "5px", ...style }}
      role="progressbar"
      aria-label={`Card ${current + 1} of ${total}`}
      aria-valuemin={1}
      aria-valuemax={Math.max(total, 1)}
      aria-valuenow={current + 1}
    >
      {Array.from({ length: total }, (_, i) => {
        const state =
          i < current ? "done" : i === current ? "current" : "todo";
        return (
          <div
            key={i}
            className="m0lt-progress-seg"
            style={{
              flexGrow: 1,
              position: "relative",
              clipPath: SEGMENT_CLIP,
            }}
          >
            <span
              style={{
                position: "absolute",
                inset: 0,
                background: ink,
                opacity: state === "done" ? 1 : 0.22,
              }}
            />
            {state === "current" ? (
              <span
                className="m0lt-progress-fill"
                style={{
                  background: ink,
                  animationDuration: `${durationMs}ms`,
                  animationPlayState: paused ? "paused" : "running",
                }}
              />
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

export default ProgressBar;
