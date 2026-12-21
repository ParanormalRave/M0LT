/**
 * Adapter tests (phase 4): both wire shapes normalize to ONE internal
 * MorningReport; the oldest formatter matches the reference wording; garbage
 * is rejected without throwing and optional values drop without inventing.
 */
import { describe, expect, it } from "vitest";
import { formatBehindBy, normalizeReport, normalizeRunLog } from "./normalize";
import { isMorningReport } from "./report";
import brief from "../mocks/mock-report.json";
import allSafe from "../mocks/mock-all-safe.json";
import badNight from "../mocks/mock-bad-night.json";
import shipped from "../../../src/api/mock-report.json";

/* The log fixture Rave's server ships inline (src/api/server.ts lines 29-40):
 * started/completed/failed events — the drift the adapter must map. */
const shippedLog = [
  { id: 1, at: "2026-12-19T01:00:00+01:00", agent: "Scout", event: "started", key: "scout_start", detail: "Scanning manifest" },
  { id: 2, at: "2026-12-19T01:00:05+01:00", agent: "Scout", event: "completed", key: "scout_done", detail: "Found 5 outdated packages" },
  { id: 8, at: "2026-12-19T01:10:00+01:00", agent: "Tester", event: "failed", key: "tester_failed", detail: "express upgrade broke 2 tests" },
  { id: 9, at: "2026-12-19T01:11:00+01:00", agent: "Fixer", event: "deployed", key: "fixer_done", detail: "unknown wire event" },
  { id: 10, at: "2026-12-19T01:15:00+01:00", agent: "Fixer", event: "start", key: "fixer_start", detail: "contract event passes through" },
];

describe("normalizeReport — brief shape passes through unchanged", () => {
  it("deep-equals the bundled brief mock (identity)", () => {
    expect(normalizeReport(brief)).toEqual(brief);
  });

  it("deep-equals the other bundled mocks", () => {
    expect(normalizeReport(allSafe)).toEqual(allSafe);
    expect(normalizeReport(badNight)).toEqual(badNight);
  });

  it("the guard accepts the brief shape", () => {
    expect(isMorningReport(brief)).toBe(true);
  });
});

describe("normalizeReport — shipped wire shape", () => {
  const report = normalizeReport(shipped);

  it("accepts the shipped payload (guard + normalizer)", () => {
    expect(report).toBeDefined();
    expect(isMorningReport(shipped)).toBe(true);
  });

  it("cve: shipped object {id,severity,fixedIn} passes through whole", () => {
    expect(report?.upgrades[0].cve).toEqual({
      id: "CVE-2024-39338",
      severity: "HIGH",
      fixedIn: "1.7.9",
    });
  });

  it("fix: 'PASSED' lowercases; null branch/sonarGate drops the fix panel", () => {
    const fixed = report?.upgrades.find((u) => u.verdict === "FIXED");
    expect(fixed?.fix?.sonarGate).toBe("passed");
    // shipped sizing (2026-12): linesAdded/linesRemoved/compareUrl, no filesChanged
    expect(fixed?.fix?.linesAdded).toBe(12);
    expect(fixed?.fix?.linesRemoved).toBe(8);
    expect(fixed?.fix?.compareUrl).toContain("/compare/main...m0lt/fix-express-4.21.2");
    expect(fixed?.fix).not.toHaveProperty("filesChanged");
    const breaks = report?.upgrades.find((u) => u.verdict === "BREAKS");
    expect(breaks?.fix).toBeUndefined();
    expect(breaks).toBeDefined(); // the upgrade itself still loads
  });

  it("flat shipped counts pass through: testsPassed/testsTotal/fixAttempts number", () => {
    const urgent = report?.upgrades[0];
    expect(urgent?.testsPassed).toBe(42);
    expect(urgent?.testsTotal).toBe(42);
    expect(urgent?.fixAttempts).toBe(0);
    const breaks = report?.upgrades.find((u) => u.verdict === "BREAKS");
    expect(breaks?.testsPassed).toBe(6);
    expect(breaks?.testsTotal).toBe(15);
    expect(breaks?.fixAttempts).toBe(2);
  });

  it("agents: role kept as its own field, ms passes through, summary absent", () => {
    const agent = report?.agents[0];
    // shipped wire (2026-12): {name, role, steps, ms} — ms now sent per agent
    expect(typeof agent?.role).toBe("string");
    expect(agent?.role?.length ?? 0).toBeGreaterThan(0);
    expect(agent?.ms).toBe(45000);
    expect(agent).not.toHaveProperty("summary");
  });

  it("oldest: {version, ageDays: 2190} → '6 yrs'", () => {
    expect(report?.oldest).toEqual({ name: "moment", behindBy: "6 yrs" });
  });

  it("drops the shipped payload's absent PROPOSED extras without failing", () => {
    expect(report?.channel).toBeUndefined();
    expect(report?.prListUrl).toBeUndefined();
  });
});

