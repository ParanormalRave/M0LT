import type { CSSProperties } from "react";

/**
 * Story progress bar — segments per visible card, reference-exact:
 * gap 4px, segment height 3px, radius 2px (docs/design/reference-screens/*).
 * Sizes: references use 3px segments + a 4px gap everywhere.
 *
 * Palette depends on the card background (the reference's own values):
 * - "dark"  charcoal cards (#14161A): done #F2F2F0, todo #3A3C41
 * - "color" red/green/amber/light cards: done #14161A, todo rgba(20,22,26,.25)
 * - "deep"  deep-green card (#15803D): done #F7F7F5, todo rgba(247,247,245,.3)
 *
 * Segments before the current one are full; the current segment fills from
 * left over `durationMs` (paused when the story is paused); later segments
 * are empty. Under prefers-reduced-motion the fill is instant (CSS).
 */
export type ProgressTheme = "dark" | "color" | "deep";

const COLOURS: Record<ProgressTheme, { done: string; todo: string }> = {
  dark: { done: "#F2F2F0", todo: "#3A3C41" },
  color: { done: "#14161A", todo: "rgba(20,22,26,0.25)" },
  deep: { done: "#F7F7F5", todo: "rgba(247,247,245,0.3)" },
};

export interface ProgressBarProps {
  /** Number of visible segments (one per card). */
  count: number;
  /** Index of the current card. */
  index: number;
  /** Card-background palette. */
  theme?: ProgressTheme;
  /** Fill duration for the current segment (matches auto-advance). */
  durationMs?: number;
  /** Freeze the fill (hold/pause/tab hidden/reduced motion). */
  paused?: boolean;
  className?: string;
  style?: CSSProperties;
}

export function ProgressBar({
  count,
  index,
  theme = "dark",
  durationMs = 5000,
  paused = false,
  className,
  style,
}: ProgressBarProps) {
  const palette = COLOURS[theme];
  const total = Math.max(0, count);
  const current = total === 0 ? 0 : Math.min(Math.max(0, index), total - 1);

  return (
    <div
      className={className}
      style={{ display: "flex", gap: "4px", ...style }}
      role="progressbar"
      aria-label={`Card ${current + 1} of ${total}`}
      aria-valuemin={1}
      aria-valuemax={Math.max(total, 1)}
      aria-valuenow={current + 1}
    >
      {Array.from({ length: total }, (_, i) => {
        const state = i < current ? "done" : i === current ? "current" : "todo";
        return (
          <div
            key={i}
            style={{
              flexGrow: 1,
              height: "3px",
              borderRadius: "2px",
              background: state === "done" ? palette.done : palette.todo,
              position: "relative",
              overflow: "hidden",
            }}
          >
            {state === "current" ? (
              <span
                className="m0lt-progress-fill"
                style={{
                  background: palette.done,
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
