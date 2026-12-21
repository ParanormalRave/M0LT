import { useEffect, useId } from "react";
import { motion, useReducedMotion, type Transition } from "motion/react";
import {
  MARK_VIEWBOX,
  MARK_GREEN_PATH,
  MARK_OUTLINE_CHAINS,
  MARK_OUTLINE_WIDTH,
  MARK_OUTLINE_DASH_OFFSET,
} from "./molt-logo-data";

/**
 * MoltIntro — the one-shot logo sequence.
 *
 * Phase 1  the old skin draws itself around the mark      0 → 780ms
 * Phase 2  the green M emerges (radial reveal + settle)   620 → 1140ms
 * Phase 3  the skin slips off down-right, staggered       1150 → 1830ms
 * Phase 4  still — the green M alone, perfectly static
 *
 * Plays once per mount; never loops. Remount (or use `key`) to replay.
 * prefers-reduced-motion: the full static mark, held 700ms, no motion.
 */

/** Screen-px slip converted to viewBox units (1254-unit box ≈ 300px wide). */
const SHED = [
  { x: 46, y: 50, rotate: 2.5 }, // chain a — right side / bottom-right
  { x: 42, y: 54, rotate: 3 }, //   chain b — bottom-left / inner run
  { x: 54, y: 44, rotate: 1.5 }, // chain c — middle V
] as const;

const DRAW_TRANSITION: Transition = { duration: 0.78, ease: [0.65, 0, 0.35, 1] };
const EMERGE_DELAY = 0.62;
const EMERGE_TRANSITION: Transition = {
  delay: EMERGE_DELAY,
  duration: 0.52,
  ease: [0.22, 1, 0.36, 1],
};
const SHED_START = 1.15;
const SHED_STAGGER = 0.1;
const SHED_TRANSITION: Transition = {
  duration: 0.48,
  ease: [0.4, 0, 0.2, 1],
  delay: SHED_START,
};
const TOTAL_MS = 1900;
const REDUCED_HOLD_MS = 700;

/** Centre of the green M's bounding box — the radial reveal's origin. */
const M_CENTRE = { x: 606.5, y: 596 };

export interface MoltIntroProps {
  /** Called once the sequence has finished (or, reduced motion, after the hold). */
  onFinished?: () => void;
  /**
   * Root background (any CSS colour). Default `var(--background)`.
   * Pass `"#ECE8FE"` for the v2 lavender greeting screen, or `"transparent"`
   * to let the parent surface show through — the hand-off stays seamless
   * as long as it matches the surface revealed underneath.
   */
  background?: string;
  /**
   * Root positioning. Default: fixed full-screen overlay.
   * Pass a className with `absolute inset-0` to run it inside a bounded stage.
   */
  className?: string;
}

export function MoltIntro({
  onFinished,
  background = "var(--background)",
  className,
}: MoltIntroProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const reduced = useReducedMotion();
  const chains = Object.values(MARK_OUTLINE_CHAINS);

  useEffect(() => {
    const t = window.setTimeout(
      () => onFinished?.(),
      reduced ? REDUCED_HOLD_MS : TOTAL_MS,
    );
    return () => window.clearTimeout(t);
  }, [onFinished, reduced]);

  const rootClass =
    className ?? "fixed inset-0 z-50 flex items-center justify-center";

  if (reduced) {
    // No motion: the complete static mark, held, then done.
    return (
      <div className={rootClass} style={{ background }} aria-hidden>
        <svg
          viewBox={MARK_VIEWBOX}
          style={{ width: "clamp(160px, 26vmin, 300px)", height: "auto" }}
          focusable="false"
        >
          <g
            fill="none"
            stroke="var(--skin)"
            strokeWidth={MARK_OUTLINE_WIDTH}
            strokeDashoffset={MARK_OUTLINE_DASH_OFFSET}
            strokeLinecap="round"
          >
            {chains.map((chain, i) => (
              <path key={i} d={chain.d} strokeDasharray={chain.dashArray} />
            ))}
          </g>
          <path d={MARK_GREEN_PATH} fill="var(--primary)" />
        </svg>
      </div>
    );
  }

  return (
    <div className={rootClass} style={{ background }} aria-hidden>
      <svg
        viewBox={MARK_VIEWBOX}
        style={{ width: "clamp(160px, 26vmin, 300px)", height: "auto" }}
        focusable="false"
      >
        <defs>
          {/* Phase 1: a solid stroke draws along each chain, revealing its dashes. */}
          {chains.map((chain, i) => (
            <mask
              key={i}
              id={`${uid}-draw-${i}`}
              maskUnits="userSpaceOnUse"
              x="0"
              y="0"
              width="1254"
              height="1254"
            >
              <motion.path
                d={chain.d}
                fill="none"
                stroke="#fff"
                strokeWidth={MARK_OUTLINE_WIDTH + 26}
                strokeLinecap="round"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={DRAW_TRANSITION}
              />
            </mask>
          ))}
          {/* Phase 2: radial reveal from the M's centre. */}
          <clipPath id={`${uid}-reveal`} clipPathUnits="userSpaceOnUse">
            <motion.circle
              cx={M_CENTRE.x}
              cy={M_CENTRE.y}
              initial={{ r: 0 }}
              animate={{ r: 430 }}
              transition={EMERGE_TRANSITION}
            />
          </clipPath>
        </defs>

        {/* The old skin: drawn on, then shed down-right (phase 3). */}
        {chains.map((chain, i) => (
          <motion.g
            key={i}
            mask={`url(#${uid}-draw-${i})`}
            style={{ transformBox: "view-box", transformOrigin: "627px 627px" }}
            initial={{ x: 0, y: 0, rotate: 0, opacity: 1 }}
            animate={{ ...SHED[i], opacity: 0 }}
            transition={{ ...SHED_TRANSITION, delay: SHED_START + i * SHED_STAGGER }}
          >
            <path
              d={chain.d}
              fill="none"
              stroke="var(--skin)"
              strokeWidth={MARK_OUTLINE_WIDTH}
              strokeDasharray={chain.dashArray}
              strokeDashoffset={MARK_OUTLINE_DASH_OFFSET}
              strokeLinecap="round"
            />
          </motion.g>
        ))}

        {/* Phase 2/4: the green M emerges and settles, then never moves again. */}
        <motion.g
          clipPath={`url(#${uid}-reveal)`}
          style={{ transformBox: "view-box", transformOrigin: `${M_CENTRE.x}px ${M_CENTRE.y}px` }}
          initial={{ scale: 0.94 }}
          animate={{ scale: 1 }}
          transition={{ type: "spring", stiffness: 130, damping: 17, delay: EMERGE_DELAY }}
        >
          <path d={MARK_GREEN_PATH} fill="var(--primary)" />
        </motion.g>
      </svg>
    </div>
  );
}
