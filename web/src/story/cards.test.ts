import { describe, expect, it } from "vitest";
import { CARD_LABELS, groupUpgrades, visibleCardIds, type CardId } from "./cards";
import type { MorningReport, Upgrade, Verdict } from "../types/report";
import mockReport from "../mocks/mock-report.json";
import mockAllSafe from "../mocks/mock-all-safe.json";
import mockBadNight from "../mocks/mock-bad-night.json";

const report = mockReport as unknown as MorningReport;
const allSafe = mockAllSafe as unknown as MorningReport;
const badNight = mockBadNight as unknown as MorningReport;

function upgrade(verdict: Verdict, name: string): Upgrade {
  return { name, from: "1.0.0", to: "2.0.0", verdict };
}

describe("visibleCardIds — card skipping per mock", () => {
  it("default mock: every group present, spec order", () => {
    expect(visibleCardIds(report)).toEqual([
      "slept",
      "urgent",
      "fixed",
      "wins",
      "review",
      "shift",
      "share",
    ]);
  });

  it("all-safe mock: skips urgent, fixed and review cards", () => {
    expect(visibleCardIds(allSafe)).toEqual([
      "slept",
      "wins",
      "shift",
      "share",
    ]);
  });

  it("bad-night mock: one card per urgent/fixed upgrade, wins present (one safe)", () => {
    expect(visibleCardIds(badNight)).toEqual([
      "slept",
      "urgent",
      "urgent",
      "urgent",
      "fixed",
      "wins",
      "review",
      "shift",
      "share",
    ]);
  });

  it("always keeps slept, shift and share", () => {
    const empty = { upgrades: [] } as unknown as MorningReport;
    expect(visibleCardIds(empty)).toEqual(["slept", "shift", "share"]);
  });

  it("review card appears when only BREAKS exist (and vice versa)", () => {
    expect(
      visibleCardIds({ upgrades: [upgrade("BREAKS", "webpack")] }),
    ).toContain("review");
    expect(
      visibleCardIds({ upgrades: [upgrade("REVIEW", "next")] }),
    ).toContain("review");
    expect(
      visibleCardIds({ upgrades: [upgrade("SAFE", "zod"), upgrade("BREAKS", "gulp")] }),
    ).toEqual(["slept", "wins", "review", "shift", "share"]);
  });

  it("every id has a label", () => {
    const ids: CardId[] = visibleCardIds(report);
    for (const id of ids) expect(CARD_LABELS[id]).toBeTruthy();
  });
});

describe("groupUpgrades — verdict grouping and ordering", () => {
  it("groups the default mock by verdict", () => {
    const groups = groupUpgrades(report.upgrades);
    expect(groups.urgent.map((u) => u.name)).toEqual(["axios"]);
    expect(groups.fixed.map((u) => u.name)).toEqual(["express"]);
    expect(groups.safe).toHaveLength(1);
    expect(groups.review.map((u) => u.name)).toEqual(["zod"]);
    expect(groups.breaks.map((u) => u.name)).toEqual(["mongoose"]);
  });

  it("keeps report order inside a group, whatever the input order", () => {
    const groups = groupUpgrades([
      upgrade("BREAKS", "gulp"),
      upgrade("URGENT", "axios"),
      upgrade("REVIEW", "next"),
      upgrade("URGENT", "lodash"),
      upgrade("BREAKS", "webpack"),
      upgrade("REVIEW", "eslint"),
    ]);
    expect(groups.urgent.map((u) => u.name)).toEqual(["axios", "lodash"]);
    expect(groups.review.map((u) => u.name)).toEqual(["next", "eslint"]);
    expect(groups.breaks.map((u) => u.name)).toEqual(["gulp", "webpack"]);
    expect(groups.safe).toEqual([]);
  });

  it("screen order is URGENT → FIXED → SAFE → REVIEW/BREAKS", () => {
    const ids = visibleCardIds({
      upgrades: [
        upgrade("BREAKS", "gulp"),
        upgrade("SAFE", "zod"),
        upgrade("REVIEW", "next"),
        upgrade("FIXED", "jest"),
        upgrade("URGENT", "axios"),
      ],
    });
    expect(ids).toEqual([
      "slept",
      "urgent",
      "fixed",
      "wins",
      "review",
      "shift",
      "share",
    ]);
  });
});
