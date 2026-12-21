/**
 * Wire-format normalizing adapter (phase 4).
 *
 * Rave's shipped API and the brief's example payload disagree in five
 * places (docs/design/GAPS.md §C). Cards must never see those differences,
 * so EVERY response (API or bundled mock) passes through this module and
 * comes out as one internal MorningReport type:
 *
 *   1. cve:      string | {id,severity?,fixedIn?} | null
 *                → {id, severity?, fixedIn?} (2026-12 wire sends the object)
 *   2. agents:   {name,steps,ms?,summary?} and {name,role,steps,ms?}
 *                → {name, steps, ms?, role?, summary?}
 *   3. log events: started/completed/failed → start/done/error; unknown
 *                wire events → "other" (neutral line, never a crash)
 *   4. fix.sonarGate: "PASSED" → "passed"; null branch/sonarGate → no fix.
 *      Sizing: brief filesChanged OR shipped linesAdded/linesRemoved/
 *      compareUrl — whichever the wire sent is kept.
 *   5. oldest:   {name,behindBy} and {name,version,ageDays}
 *                → {name, behindBy} (ageDays formatted, see formatBehindBy)
 *   6. flat wire counts: testsPassed/testsTotal pass through flat;
 *      fixAttempts accepts the brief {used,total} pair or a plain count
 *
 * Rules (never break these):
 * - explicit null === absent field;
 * - an optional/variant value that can't be normalized DROPS that element
 *   (cve, fix, role, ms, a PROPOSED extra…) — the report still loads;
 * - a contract-required value that can't be normalized (runId, totals keys,
 *   upgrade name/from/to/verdict, agent name/steps…) rejects the payload:
 *   normalizeReport returns undefined, the fetch layer reports an error —
 *   this module NEVER throws and NEVER invents a value.
 *
 * Pure: no fetch, no env, no side effects. isMorningReport(x) is exactly
 * normalizeReport(x) !== undefined.
 */
import type {
  Agent,
  Fix,
  MorningReport,
  Oldest,
  RunLogLine,
  Totals,
  Upgrade,
  Verdict,
} from "../types/report";
import { LOG_EVENTS, VERDICTS } from "../types/report";

type Wire = Record<string, unknown>;

const isRecord = (x: unknown): x is Wire =>
  typeof x === "object" && x !== null && !Array.isArray(x);
const isString = (x: unknown): x is string => typeof x === "string";
const isNumber = (x: unknown): x is number =>
  typeof x === "number" && Number.isFinite(x);
const isVerdict = (x: unknown): x is Verdict =>
  isString(x) && (VERDICTS as readonly string[]).includes(x);

/* ------------------------------ field level ------------------------------ */

/** cve: string | {id, severity?, fixedIn?} | null → object; bad shape = drop. */
function normalizeCve(raw: unknown): Upgrade["cve"] {
  if (raw === null || raw === undefined) return undefined;
  if (isString(raw)) return raw.length > 0 ? { id: raw } : undefined;
  if (isRecord(raw) && isString(raw.id) && raw.id.length > 0) {
    const cve: NonNullable<Upgrade["cve"]> = { id: raw.id };
    if (isString(raw.severity)) cve.severity = raw.severity;
    if (isString(raw.fixedIn)) cve.fixedIn = raw.fixedIn;
    return cve;
  }
  return undefined;
}

/**
 * fix: lowercase sonarGate; null/absent branch or sonarGate (the shipped
 * BREAKS shape) → undefined = no fix panel. Sizing: brief filesChanged or
 * shipped linesAdded/linesRemoved (compareUrl passes when a string);
 * a fix with neither sizing form drops. Never invents gate/by/branch.
 */
function normalizeFix(raw: unknown): Fix | undefined {
  if (!isRecord(raw)) return undefined;
  if (!isString(raw.by) || !isString(raw.branch)) return undefined;
  if (!isString(raw.sonarGate)) return undefined;
  const gate = raw.sonarGate.toLowerCase();
  if (gate !== "passed" && gate !== "failed") return undefined;
  const fix: Fix = { by: raw.by, branch: raw.branch, sonarGate: gate };
  let sized = false;
  if (isNumber(raw.filesChanged)) {
    fix.filesChanged = raw.filesChanged;
    sized = true;
  }
  if (isNumber(raw.linesAdded)) {
    fix.linesAdded = raw.linesAdded;
    sized = true;
  }
  if (isNumber(raw.linesRemoved)) {
    fix.linesRemoved = raw.linesRemoved;
    sized = true;
  }
  if (!sized) return undefined;
  if (isString(raw.compareUrl)) fix.compareUrl = raw.compareUrl;
  return fix;
}

