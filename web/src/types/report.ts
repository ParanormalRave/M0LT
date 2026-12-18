/**
 * Morning Report contract.
 *
 * Source of truth: docs/design/DESIGN_SPEC.md §"Data mapping" —
 * GET /api/reports/latest and GET /api/reports/:runId.
 *
 * Fields marked PROPOSED are needed by the design but are NOT listed in the
 * spec's contract enumeration. They are OPTIONAL: when absent from the API
 * response the matching element must be hidden, never faked. Every PROPOSED
 * field is tracked in docs/design/GAPS.md for Rave to confirm or rename.
 *
 * Never invent a value for a field that is missing from the response.
 */

/** Verdict of one upgrade. On-screen order: URGENT, FIXED, SAFE, REVIEW/BREAKS. */
export type Verdict = "URGENT" | "FIXED" | "SAFE" | "REVIEW" | "BREAKS";

/** Spec §Data mapping: totals.* */
export interface Totals {
  /** Upgrades tested tonight (card 1 "upgrades tested", share "N UPGRADES"). */
  outdated: number;
  safe: number;
  fixed: number;
  review: number;
  breaks: number;
  urgent: number;
}

/** Spec §Data mapping: oldest.{name,behindBy} */
export interface Oldest {
  /** Package name, e.g. "moment". */
  name: string;
  /** How far behind, e.g. "3 yrs" (share card: "OLDEST SKIN: MOMENT · 3 YRS"). */
  behindBy: string;
}

/**
 * One upgrade. `name`, `from`, `to`, `verdict` are contract; everything else
 * is PROPOSED (GAPS.md) and hidden when absent.
 */
export interface Upgrade {
  name: string;
  /** Current version, e.g. "1.6.0". */
  from: string;
  /** Tested newer version, e.g. "1.7.4". */
  to: string;
  verdict: Verdict;

  /** PROPOSED (spec §2 shows CVE id + severity on the URGENT card). */
  cve?: { id: string; severity: string };
  /** PROPOSED (GAP 4: "lowest fixing version that fixes it"). */
  fixingVersion?: string;
  /** PROPOSED (GAP 4: "Tester already tried it: …" line). */
  testerNote?: string;
  /** PROPOSED (GAP 1: CTA "Open the fix PR" / "Review the PR"). */
  prUrl?: string;
  /** PROPOSED (GAP 2: test counts, e.g. "42 / 42 pass"). */
  tests?: { passed: number; total: number };
  /** PROPOSED (GAP 2: how many tests still fail, BREAKS card headline). */
  failedTests?: number;
  /** PROPOSED (GAP 2: CTA "See the failing tests"). */
  testsUrl?: string;
  /** PROPOSED (GAP 2: names of failing tests). */
  failingTests?: string[];
  /** PROPOSED (GAP 3: CTA row "Fix attempts: 1 of 2"). */
  fixAttempts?: { used: number; total: number };
  /** PROPOSED (GAP 3: "broke at 03:26" — ISO timestamp, rendered in viewer TZ). */
  brokeAt?: string;
  /** PROPOSED (GAP 3: "fixed by 03:41" — ISO timestamp, rendered in viewer TZ). */
  fixedAt?: string;
  /** PROPOSED (spec §3: FIXED panel branch, e.g. "m0lt/fix-jest-30"). */
  branch?: string;
  /** PROPOSED (spec §3: FIXED panel "· 2 files"). */
  filesChanged?: number;
  /** PROPOSED (spec §3: SonarQube quality gate row, "✓ PASSED"). */
  qualityGate?: "passed" | "failed";
  /** PROPOSED (GAP 5: file-level diff lines for the FIXED panel). */
  diff?: string[];
  /** PROPOSED: explanatory line on the REVIEW card. */
  reason?: string;
  /** PROPOSED: changelog link on the REVIEW card ("Read the changelog"). */
  changelogUrl?: string;
  /** PROPOSED (GAP 6: Tirion's notes on BREAKS). */
  notes?: string;
}

/** Spec §Data mapping: agents[]. ms is rendered as "4s", "30m 40s". */
export interface Agent {
  name: string;
  /** Duration in milliseconds. */
  ms: number;
  /** PROPOSED (GAP 8: per-agent one-liner, e.g. "found 11 outdated"). */
  summary?: string;
}

/** Spec §Data mapping + §1 (date range from startedAt/finishedAt). */
export interface MorningReport {
  /** Route id: /r/:runId. */
  runId: string;
  /** PROPOSED (spec §0/§1/§7 show the project name; confirm field name). */
  project: string;
  /** Full sentence for card 1; spec §1 says it carries the project name. */
  headline: string;
  /** ISO timestamp; weekday/date/time range derive from it in the viewer's TZ. */
  startedAt: string;
  /** ISO timestamp. */
  finishedAt: string;
  hoursUnattended: number;
  restartsSurvived: number;
  totals: Totals;
  oldest: Oldest;
  upgrades: Upgrade[];
  agents: Agent[];
  /** PROPOSED (GAP 7: share card "Posted to #dev …"). */
  channel?: string;
  /** PROPOSED (GAP 7: share card "… at 05:12" — ISO timestamp). */
  postedAt?: string;
  /** PROPOSED (GAP 1: bulk target for the "Merge all N" CTA). */
  prListUrl?: string;
}

/** Spec §Data mapping: card 6 timeline reads GET /api/runs/:runId/log?after=:id. */
export interface RunLogLine {
  id: number;
  /** ISO timestamp. */
  at: string;
  agent: string;
  event: string;
  /** Step key, e.g. "tester/zod@3.24.1". */
  key?: string;
  detail?: string;
}

/**
 * Log endpoint response. The spec does not say whether lines come wrapped or
 * bare — see docs/design/GAPS.md; the fetch layer accepts both.
 */
export type RunLogResponse = RunLogLine[] | { lines: RunLogLine[] };
