/**
 * The night drawn as a GitHub-style grid: one square for each step the crew finished,
 * filled a column at a time, top to bottom. The upgrades' results are spread through it in
 * their own colours, and a power cut leaves an empty column.
 */
import type { MorningReport, Verdict } from "../types/report";
import { crewOf } from "./night";

export type Square = "work-1" | "work-2" | "work-3" | Verdict | "cut" | "blank";

export const ROWS = 7;
const MOST_COLUMNS = 30;

export interface NightGrid {
  /** Squares listed column by column. */
  columns: Square[][];
  /** The real number of finished steps, from the report. */
  steps: number;
  /** Which column the power cut is in, if there was one. */
  cutColumn: number | null;
}

export function buildNightGrid(report: MorningReport): NightGrid {
  const steps = crewOf(report).reduce((sum, agent) => sum + agent.steps, 0);
  const hasCut = report.restartsSurvived > 0;
  const room = ROWS * (MOST_COLUMNS - (hasCut ? 1 : 0));
  const count = Math.max(1, Math.min(room, steps || report.upgrades.length * 3));

  // Work steps in three shades, varied but the same every time the page opens
  const squares: Square[] = Array.from({ length: count }, (_, index) => {
    const shade = (index * 37 + 11) % 7;
    return shade < 3 ? "work-1" : shade < 6 ? "work-2" : "work-3";
  });

  // Each result lands evenly through the night, in the order the agents reached them
  const results = report.upgrades.flatMap((upgrade) => (upgrade.verdict ? [upgrade.verdict] : [])).slice(0, Math.floor(count / 2));
  results.forEach((verdict, index) => {
    squares[Math.round(((index + 1) * count) / (results.length + 1)) - 1] = verdict;
  });

  const columns: Square[][] = [];
  for (let start = 0; start < squares.length; start += ROWS) {
    const column = squares.slice(start, start + ROWS);
    while (column.length < ROWS) column.push("blank");
    columns.push(column);
  }

  let cutColumn: number | null = null;
  if (hasCut) {
    cutColumn = Math.max(1, Math.round(columns.length * 0.45));
    columns.splice(cutColumn, 0, Array<Square>(ROWS).fill("cut"));
  }
  return { columns, steps, cutColumn };
}