/**
 * Whole years from 1 year up ("6 yrs" for 2190 days), months under a year
 * ("8 mos"), days under a month ("29 days"). Shared with tests: the
 * boundaries are 30 and 365 days.
 */
export function formatBehindBy(ageDays: number): string {
  if (ageDays >= 365) {
    const years = Math.max(1, Math.floor(ageDays / 365));
    return years === 1 ? "1 yr" : `${years} yrs`;
  }
  if (ageDays >= 30) {
    const months = Math.floor(ageDays / 30);
    return months === 1 ? "1 mo" : `${months} mos`;
  }
  const days = Math.max(0, Math.floor(ageDays));
  return days === 1 ? "1 day" : `${days} days`;
}

/** oldest: {behindBy} string passes through; {version, ageDays} formats. */
function normalizeOldest(raw: unknown): Oldest | undefined {
  if (!isRecord(raw) || !isString(raw.name)) return undefined;
  if (isString(raw.behindBy)) return { name: raw.name, behindBy: raw.behindBy };
  if (isNumber(raw.ageDays) && raw.ageDays >= 0) {
    return { name: raw.name, behindBy: formatBehindBy(raw.ageDays) };
  }
  return undefined;
}

/** agent: name+steps required; ms/role/summary pass through when present. */
function normalizeAgent(raw: unknown): Agent | undefined {
  if (!isRecord(raw) || !isString(raw.name) || !isNumber(raw.steps)) {
    return undefined;
  }
  const agent: Agent = { name: raw.name, steps: raw.steps };
  if (isNumber(raw.ms)) agent.ms = raw.ms;
  if (isString(raw.role)) agent.role = raw.role;
  if (isString(raw.summary)) agent.summary = raw.summary;
  return agent;
}

/** PROPOSED extras whose wire type is a plain string. */
const STRING_UPGRADE_FIELDS = [
  "changelog",
  "reason",
  "fixingVersion",
  "testerNote",
  "prUrl",
  "testsUrl",
  "brokeAt",
  "fixedAt",
] as const;

function copyString(
  target: Upgrade,
  source: Wire,
  key: (typeof STRING_UPGRADE_FIELDS)[number],
): void {
  const value = source[key];
  if (isString(value)) target[key] = value;
}

function asCountPair(raw: unknown): { passed: number; total: number } | undefined {
  if (!isRecord(raw) || !isNumber(raw.passed) || !isNumber(raw.total)) {
    return undefined;
  }
  return { passed: raw.passed, total: raw.total };
}

function asAttemptsPair(raw: unknown): { used: number; total: number } | undefined {
  if (!isRecord(raw) || !isNumber(raw.used) || !isNumber(raw.total)) {
    return undefined;
  }
  return { used: raw.used, total: raw.total };
}

function asStringArray(raw: unknown): string[] | undefined {
  return Array.isArray(raw) && raw.every(isString) ? (raw as string[]) : undefined;
}

/** One upgrade: required fields gate the payload; everything else drops. */
function normalizeUpgrade(raw: unknown): Upgrade | undefined {
  if (!isRecord(raw)) return undefined;
  if (!isString(raw.name) || !isString(raw.from) || !isString(raw.to)) {
    return undefined;
  }
  if (!isVerdict(raw.verdict)) return undefined;

  const upgrade: Upgrade = {
    name: raw.name,
    from: raw.from,
    to: raw.to,
    verdict: raw.verdict,
  };

  const cve = normalizeCve(raw.cve);
  if (cve) upgrade.cve = cve;
  const fix = normalizeFix(raw.fix);
  if (fix) upgrade.fix = fix;

  for (const key of STRING_UPGRADE_FIELDS) copyString(upgrade, raw, key);

  const tests = asCountPair(raw.tests);
  if (tests) upgrade.tests = tests;
  if (isNumber(raw.testsPassed)) upgrade.testsPassed = raw.testsPassed;
  if (isNumber(raw.testsTotal)) upgrade.testsTotal = raw.testsTotal;
  if (isNumber(raw.fixAttempts)) upgrade.fixAttempts = raw.fixAttempts;
  else {
    const fixAttempts = asAttemptsPair(raw.fixAttempts);
    if (fixAttempts) upgrade.fixAttempts = fixAttempts;
  }
  if (isNumber(raw.failedTests)) upgrade.failedTests = raw.failedTests;
  const failingTests = asStringArray(raw.failingTests);
  if (failingTests) upgrade.failingTests = failingTests;
  const diff = asStringArray(raw.diff);
  if (diff) upgrade.diff = diff;

  return upgrade;
}

