/**
 * Morning Report contract.
 *
 * Source of truth: Rave's brief (the original contract). The design spec may
 * ADD optional fields, but never renames, flattens or drops contract fields.
 * Contract top level: runId, project, startedAt, finishedAt, hoursUnattended,
 * restartsSurvived, headline, totals, oldest, upgrades[], agents[].
 *
 * Fields marked PROPOSED are design-only extras (they are NOT in the
 * contract): OPTIONAL, hidden when absent from the response, tracked in
 * docs/design/GAPS.md. Never invent a value for a missing field.
 */

/** Verdict of one upgrade. On-screen order: URGENT, FIXED, SAFE, REVIEW/BREAKS. */
export type Verdict = "URGENT" | "FIXED" | "SAFE" | "REVIEW" | "BREAKS";

/** Contract: totals */
export interface Totals {
  /** Dependencies in the target project (not the same as outdated). */
  dependencies: number;
  /** Upgrades tested tonight (card 1 "upgrades tested", share "N UPGRADES"). */
  outdated: number;
  safe: number;
  fixed: number;
  review: number;
  breaks: number;
  urgent: number;
}

/** Contract: oldest.{name,behindBy} */
export interface Oldest {
  /** Package name, e.g. "moment". */
  name: string;
  /** How far behind, e.g. "3 yrs" (share card: "OLDEST SKIN: MOMENT · 3 YRS"). */
  behindBy: string;
}

/** Contract: upgrade.fix — Tirion's patch for a breaking upgrade. */
export interface Fix {
  /** Who produced the fix, e.g. "Tirion". */
  by: string;
  branch: string;
  /** SonarQube quality gate result (spec §3 row: "✓ PASSED"). */
  sonarGate: "passed" | "failed";
  filesChanged: number;
}

/** Contract: one upgrade. */
export interface Upgrade {
  name: string;
  /** Current version, e.g. "1.6.0". */
  from: string;
  /** Tested newer version, e.g. "1.7.4". */
  to: string;
  verdict: Verdict;
  /** Contract: known vulnerability (URGENT upgrades), id like "GHSA-…" / CVE. */
  cve?: { id: string; severity: string };
  /** Contract: present when Tirion patched it (FIXED upgrades). */
  fix?: Fix;
  /** Contract: changelog URL for the upgrade ("Read the changelog"). */
  changelog?: string;
  /** Contract: why a REVIEW/BREAKS upgrade needs a human. */
  reason?: string;

  /* ---- PROPOSED design-only extras (GAPS.md; hidden when absent) ---- */
  /** PROPOSED (GAP 4: "lowest version that fixes it"). */
  fixingVersion?: string;
  /** PROPOSED (GAP 4: "Tester already tried it: …" line). */
  testerNote?: string;
  /** PROPOSED (GAP 1: CTA "Open the fix PR" / "Review the PR"). */
  prUrl?: string;
  /** PROPOSED (GAP 2: test counts, e.g. "42 / 42 pass"). */
  tests?: { passed: number; total: number };
  /** PROPOSED (GAP 2: how many tests still fail). */
  failedTests?: number;
  /** PROPOSED (GAP 2: CTA "See the failing tests"). */
  testsUrl?: string;
  /** PROPOSED (GAP 2: names of failing tests). */
  failingTests?: string[];
  /** PROPOSED (GAP 3: row "Fix attempts: 1 of 2"). */
  fixAttempts?: { used: number; total: number };
  /** PROPOSED (GAP 3: "broke at 03:26" — ISO, rendered in viewer TZ). */
  brokeAt?: string;
  /** PROPOSED (GAP 3: "fixed by 03:41" — ISO, rendered in viewer TZ). */
  fixedAt?: string;
  /** PROPOSED (GAP 5: file-level diff lines for the FIXED panel). */
  diff?: string[];
}

/** Contract: agent */
export interface Agent {
  name: string;
  /** Contract: number of checkpointed steps this agent ran. */
  steps: number;
  /** Duration in milliseconds; rendered as "4s", "30m 40s", "1h 2m". */
  ms: number;
  /** PROPOSED (GAP 8: per-agent one-liner, e.g. "found 11 outdated"). */
  summary?: string;
}

/** Contract: top level. */
export interface MorningReport {
  /** Route id: /r/:runId. */
  runId: string;
  /** Project name, rendered exactly as sent (no org prefix added/stripped). */
  project: string;
  /** ISO timestamp; weekday/date/time range derive from it in the viewer's TZ. */
  startedAt: string;
  /** ISO timestamp. */
  finishedAt: string;
  hoursUnattended: number;
  restartsSurvived: number;
  /** Card-1 sentence as sent; does NOT contain the project name. */
  headline: string;
  totals: Totals;
  oldest: Oldest;
  upgrades: Upgrade[];
  agents: Agent[];

  /* ---- PROPOSED design-only extras (GAPS.md; hidden when absent) ---- */
  /** PROPOSED (GAP 7: share card "Posted to #dev …"). */
  channel?: string;
  /** PROPOSED (GAP 7: share card "… at 05:12" — ISO timestamp). */
  postedAt?: string;
  /** PROPOSED (GAP 1: bulk target for the "Merge all N" CTA). */
  prListUrl?: string;
}

/** Contract: timeline log line (card 6). */
export interface RunLogLine {
  id: number;
  /** ISO timestamp. */
  at: string;
  agent: string;
  event: "start" | "done" | "skip" | "retry" | "error";
  /** Step key, e.g. "tester/zod@3.24.1"; "" when the line has no key. */
  key: string;
  /** Extra text, e.g. "SAFE", "process stopped"; "" when absent. */
  detail: string;
}

/**
 * Log endpoint response. The contract doesn't say whether lines come wrapped
 * or bare — see docs/design/GAPS.md; the fetch layer accepts both.
 */
export type RunLogResponse = RunLogLine[] | { lines: RunLogLine[] };

export const VERDICTS: readonly Verdict[] = [
  "URGENT",
  "FIXED",
  "SAFE",
  "REVIEW",
  "BREAKS",
] as const;

/** Events the log contract allows. */
export const LOG_EVENTS = [
  "start",
  "done",
  "skip",
  "retry",
  "error",
] as const;
