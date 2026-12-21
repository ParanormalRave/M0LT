/** Made-up nights, one for each way a shift can end. Used for design work, demos and tests. */
import type { Agent, MorningReport, RunLogLine, Upgrade, Verdict } from "../types/report";
import exampleReport from "./example-report.json";
import builtReport from "./built-report.json";

interface SampleNight {
  label: string;
  report: MorningReport;
  log: RunLogLine[];
}

/** Builds an upgrade with sensible defaults so each sample only states what is special. */
function upgrade(name: string, from: string, to: string, verdict: Verdict, extra: Partial<Upgrade> = {}): Upgrade {
  return {
    name, from, to, verdict,
    cve: null, fixAttempts: 0, testsPassed: 42, testsTotal: 42, fix: null,
    changelog: `https://www.npmjs.com/package/${name}`, reason: null,
    ...extra,
  };
}

/** Builds the Tirion fix attached to a FIXED upgrade. */
function tirionFix(name: string, linesAdded: number, linesRemoved: number): Partial<Upgrade> {
  return {
    fixAttempts: 1,
    fix: {
      by: "tirion", branch: `m0lt/fix-${name}`, sonarGate: "PASSED", linesAdded, linesRemoved,
      compareUrl: `https://github.com/ParanormalRave/sample-node-app/compare/main...m0lt/fix-${name}`,
    },
  };
}

const agents: Agent[] = [
  { name: "Scout", role: "reads the manifest and finds newer stable versions", steps: 48, ms: 45_000 },
  { name: "Sentry", role: "checks each package against OSV for known vulnerabilities", steps: 48, ms: 38_000 },
  { name: "Tester", role: "tests each upgrade in a clean Podman sandbox", steps: 11, ms: 18_200_000 },
  { name: "Fixer", role: "asks Tirion to fix broken upgrades and checks the SonarQube gate", steps: 3, ms: 2_460_000 },
  { name: "Herald", role: "writes the Morning Report and posts it to Discord", steps: 2, ms: 12_000 },
];

/** Counts the verdicts so the totals can never disagree with the list. */
function night(upgrades: Upgrade[], extra: Partial<MorningReport> = {}): MorningReport {
  const count = (verdict: Verdict) => upgrades.filter((item) => item.verdict === verdict).length;
  return {
    runId: "run_2026-12-19_0100",
    project: "ParanormalRave/sample-node-app",
    startedAt: "2026-12-19T01:00:00+01:00",
    finishedAt: "2026-12-19T07:12:00+01:00",
    hoursUnattended: 6.2,
    restartsSurvived: 0,
    headline: "",
    totals: {
      dependencies: 48, outdated: upgrades.length, safe: count("SAFE"), fixed: count("FIXED"),
      review: count("REVIEW"), breaks: count("BREAKS"), urgent: count("URGENT"),
    },
    oldest: { name: "moment", version: "2.24.0", ageDays: 2190 },
    upgrades, agents, ...extra,
  };
}

const safeUpgrades = [
  upgrade("dayjs", "1.11.9", "1.11.13", "SAFE"),
  upgrade("zod", "3.23.8", "3.24.1", "SAFE"),
  upgrade("lodash", "4.17.19", "4.17.21", "SAFE"),
  upgrade("date-fns", "4.0.0", "4.1.0", "SAFE"),
  upgrade("eslint", "9.12.0", "9.17.0", "SAFE"),
  upgrade("prettier", "3.3.3", "3.4.2", "SAFE"),
  upgrade("dotenv", "16.4.5", "16.4.7", "SAFE"),
];
const axiosHole = upgrade("axios", "1.6.0", "1.7.9", "URGENT", {
  cve: { id: "CVE-2024-39338", severity: "HIGH", fixedIn: "1.7.4" },
  reason: "Known vulnerability in the installed version. The upgrade passes all tests.",
});
const expressFix = upgrade("express", "4.19.2", "4.21.2", "FIXED", {
  ...tirionFix("express-4.21.2", 12, 8),
  reason: "2 tests failed after the upgrade. Tirion fixed them on the first try.",
});
const nextReview = upgrade("next", "14.2.3", "15.1.0", "REVIEW", {
  reason: "Tests pass, but the changelog lists breaking changes to caching.",
});
const webpackBreak = upgrade("webpack", "4.46.0", "5.97.0", "BREAKS", {
  fixAttempts: 2, testsPassed: 39, reason: "3 tests still fail after two tries by Tirion.",
});