function normalizeTotals(raw: unknown): Totals | undefined {
  if (!isRecord(raw)) return undefined;
  const {
    dependencies,
    outdated,
    safe,
    fixed,
    review,
    breaks,
    urgent,
  } = raw;
  if (
    !isNumber(dependencies) ||
    !isNumber(outdated) ||
    !isNumber(safe) ||
    !isNumber(fixed) ||
    !isNumber(review) ||
    !isNumber(breaks) ||
    !isNumber(urgent)
  ) {
    return undefined;
  }
  return { dependencies, outdated, safe, fixed, review, breaks, urgent };
}

/* ------------------------------- log level ------------------------------- */

/** started/completed/failed → start/done/error; unknown → neutral "other". */
function normalizeEvent(raw: unknown): RunLogLine["event"] {
  if (isString(raw)) {
    if ((LOG_EVENTS as readonly string[]).includes(raw)) {
      return raw as RunLogLine["event"];
    }
    if (raw === "started") return "start";
    if (raw === "completed") return "done";
    if (raw === "failed") return "error";
  }
  return "other";
}

/**
 * Log response (bare array or {lines}) → normalized lines. key/detail are
 * contract-documented as "" when absent; a line missing a required field
 * rejects the whole log (undefined), same posture as normalizeReport.
 */
export function normalizeRunLog(data: unknown): RunLogLine[] | undefined {
  const raw: unknown = Array.isArray(data)
    ? data
    : isRecord(data)
      ? data.lines
      : undefined;
  if (!Array.isArray(raw)) return undefined;

  const lines: RunLogLine[] = [];
  for (const item of raw) {
    if (!isRecord(item)) return undefined;
    if (!isNumber(item.id) || !isString(item.at) || !isString(item.agent)) {
      return undefined;
    }
    lines.push({
      id: item.id,
      at: item.at,
      agent: item.agent,
      event: normalizeEvent(item.event),
      key: isString(item.key) ? item.key : "",
      detail: isString(item.detail) ? item.detail : "",
    });
  }
  return lines;
}

/* ------------------------------- report --------------------------------- */

/**
 * Any wire shape (brief or shipped) → internal MorningReport, or undefined
 * when a contract-required value is missing/garbage. Never throws.
 */
export function normalizeReport(x: unknown): MorningReport | undefined {
  if (!isRecord(x)) return undefined;
  if (
    !isString(x.runId) ||
    !isString(x.project) ||
    !isString(x.startedAt) ||
    !isString(x.finishedAt) ||
    !isNumber(x.hoursUnattended) ||
    !isNumber(x.restartsSurvived) ||
    !isString(x.headline)
  ) {
    return undefined;
  }

  const totals = normalizeTotals(x.totals);
  if (!totals) return undefined;

  const oldest = normalizeOldest(x.oldest);
  if (!oldest) return undefined;

  if (!Array.isArray(x.upgrades) || x.upgrades.length === 0) return undefined;
  const upgrades: Upgrade[] = [];
  for (const item of x.upgrades) {
    const upgrade = normalizeUpgrade(item);
    if (!upgrade) return undefined;
    upgrades.push(upgrade);
  }

  if (!Array.isArray(x.agents)) return undefined;
  const agents: Agent[] = [];
  for (const item of x.agents) {
    const agent = normalizeAgent(item);
    if (!agent) return undefined;
    agents.push(agent);
  }

  const report: MorningReport = {
    runId: x.runId,
    project: x.project,
    startedAt: x.startedAt,
    finishedAt: x.finishedAt,
    hoursUnattended: x.hoursUnattended,
    restartsSurvived: x.restartsSurvived,
    headline: x.headline,
    totals,
    oldest,
    upgrades,
    agents,
  };

  // PROPOSED extras: pass through when present and string-typed, else drop.
  if (isString(x.channel)) report.channel = x.channel;
  if (isString(x.postedAt)) report.postedAt = x.postedAt;
  if (isString(x.prListUrl)) report.prListUrl = x.prListUrl;

  return report;
}
