/**
 * Card list + verdict grouping (pure, unit-tested).
 *
 * Card order follows docs/design/DESIGN_SPEC.md §"The 8 screens":
 *   1 Slept → 2 Urgent → 3 Fixed → 4 Wins → 5 Review → 6 Shift → 7 Share
 * (card 0 Main is the loading screen, not part of the loaded story).
 *
 * Skipping rules (spec + phase-3 review):
 * - URGENT card: skipped when the group is empty (one card per URGENT upgrade)
 * - FIXED card:  skipped when empty (one card per FIXED upgrade)
 * - WINS card:   skipped when there are no SAFE upgrades
 * - REVIEW card: skipped when there are neither REVIEW nor BREAKS upgrades
 * - SLEPT, SHIFT, SHARE always show.
 *
 * On-screen verdict order (spec §"Data mapping"): URGENT, FIXED, SAFE,
 * REVIEW/BREAKS — inside the review card REVIEW rows come before BREAKS.
 */
import type { MorningReport, Upgrade } from "../types/report";

export type CardId =
  | "slept"
  | "urgent"
  | "fixed"
  | "wins"
  | "review"
  | "shift"
  | "share";

/** Announced/shown names for the list view and aria-live announcements. */
export const CARD_LABELS: Record<CardId, string> = {
  slept: "While you slept",
  urgent: "Urgent",
  fixed: "Tirion fixed it",
  wins: "Free wins",
  review: "Needs a look",
  shift: "The night shift",
  share: "Share card",
};

export interface UpgradeGroups {
  urgent: Upgrade[];
  fixed: Upgrade[];
  safe: Upgrade[];
  review: Upgrade[];
  breaks: Upgrade[];
}

/** Groups upgrades by verdict; within a group the report order is kept. */
export function groupUpgrades(upgrades: readonly Upgrade[]): UpgradeGroups {
  const groups: UpgradeGroups = {
    urgent: [],
    fixed: [],
    safe: [],
    review: [],
    breaks: [],
  };
  for (const upgrade of upgrades) {
    switch (upgrade.verdict) {
      case "URGENT":
        groups.urgent.push(upgrade);
        break;
      case "FIXED":
        groups.fixed.push(upgrade);
        break;
      case "SAFE":
        groups.safe.push(upgrade);
        break;
      case "REVIEW":
        groups.review.push(upgrade);
        break;
      case "BREAKS":
        groups.breaks.push(upgrade);
        break;
    }
  }
  return groups;
}

/**
 * The ordered list of cards to show for a report (empty groups removed).
 * One entry per URGENT/FIXED upgrade, one entry for each other group card.
 */
export function visibleCardIds(
  report: Pick<MorningReport, "upgrades">,
): CardId[] {
  const groups = groupUpgrades(report.upgrades);
  const ids: CardId[] = ["slept"];

  for (let i = 0; i < groups.urgent.length; i += 1) ids.push("urgent");
  for (let i = 0; i < groups.fixed.length; i += 1) ids.push("fixed");
  if (groups.safe.length > 0) ids.push("wins");
  if (groups.review.length > 0 || groups.breaks.length > 0) ids.push("review");

  ids.push("shift", "share");
  return ids;
}
