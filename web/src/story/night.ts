/** Reads a report and decides what kind of night it was and which cards to show. */
import type { Agent, MorningReport, Upgrade, Verdict } from "../types/report";

export type NightKind =
  | "running" | "stopped" | "partial" | "quiet" | "danger" | "rough" | "saved" | "review" | "perfect" | "mixed";

export type Card =
  | { kind: "slept" }
  | { kind: "guess"; brokeCount: number }
  | { kind: "urgent"; upgrade: Upgrade }
  | { kind: "fixed"; upgrade: Upgrade }
  | { kind: "wins"; upgrades: Upgrade[] }
  /** A list of upgrades that share one result, in that result's colour. */
  | { kind: "look"; tone: Verdict; upgrades: Upgrade[] }
  | { kind: "shift" }
  | { kind: "share" };

/** More than this many of the same card gets boring, so the rest join one list. */
const MAX_SOLO_CARDS = 2;

/** Says "1 upgrade" or "3 upgrades". */
export function countOf(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

/** How the tests went. "unknown" means the report doesn't say, so the page must not guess. */
export type TestState = "pass" | "fail" | "none" | "unknown";

export function testState(upgrade: Upgrade): TestState {
  if (upgrade.testsTotal === null || upgrade.testsPassed === null) return "unknown";
  if (upgrade.testsTotal === 0) return "none";
  return upgrade.testsPassed === upgrade.testsTotal ? "pass" : "fail";
}

/** Says how the tests went, or nothing if the report doesn't say. */
export function testWords(upgrade: Upgrade): string | null {
  switch (testState(upgrade)) {
    case "pass": return `All ${upgrade.testsTotal} pass`;
    case "fail": return `${(upgrade.testsTotal ?? 0) - (upgrade.testsPassed ?? 0)} of ${upgrade.testsTotal} fail`;
    case "none": return "None ran";
    case "unknown": return null;
  }
}

/** What to do about a security hole, claiming only what the report shows. */
export function urgentAdvice(upgrade: Upgrade): string {
  if (upgrade.from === upgrade.to) return `There's no safe version of ${upgrade.name} yet. Keep an eye on it.`;
  switch (testState(upgrade)) {
    case "pass": return `The ${upgrade.name} upgrade is tested and ready. Merge it first.`;
    case "fail": return `The ${upgrade.name} upgrade breaks things, so it needs you today.`;
    default: return `Upgrade ${upgrade.name} first, and check its tests before you merge.`;
  }
}

/** Upgrades the run never got to finish. */
export function untestedCount(report: MorningReport): number {
  return report.upgrades.filter((item) => item.verdict === null).length;
}

/** The five agents people know. "system" only marks restarts, so it isn't one of the crew. */
export function crewOf(report: MorningReport): Agent[] {
  return report.agents.filter((agent) => agent.name.toLowerCase() !== "system");
}

/**
 * False when the working times are only placeholders. Until the API measures them it writes
 * one second per finished step, so the page shows steps instead of made-up times.
 */
export function hasRealTimes(crew: Agent[]): boolean {
  return crew.some((agent) => agent.ms % 1000 !== 0 || agent.ms > agent.steps * 1000);
}

/** Sorts the night into one kind. The first match wins, with the most serious first. */
export function nightKind(report: MorningReport): NightKind {
  const { outdated, safe, fixed, review, breaks, urgent } = report.totals;
  if (report.status === "failed") return "stopped";
  if (report.status === "running" || !report.finishedAt) return "running";
  if (urgent > 0) return "danger";
  if (untestedCount(report) > 0) return "partial";
  if (outdated === 0) return "quiet";
  if (breaks * 2 > outdated) return "rough";
  if (fixed > 0 && breaks === 0 && review === 0) return "saved";
  if (review * 2 > outdated) return "review";
  if (safe === outdated) return "perfect";
  return "mixed";
}

/** What the opening says before the snake is woken. */
export function shiftWords(report: MorningReport): string {
  const kind = nightKind(report);
  if (kind === "running") return "Your night shift is still on";
  return kind === "stopped" ? "Your night shift stopped early" : "Your night shift is done";
}

/** The one sentence that sums up the night. */
export function nightSentence(report: MorningReport): string {
  const { outdated, safe, fixed, review, breaks, urgent } = report.totals;
  const ready = safe + fixed;
  const tested = outdated - untestedCount(report);
  switch (nightKind(report)) {
    case "running": return `Still on shift. ${tested} of ${outdated} tested so far.`;
    case "partial": return `${tested} of ${outdated} got a result. The rest are still to do.`;
    case "stopped": return "The shift ended early. Here's what got done.";
    case "quiet": return "Nothing to shed. You're fully up to date.";
    case "danger": return `${countOf(urgent, "security hole")} first.${ready > 0 ? ` Then ${ready} ready to merge.` : ""}`;
    case "rough": return `Tough skin. ${countOf(breaks, "upgrade")} wouldn't budge.`;
    case "saved": return `${countOf(fixed, "upgrade")} broke. Tirion fixed ${fixed === 1 ? "it" : "them"} before you woke up.`;
    case "review": return `Tests pass, but ${countOf(review, "big jump")} ${review === 1 ? "needs" : "need"} a human.`;
    case "perfect": return `${outdated} tried, ${safe} passed. Merge them with your coffee.`;
    case "mixed": return `${ready} ready to merge, ${review + breaks} ${review + breaks === 1 ? "needs" : "need"} a look.`;
  }
}

/** Builds the deck. Cards with nothing to say are left out. */
export function buildCards(report: MorningReport): Card[] {
  const withVerdict = (verdict: Upgrade["verdict"]) => report.upgrades.filter((item) => item.verdict === verdict);
  const urgent = withVerdict("URGENT");
  const fixed = withVerdict("FIXED");
  const safe = withVerdict("SAFE");
  const brokeCount = report.upgrades.filter((item) => item.verdict === "BREAKS" || item.fixAttempts > 0).length;

  const cards: Card[] = [{ kind: "slept" }];
  if (report.upgrades.length > 2) cards.push({ kind: "guess", brokeCount });
  // Most serious first. Each result keeps its colour, and extras of one kind share a list card.
  const list = (tone: Verdict, upgrades: Upgrade[]) => { if (upgrades.length > 0) cards.push({ kind: "look", tone, upgrades }); };
  urgent.slice(0, MAX_SOLO_CARDS).forEach((upgrade) => cards.push({ kind: "urgent", upgrade }));
  list("URGENT", urgent.slice(MAX_SOLO_CARDS));
  list("BREAKS", withVerdict("BREAKS"));
  list("REVIEW", withVerdict("REVIEW"));
  fixed.slice(0, MAX_SOLO_CARDS).forEach((upgrade) => cards.push({ kind: "fixed", upgrade }));
  list("FIXED", fixed.slice(MAX_SOLO_CARDS));
  if (safe.length > 0) cards.push({ kind: "wins", upgrades: safe });
  if (crewOf(report).length > 0) cards.push({ kind: "shift" });
  cards.push({ kind: "share" });
  return cards;
}

/** Four answers for the guessing card, always including the right one. */
export function guessChoices(brokeCount: number, upgradeCount: number): number[] {
  const first = Math.max(0, Math.min(brokeCount - 1, upgradeCount - 3));
  return Array.from({ length: Math.min(4, upgradeCount + 1) }, (_, step) => first + step);
}

/** The few log lines around a restart, or none if the log has no restart in it. */
export function restartMoment<Line extends { event: string }>(log: Line[]): Line[] {
  const restartIndex = log.findIndex((line) => /resum|restart/i.test(line.event));
  return restartIndex === -1 ? [] : log.slice(Math.max(0, restartIndex - 1), restartIndex + 3);
}