describe("normalizeRunLog — event mapping", () => {
  it("started/completed/failed → start/done/error; unknown → other", () => {
    const lines = normalizeRunLog(shippedLog);
    expect(lines?.map((l) => l.event)).toEqual([
      "start",
      "done",
      "error",
      "other",
      "start",
    ]);
    // details/keys pass through untouched
    expect(lines?.[0].detail).toBe("Scanning manifest");
  });

  it("accepts bare arrays and {lines} wrappers", () => {
    expect(normalizeRunLog(shippedLog)?.length).toBe(5);
    expect(normalizeRunLog({ lines: shippedLog })?.length).toBe(5);
  });

  it("rejects garbage without throwing", () => {
    expect(normalizeRunLog(null)).toBeUndefined();
    expect(normalizeRunLog({ lines: "nope" })).toBeUndefined();
    expect(
      normalizeRunLog([{ id: "x", at: "now", agent: "a", event: "start" }]),
    ).toBeUndefined();
  });
});

describe("formatBehindBy — reference wording", () => {
  it("days under a month, months under a year, whole years from 1 up", () => {
    expect(formatBehindBy(29)).toBe("29 days");
    expect(formatBehindBy(31)).toBe("1 mo");
    expect(formatBehindBy(364)).toBe("12 mos");
    expect(formatBehindBy(365)).toBe("1 yr");
    expect(formatBehindBy(730)).toBe("2 yrs");
    expect(formatBehindBy(2190)).toBe("6 yrs"); // Share.html: "3 YRS" style
  });

  it("never returns NaN or a negative", () => {
    expect(formatBehindBy(0)).toBe("0 days");
    expect(formatBehindBy(1)).toBe("1 day");
  });
});

describe("equivalent inputs → identical output", () => {
  it("brief form and shipped form of the same report normalize identically", () => {
    const base = brief as unknown as Record<string, unknown>;
    const upgrades = base.upgrades as Record<string, unknown>[];

    // Same report expressed in shipped wire form.
    const shippedForm = {
      ...base,
      channel: undefined,
      postedAt: undefined,
      prListUrl: undefined,
      oldest: { name: "moment", version: "2.24.0", ageDays: 1095 },
      upgrades: upgrades.map((u) => ({
        ...u,
        cve: u.cve ? (u.cve as { id: string }).id : null,
        fix: u.fix
          ? {
              ...(u.fix as Record<string, unknown>),
              sonarGate: String(
                (u.fix as { sonarGate: string }).sonarGate,
              ).toUpperCase(),
            }
          : undefined,
      })),
      agents: (base.agents as Record<string, unknown>[]).map((a) => ({
        name: a.name,
        role: a.role ?? "worker",
        steps: a.steps,
      })),
    };

    const fromBrief = normalizeReport(brief);
    const fromShipped = normalizeReport(shippedForm);
    expect(fromShipped).toBeDefined();

    expect(fromShipped?.runId).toBe(fromBrief?.runId);
    expect(fromShipped?.oldest).toEqual({ name: "moment", behindBy: "3 yrs" });
    expect(fromShipped?.totals).toEqual(fromBrief?.totals);
    expect(fromShipped?.upgrades.length).toBe(fromBrief?.upgrades.length);
    expect(fromShipped?.upgrades.map((u) => u.verdict)).toEqual(
      fromBrief?.upgrades.map((u) => u.verdict),
    );
    // ids compare; severity can't — the shipped string form has none (GAPS).
    expect(fromShipped?.upgrades.map((u) => u.cve?.id)).toEqual(
      fromBrief?.upgrades.map((u) => u.cve?.id),
    );
    expect(fromShipped?.upgrades.map((u) => u.fix?.sonarGate)).toEqual(
      fromBrief?.upgrades.map((u) => u.fix?.sonarGate),
    );
    expect(fromShipped?.agents.map((a) => a.name)).toEqual(
      fromBrief?.agents.map((a) => a.name),
    );
  });

  it("brief with explicit nulls: null === absent, report still loads", () => {
    const upgrades = (brief as { upgrades: Record<string, unknown>[] })
      .upgrades;
    const withNulls = {
      ...brief,
      channel: null,
      postedAt: null,
      prListUrl: null,
      upgrades: upgrades.map((u, i) =>
        i === 0
          ? { ...u, cve: null }
          : u.verdict === "FIXED"
            ? { ...u, fix: null }
            : u,
      ),
      agents: (brief as { agents: Record<string, unknown>[] }).agents.map(
        (a) => ({ ...a, ms: null }),
      ),
    };
    const report = normalizeReport(withNulls);
    expect(report).toBeDefined();
    expect(report?.upgrades[0].cve).toBeUndefined();
    expect(report?.upgrades.find((u) => u.verdict === "FIXED")?.fix).toBeUndefined();
    expect(report?.agents.every((a) => a.ms === undefined)).toBe(true);
    expect(report?.channel).toBeUndefined();
  });
});

