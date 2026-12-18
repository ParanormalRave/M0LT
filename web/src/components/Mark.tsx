/**
 * The shed-0 mark: a solid green ellipse ring with a dashed grey copy behind
 * it, offset +14/+10 (large) or +5/+4 (small) — old skin slipping off.
 * Geometry copied from docs/design/reference-screens/Main.html (large) and
 * Slept.html / Share.html (small). Single swappable component: the final
 * brand logo may replace it later; nothing else imports mark geometry.
 */

const LARGE = {
  viewBox: "0 0 170 210",
  width: 170,
  height: 210,
  rx: 58,
  ry: 78,
  cx: 80,
  cy: 100,
  solidStroke: 20,
  dashedStroke: 7,
  dashArray: "12 10",
  offset: "translate(14px,10px)",
  peelClass: "mark-peel-lg",
} as const;

const SMALL = {
  viewBox: "0 0 44 54",
  width: 44,
  height: 54,
  rx: 15,
  ry: 20,
  cx: 22,
  cy: 27,
  solidStroke: 6,
  dashedStroke: 2.5,
  dashArray: "5 4",
  offset: "translate(5px,4px)",
  peelClass: "mark-peel-sm",
} as const;

export interface MarkProps {
  /** Rendered width in px; height follows the reference aspect ratio. */
  size?: number;
  /** Peel animation (loading card only; CSS kills it under reduced motion). */
  animated?: boolean;
  className?: string;
  /** Accessible name; omit for decorative marks (rendered aria-hidden). */
  title?: string;
}

export function Mark({
  size = 170,
  animated = false,
  className,
  title,
}: MarkProps) {
  const g = size >= 100 ? LARGE : SMALL;
  const height = (size * g.height) / g.width;

  return (
    <svg
      width={size}
      height={height}
      viewBox={g.viewBox}
      className={className}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      focusable="false"
      style={{ display: "block" }}
    >
      {title ? <title>{title}</title> : null}
      <ellipse
        cx={g.cx}
        cy={g.cy}
        rx={g.rx}
        ry={g.ry}
        fill="none"
        stroke="#6B6F76"
        strokeWidth={g.dashedStroke}
        strokeDasharray={g.dashArray}
        className={animated ? g.peelClass : undefined}
        style={{ transform: g.offset }}
      />
      <ellipse
        cx={g.cx}
        cy={g.cy}
        rx={g.rx}
        ry={g.ry}
        fill="none"
        stroke="#3DDC84"
        strokeWidth={g.solidStroke}
      />
    </svg>
  );
}

export default Mark;
