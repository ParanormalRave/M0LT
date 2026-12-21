/**
 * Colours for each result and each card. A colour always means the same thing:
 * red urgent, orange breaks, yellow needs a look, blue fixed, green safe.
 * Cards that aren't about one result stay a calm dark blue, so colour only shows up when it means something.
 * Every pair passes WCAG AA contrast for normal text.
 */
import type { MorningReport, Verdict } from "../types/report";
import { untestedCount, type Card } from "./night";

export interface Colours { paper: string; ink: string }

export const verdictLooks: Record<Verdict, Colours & { word: string; meaning: string }> = {
  URGENT: { word: "urgent", meaning: "security hole", paper: "#D21F3C", ink: "#FFFFFF" },
  BREAKS: { word: "broken", meaning: "couldn't be fixed", paper: "#FF7A1A", ink: "#1E0B00" },
  REVIEW: { word: "to review", meaning: "needs a look", paper: "#FFD23F", ink: "#1D1600" },
  FIXED: { word: "fixed", meaning: "fixed by Tirion", paper: "#1F5FE0", ink: "#FFFFFF" },
  SAFE: { word: "safe", meaning: "safe to merge", paper: "#22C55E", ink: "#04230F" },
};

/** The calm cards: the night, the guess, the crew and the summary. */
export const calmColours = {
  slept: { paper: "#0F1533", ink: "#F2F4FF" },
  guess: { paper: "#1A2161", ink: "#F2F4FF" },
  shift: { paper: "#131A3D", ink: "#F2F4FF" },
  share: { paper: "#0F1533", ink: "#F2F4FF" },
  message: { paper: "#0F1533", ink: "#F2F4FF" },
} satisfies Record<string, Colours>;

/** Upgrades that never got a result. */
export const untestedLook = { word: "not tested", meaning: "not tested yet", paper: "#B7BEDB", ink: "#0F1533" };

/** The colours of one card. */
export function coloursOfCard(card: Card | { kind: "message" }): Colours {
  switch (card.kind) {
    case "urgent": return verdictLooks.URGENT;
    case "fixed": return verdictLooks.FIXED;
    case "wins": return verdictLooks.SAFE;
    case "look": return verdictLooks[card.tone];
    default: return calmColours[card.kind];
  }
}

/** Most serious first, so the summary reads like the report. */
export const verdictOrder: Verdict[] = ["URGENT", "BREAKS", "REVIEW", "FIXED", "SAFE"];

/** The coloured bands that sum up a night, used for the colour key, the last card and the picture. */
export function resultBands(report: MorningReport): (Colours & { count: number; word: string; meaning: string })[] {
  const bands = verdictOrder.map((verdict) => ({
    count: report.upgrades.filter((item) => item.verdict === verdict).length, ...verdictLooks[verdict],
  }));
  return [...bands, { count: untestedCount(report), ...untestedLook }].filter(({ count }) => count > 0);
}
