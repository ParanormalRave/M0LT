/**
 * The Morning Report contract, matching docs/morning-report.example.json and
 * src/tools/herald.ts on main. Null means "not recorded", which is not the same as zero.
 * Fields marked "optional" are not sent by the API yet. The page hides what they
 * describe when they are missing and never makes a value up.
 */

export type Verdict = "URGENT" | "FIXED" | "SAFE" | "REVIEW" | "BREAKS";

export interface Totals {
  dependencies: number;
  outdated: number;
  safe: number;
  fixed: number;
  review: number;
  breaks: number;
  urgent: number;
}

export interface OldestPackage {
  name: string;
  version: string;
  ageDays: number;
}

export interface SecurityHole {
  id: string;
  severity: string;
  fixedIn: string | null;
}

export interface Fix {
  by: string;
  branch: string | null;
  sonarGate: string | null;
  linesAdded: number;
  linesRemoved: number;
  compareUrl: string | null;
}

export interface Upgrade {
  name: string;
  from: string;
  to: string;
  /** Null when the run stopped before this one got a result. */
  verdict: Verdict | null;
  cve: SecurityHole | null;
  fixAttempts: number;
  testsPassed: number | null;
  testsTotal: number | null;
  fix: Fix | null;
  changelog: string | null;
  reason: string | null;
}

export interface Agent {
  name: string;
  role: string;
  steps: number;
  ms: number;
}

export interface MorningReport {
  runId: string;
  project: string;
  startedAt: string;
  finishedAt: string | null;
  hoursUnattended: number;
  restartsSurvived: number;
  headline: string;
  totals: Totals;
  oldest: OldestPackage | null;
  upgrades: Upgrade[];
  agents: Agent[];
  /** Optional: asked Rave for this, so the page can tell "stopped early" from "still running". */
  status?: "running" | "finished" | "failed";
  /** Optional: asked Rave for this, so a failed security check is never shown as "0 found". */
  cveCheck?: "ok" | "failed";
}

export interface RunLogLine {
  id: number;
  at: string;
  agent: string;
  event: string;
  key: string;
  detail: string | null;
}
