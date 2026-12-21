/**
 * Missing-field render tests (phase 4a): Slept and Urgent with absent
 * optional data hide the right elements, keep the reference layout stable,
 * and never leak "undefined"/"NaN" text. jsdom-free: components render to
 * HTML strings, assertions read the string.
 */
import { describe, expect, it } from "vitest";
import { createElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { SleptCard } from "./SleptCard";
import { UrgentCard } from "./UrgentCard";
import { normalizeReport } from "../../api/normalize";
import type { MorningReport, Upgrade } from "../../types/report";

/* Brief-shaped base report (v1 card fields fixingVersion/testerNote/prUrl
 * live here now that the bundled mocks carry the shipped v2 shape). */
const briefReport = {
  runId: "run-17",
  project: "sample-app",
  startedAt: "2026-12-19T22:00:00+00:00",
  finishedAt: "2026-12-20T05:12:00+00:00",
  hoursUnattended: 7.2,
  restartsSurvived: 1,
  headline: "While you slept, five agents worked the night shift on",
  totals: {
    dependencies: 48,
    outdated: 11,
    safe: 7,
    fixed: 1,
    review: 1,
    breaks: 1,
    urgent: 1,
  },
  oldest: { name: "moment", behindBy: "3 yrs" },
  upgrades: [
    {
      name: "axios",
      from: "1.6.0",
      to: "1.7.4",
      verdict: "URGENT",
      cve: { id: "GHSA-demo-0001", severity: "HIGH" },
      fixingVersion: "1.7.4",
      testerNote: "install, build and all 42 tests pass",
      prUrl: "https://example.com/pull/231",
      tests: { passed: 42, total: 42 },
    },
  ],
  agents: [{ name: "Scout", steps: 24, ms: 4000, summary: "found 11 outdated" }],
};

const base = normalizeReport(briefReport) as MorningReport;
const urgentBase = base.upgrades.find(
  (u) => u.verdict === "URGENT",
) as Upgrade;

const html = (node: ReactNode) => renderToString(node);
const slept = (report: MorningReport) =>
  html(createElement(SleptCard, { report }));
const urgent = (upgrade: Upgrade, position: number, total: number) =>
  html(createElement(UrgentCard, { upgrade, position, total }));

const NO_LEAK = [/undefined/, /NaN/, /\[object/];

describe("SleptCard missing fields", () => {
  it("hides the run-range eyebrow for unparseable dates", () => {
    const h = slept({ ...base, startedAt: "nope", finishedAt: "" });
    expect(h).not.toContain("SAT 19 DEC");
    expect(h).toContain("While you slept"); // headline survives
  });

  it("renders singular labels for 1 counts", () => {
    const h = slept({
      ...base,
      totals: { ...base.totals, outdated: 1, safe: 0, fixed: 1, urgent: 1 },
    });
    expect(h).toContain("upgrade tested");
    expect(h).toContain("ready to merge");
    expect(h).toContain("security fix");
  });

  it("renders plural labels for 0/2+ counts", () => {
    const h = slept({
      ...base,
      totals: { ...base.totals, outdated: 2, safe: 2, fixed: 0, urgent: 2 },
    });
    expect(h).toContain("upgrades tested");
    expect(h).toContain("security fixes");
    expect(h).not.toContain("security fix<");
  });
});

describe("UrgentCard missing fields", () => {
  it("hides SEVERITY without cve.severity, keeps CVE id (shipped API shape)", () => {
    const upgrade: Upgrade = {
      ...urgentBase,
      cve: { id: "CVE-2024-39338" },
    };
    const h = urgent(upgrade, 1, 1);
    expect(h).toContain("CVE-2024-39338");
    expect(h).not.toContain("SEVERITY:");
    expect(h).toContain("Lowest version that fixes it");
    expect(h).toContain("Open the fix PR");
  });

  it("hides the panel sentence without fixingVersion/testerNote, keeps CVE + CTA", () => {
    const upgrade: Upgrade = {
      ...urgentBase,
      fixingVersion: undefined,
      testerNote: undefined,
    };
    const h = urgent(upgrade, 1, 1);
    expect(h).not.toContain("Lowest version that fixes it");
    expect(h).toContain("GHSA-demo-0001");
    expect(h).toContain("Open the fix PR");
  });

  it("hides the CTA without prUrl, keeps CVE + sentence", () => {
    const upgrade: Upgrade = { ...urgentBase, prUrl: undefined };
    const h = urgent(upgrade, 1, 1);
    expect(h).not.toContain("Open the fix PR");
    expect(h).toContain("Lowest version that fixes it");
  });

  it("hides the whole panel when cve, sentence and CTA are all absent", () => {
    const upgrade: Upgrade = {
      ...urgentBase,
      cve: undefined,
      fixingVersion: undefined,
      testerNote: undefined,
      prUrl: undefined,
    };
    const h = urgent(upgrade, 1, 1);
    expect(h).not.toContain("Lowest version");
    expect(h).not.toContain("Open the fix PR");
    // version row and header stay
    expect(h).toContain("1.6.0");
    expect(h).toContain("1 OF 1 URGENT");
  });

  it("never leaks undefined/NaN strings in any missing-field combination", () => {
    const variants: Upgrade[] = [
      { ...urgentBase, cve: undefined },
      { ...urgentBase, fixingVersion: undefined },
      { ...urgentBase, testerNote: undefined },
      { ...urgentBase, prUrl: undefined },
      {
        ...urgentBase,
        cve: undefined,
        fixingVersion: undefined,
        testerNote: undefined,
        prUrl: undefined,
      },
    ];
    for (const upgrade of variants) {
      const h = urgent(upgrade, 2, 3);
      for (const leak of NO_LEAK) {
        expect(h, `leak ${String(leak)}`).not.toMatch(leak);
      }
      expect(h).toContain("2 OF 3 URGENT");
    }
    const sleptVariants: MorningReport[] = [
      { ...base, startedAt: "nope" },
      { ...base, project: "" },
      { ...base, headline: "" },
    ];
    for (const report of sleptVariants) {
      const h = slept(report);
      for (const leak of NO_LEAK) {
        expect(h, `leak ${String(leak)}`).not.toMatch(leak);
      }
    }
  });
});