const restartLog: RunLogLine[] = [
  { id: 1, at: "2026-12-19T04:22:41+01:00", agent: "Tester", event: "done", key: "tester/zod@3.24.1", detail: "SAFE" },
  { id: 2, at: "2026-12-19T04:23:09+01:00", agent: "system", event: "run.resumed", key: "run.resumed", detail: "Restart 1" },
  { id: 3, at: "2026-12-19T04:23:09+01:00", agent: "Tester", event: "skip", key: "tester/zod@3.24.1", detail: "already done" },
  { id: 4, at: "2026-12-19T04:23:10+01:00", agent: "Tester", event: "start", key: "tester/express@4.21.2", detail: null },
];

export const sampleNights = {
  example: { label: "The team's example report", report: exampleReport as MorningReport, log: restartLog },
  built: { label: "What the code makes today", report: builtReport as MorningReport, log: [] },
  mixed: {
    label: "Mixed, bigger project",
    report: night([axiosHole, expressFix, ...safeUpgrades, nextReview, webpackBreak], { restartsSurvived: 1 }),
    log: restartLog,
  },
  perfect: { label: "Perfect night", report: night(safeUpgrades), log: [] },
  saved: {
    label: "Tirion saved it",
    report: night([expressFix, upgrade("jest", "29.7.0", "30.0.0", "FIXED", tirionFix("jest-30.0.0", 34, 21)), ...safeUpgrades.slice(0, 4)]),
    log: [],
  },
  rough: {
    label: "Rough night",
    report: night([
      webpackBreak,
      upgrade("mongoose", "7.6.3", "8.9.0", "BREAKS", { fixAttempts: 2, testsPassed: 33, reason: "9 tests fail. Tirion could not fix it safely." }),
      upgrade("react-router", "5.3.4", "7.1.0", "BREAKS", { fixAttempts: 2, testsPassed: 0, testsTotal: 0, reason: "It would not install, so no tests were run." }),
      nextReview, safeUpgrades[0],
    ]),
    log: [],
  },
  danger: {
    label: "Security hole, upgrade breaks",
    report: night([
      upgrade("jsonwebtoken", "8.5.1", "9.0.2", "URGENT", {
        cve: { id: "CVE-2022-23529", severity: "HIGH", fixedIn: "9.0.0" }, fixAttempts: 2, testsPassed: 39,
        reason: "The safe version breaks 3 tests.",
      }),
      ...safeUpgrades.slice(0, 2),
    ]),
    log: [],
  },
  review: {
    label: "Needs your eyes",
    report: night([
      nextReview,
      upgrade("tailwindcss", "3.4.17", "4.1.0", "REVIEW", { reason: "Tests pass, but the config file works differently now." }),
      upgrade("left-pad-lite", "1.0.0", "1.2.0", "REVIEW", { testsPassed: 0, testsTotal: 0, reason: "It installs, but the project has no tests to prove it works." }),
      safeUpgrades[0],
    ]),
    log: [],
  },
  nofix: {
    label: "Security hole, no fix yet",
    report: night([
      upgrade("node-ipc-lite", "2.3.1", "2.3.1", "URGENT", {
        cve: { id: "CVE-2026-00000", severity: "CRITICAL", fixedIn: null }, testsPassed: null, testsTotal: null, reason: "No safe version has been released.",
      }),
      ...safeUpgrades.slice(0, 3),
    ]),
    log: [],
  },
  unchecked: { label: "Security check failed", report: night(safeUpgrades.slice(0, 5), { cveCheck: "failed" }), log: [] },
  quiet: { label: "Nothing to shed", report: night([], { hoursUnattended: 0.1, oldest: null }), log: [] },
  running: {
    label: "Still on shift",
    report: night([expressFix, ...safeUpgrades.slice(0, 3), ...safeUpgrades.slice(3).map((item) => ({ ...item, verdict: null }))], { finishedAt: null, status: "running", hoursUnattended: 3.4 }),
    log: [],
  },
  stopped: {
    label: "Stopped early",
    report: night([...safeUpgrades.slice(0, 3), ...safeUpgrades.slice(3, 6).map((item) => ({ ...item, verdict: null }))], { status: "failed", hoursUnattended: 2.1 }),
    log: [],
  },
} satisfies Record<string, SampleNight>;

export type SampleName = keyof typeof sampleNights;