describe("normalizeReport — rejects real garbage, never throws", () => {
  it("non-objects and missing required fields", () => {
    expect(normalizeReport(null)).toBeUndefined();
    expect(normalizeReport("nope")).toBeUndefined();
    expect(normalizeReport({})).toBeUndefined();
    const { runId: _r, ...withoutRunId } = brief as Record<string, unknown>;
    expect(normalizeReport(withoutRunId)).toBeUndefined();
  });

  it("wrong verdicts, non-arrays, missing totals keys", () => {
    expect(
      normalizeReport({
        ...brief,
        upgrades: [{ name: "x", from: "1", to: "2", verdict: "MAYBE" }],
      }),
    ).toBeUndefined();
    expect(normalizeReport({ ...brief, upgrades: "none" })).toBeUndefined();
    expect(normalizeReport({ ...brief, agents: {} })).toBeUndefined();
    const { dependencies: _d, ...totals } = (
      brief as { totals: Record<string, unknown> }
    ).totals;
    expect(normalizeReport({ ...brief, totals })).toBeUndefined();
  });

  it("agents without steps and empty upgrades are garbage", () => {
    const agents = (brief as { agents: Record<string, unknown>[] }).agents.map(
      ({ steps: _s, ...a }) => a,
    );
    expect(normalizeReport({ ...brief, agents })).toBeUndefined();
    expect(normalizeReport({ ...brief, upgrades: [] })).toBeUndefined();
  });

  it("un-normalizable required element (oldest) rejects; optional drops", () => {
    expect(normalizeReport({ ...brief, oldest: null })).toBeUndefined();
    expect(
      normalizeReport({ ...brief, oldest: { name: "moment" } }),
    ).toBeUndefined();

    // Optional upgrade fields drop individually, report loads.
    const upgrades = (brief as { upgrades: Record<string, unknown>[] })
      .upgrades;
    const report = normalizeReport({
      ...brief,
      upgrades: [
        { ...upgrades[0], cve: { nope: true }, tests: "42" },
        ...upgrades.slice(1),
      ],
    });
    expect(report).toBeDefined();
    expect(report?.upgrades[0].cve).toBeUndefined();
    expect(report?.upgrades[0].tests).toBeUndefined();
  });

  it("does not throw on hostile input", () => {
    const hostile = [
      [],
      [1, 2, 3],
      { upgrades: [null], agents: [null] },
      { totals: [], oldest: [], upgrades: [{}], agents: [{}] },
      Symbol("x") as unknown,
      Number.NaN,
    ];
    for (const x of hostile) {
      expect(() => normalizeReport(x)).not.toThrow();
      expect(normalizeReport(x)).toBeUndefined();
    }
    expect(() => normalizeRunLog([null, 42])).not.toThrow();
  });
});
