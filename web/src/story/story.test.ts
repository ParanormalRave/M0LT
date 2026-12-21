import { buildNightGrid } from "./nightGrid";
import { reportMarkdown } from "./download";
import { describe, expect, it } from "vitest";
import { sampleNights } from "../mocks/sampleNights";
import { buildCards, crewOf, guessChoices, hasRealTimes, nightKind, nightSentence, restartMoment, testState } from "./night";
import { ageInWords, clockTime, isMajorJump, ownerName, shortDate, timeAlone, workTime } from "./format";
import { resultBands } from "./verdicts";
import { readRunId } from "../api/report";

const kindsOf = (name: keyof typeof sampleNights) => buildCards(sampleNights[name].report).map((card) => card.kind);

describe("the welcome", () => {
  it("finds the GitHub name in the project", () => {
    expect(ownerName("ParanormalRave/sample-node-app")).toBe("ParanormalRave");
    expect(ownerName("https://github.com/ParanormalRave/sample-node-app")).toBe("ParanormalRave");
    expect(ownerName("sample-node-app")).toBeNull();
  });
});

describe("what kind of night it was", () => {
  it("puts each sample in its own category", () => {
    expect(nightKind(sampleNights.mixed.report)).toBe("danger");
    expect(nightKind(sampleNights.perfect.report)).toBe("perfect");
    expect(nightKind(sampleNights.saved.report)).toBe("saved");
    expect(nightKind(sampleNights.rough.report)).toBe("rough");
    expect(nightKind(sampleNights.quiet.report)).toBe("quiet");
    expect(nightKind(sampleNights.running.report)).toBe("running");
    expect(nightKind(sampleNights.stopped.report)).toBe("stopped");
    expect(nightKind(sampleNights.review.report)).toBe("review");
  });
  it("uses the right singular and plural", () => {
    expect(nightSentence(sampleNights.mixed.report)).toBe("1 security hole first. Then 8 ready to merge.");
    expect(nightSentence(sampleNights.saved.report)).toBe("2 upgrades broke. Tirion fixed them before you woke up.");
  });
});

describe("reports with gaps in them", () => {
  const built = sampleNights.built.report;
  it("never turns a missing test result into a claim", () => {
    expect(built.upgrades.map(testState)).toEqual(built.upgrades.map(() => "unknown"));
    expect(testState(sampleNights.example.report.upgrades[0])).toBe("pass");
  });
  it("leaves system out of the crew and spots placeholder times", () => {
    expect(crewOf(built).map((agent) => agent.name)).not.toContain("system");
    expect(hasRealTimes(crewOf(built))).toBe(false);
    expect(hasRealTimes(crewOf(sampleNights.example.report))).toBe(true);
  });
  it("counts upgrades that never got a result", () => {
    expect(resultBands(built).at(-1)).toMatchObject({ count: 1, word: "not tested" });
  });
  it("shows short runs in minutes", () => {
    expect(timeAlone(built.hoursUnattended, built.startedAt, built.finishedAt)).toEqual({ amount: 24, unit: "minutes" });
    expect(timeAlone(6.2, "", null)).toEqual({ amount: 6.2, unit: "hours" });
  });
});

describe("the deck", () => {
  it("builds cards and a sentence for every kind of night", () => {
    for (const { report } of Object.values(sampleNights)) {
      expect(buildCards(report)[0].kind).toBe("slept");
      expect(buildCards(report).at(-1)?.kind).toBe("share");
      expect(nightSentence(report)).not.toMatch(/undefined|NaN|null/);
    }
  });
  it("shows security first, then fixes, wins and the rest", () => {
    expect(kindsOf("mixed")).toEqual(["slept", "guess", "urgent", "look", "look", "fixed", "wins", "shift", "share"]);
  });
  it("skips cards with nothing to say", () => {
    expect(kindsOf("perfect")).toEqual(["slept", "guess", "wins", "shift", "share"]);
    expect(kindsOf("quiet")).toEqual(["slept", "shift", "share"]);
  });
  it("always offers the right answer when guessing", () => {
    for (const [broke, total] of [[0, 7], [2, 11], [5, 5], [3, 3]]) {
      const choices = guessChoices(broke, total);
      expect(choices).toContain(broke);
      expect(Math.max(...choices)).toBeLessThanOrEqual(total);
    }
  });
  it("finds the restart in the log, or nothing", () => {
    expect(restartMoment(sampleNights.mixed.log)).toHaveLength(4);
    expect(restartMoment([{ event: "started" }])).toEqual([]);
  });
});

describe("words for values", () => {
  it("formats times, ages and jumps", () => {
    expect(workTime(45_000)).toBe("45s");
    expect(workTime(18_200_000)).toBe("5h 3m");
    expect(ageInWords(2190)).toBe("6 years");
    expect(isMajorJump("14.2.3", "15.1.0")).toBe(true);
    expect(shortDate("2026-12-19T01:00:00+01:00", "Africa/Lagos")).toBe("Sat 19 Dec");
    expect(clockTime("2026-12-19T01:00:00+01:00", "Africa/Lagos")).toBe("01:00");
  });
  it("reads the run from the link", () => {
    expect(readRunId("/r/run-17")).toBe("run-17");
    expect(readRunId("/")).toBe("latest");
  });
});

describe("the night grid", () => {
  it("has one square per finished step, a gap for each power cut, and every result", () => {
    const { report } = sampleNights.example;
    const grid = buildNightGrid(report);
    const squares = grid.columns.flat();
    expect(grid.steps).toBe(58);
    expect(squares.filter((square) => square.startsWith("work") || /^[A-Z]/.test(square)).length).toBe(58);
    expect(grid.cutColumn).not.toBeNull();
    for (const verdict of ["URGENT", "FIXED", "SAFE", "REVIEW", "BREAKS"]) expect(squares).toContain(verdict);
    expect(grid.columns.every((column) => column.length === 7)).toBe(true);
  });
});

describe("the full report", () => {
  it("lists every upgrade and leaves out what the report doesn't record", () => {
    for (const { report } of Object.values(sampleNights)) {
      const text = reportMarkdown(report, "https://example.com/r/1");
      for (const upgrade of report.upgrades) expect(text).toContain(upgrade.name);
      expect(text).not.toMatch(/undefined|NaN|null/);
      expect(text).not.toMatch(/\n{3,}/);
    }
  });
});
