/**
 * Fetch layer for the Morning Report.
 *
 * - GET ${VITE_API_BASE}/api/reports/latest      (contract)
 * - GET ${VITE_API_BASE}/api/reports/:runId
 * - GET ${VITE_API_BASE}/api/runs/:runId/log?after=:id   (card 6 timeline)
 *
 * Fallback rules (phase-2 review):
 * - ?mock=… forces a bundled mock in any environment (demo override).
 * - Otherwise the bundled mock is used ONLY when import.meta.env.DEV is true
 *   (dev convenience) — a production build never silently shows mock data:
 *   an unreachable API or an invalid response becomes { status: "error" }.
 * - HTTP 404 for a runId is { status: "not-found" }, never a mock fallback.
 * - Every 200 response must pass isMorningReport; a response that fails the
 *   guard counts as an error.
 * - Whenever mock data is shown, source === "mock" (the UI shows a
 *   "DEMO DATA" tag in dev, outside the card).
 */
import type {
  MorningReport,
  RunLogLine,
  Verdict,
} from "../types/report";
import { LOG_EVENTS, VERDICTS } from "../types/report";
import mockReport from "../mocks/mock-report.json";
import mockAllSafe from "../mocks/mock-all-safe.json";
import mockBadNight from "../mocks/mock-bad-night.json";
import mockRunLog from "../mocks/mock-run-log.json";

/** Bundled mock variants: ?mock=default | ?mock=all-safe | ?mock=bad-night */
export type MockName = "default" | "all-safe" | "bad-night";

const MOCKS: Record<MockName, MorningReport> = {
  default: mockReport as unknown as MorningReport,
  "all-safe": mockAllSafe as unknown as MorningReport,
  "bad-night": mockBadNight as unknown as MorningReport,
};

/** Empty string = same origin (the API serves the page in production). */
const API_BASE = (import.meta.env.VITE_API_BASE ?? "").replace(/\/+$/, "");

const DEFAULT_TIMEOUT_MS = 4000;

export type ReportResult =
  | { status: "ok"; report: MorningReport; source: "api" | "mock" }
  | { status: "not-found" }
  | { status: "error"; message: string };

export type LogResult =
  | { status: "ok"; lines: RunLogLine[]; source: "api" | "mock" }
  | { status: "not-found" }
  | { status: "error"; message: string };

export interface FetchOptions {
  /** Force a bundled mock (demo override, any environment). */
  mock?: MockName | null;
  /** Defaults to import.meta.env.DEV; tests inject it. */
  dev?: boolean;
  timeoutMs?: number;
}

/* ----------------------------- contract guard ---------------------------- */

const isRecord = (x: unknown): x is Record<string, unknown> =>
  typeof x === "object" && x !== null && !Array.isArray(x);
const isString = (x: unknown): x is string => typeof x === "string";
const isNumber = (x: unknown): x is number =>
  typeof x === "number" && Number.isFinite(x);

const isVerdict = (x: unknown): x is Verdict =>
  isString(x) && (VERDICTS as readonly string[]).includes(x);

function isTotals(x: unknown): boolean {
  return (
    isRecord(x) &&
    isNumber(x.dependencies) &&
    isNumber(x.outdated) &&
    isNumber(x.safe) &&
    isNumber(x.fixed) &&
    isNumber(x.review) &&
    isNumber(x.breaks) &&
    isNumber(x.urgent)
  );
}

function isUpgrade(x: unknown): boolean {
  if (!isRecord(x)) return false;
  if (!isString(x.name) || !isString(x.from) || !isString(x.to)) return false;
  if (!isVerdict(x.verdict)) return false;
  if (x.cve !== undefined) {
    if (!isRecord(x.cve) || !isString(x.cve.id) || !isString(x.cve.severity)) {
      return false;
    }
  }
  if (x.fix !== undefined) {
    if (
      !isRecord(x.fix) ||
      !isString(x.fix.by) ||
      !isString(x.fix.branch) ||
      !isString(x.fix.sonarGate) ||
      (x.fix.sonarGate !== "passed" && x.fix.sonarGate !== "failed") ||
      !isNumber(x.fix.filesChanged)
    ) {
      return false;
    }
  }
  if (x.changelog !== undefined && !isString(x.changelog)) return false;
  if (x.reason !== undefined && !isString(x.reason)) return false;
  return true;
}

function isAgent(x: unknown): boolean {
  return (
    isRecord(x) && isString(x.name) && isNumber(x.steps) && isNumber(x.ms)
  );
}

/** Runtime contract guard: required fields, verdict values, arrays are arrays. */
export function isMorningReport(x: unknown): x is MorningReport {
  if (!isRecord(x)) return false;
  return (
    isString(x.runId) &&
    isString(x.project) &&
    isString(x.startedAt) &&
    isString(x.finishedAt) &&
    isNumber(x.hoursUnattended) &&
    isNumber(x.restartsSurvived) &&
    isString(x.headline) &&
    isTotals(x.totals) &&
    isRecord(x.oldest) &&
    isString(x.oldest.name) &&
    isString(x.oldest.behindBy) &&
    Array.isArray(x.upgrades) &&
    x.upgrades.length > 0 &&
    x.upgrades.every(isUpgrade) &&
    Array.isArray(x.agents) &&
    x.agents.every(isAgent)
  );
}

function isRunLogLine(x: unknown): x is RunLogLine {
  return (
    isRecord(x) &&
    isNumber(x.id) &&
    isString(x.at) &&
    isString(x.agent) &&
    isString(x.event) &&
    (LOG_EVENTS as readonly string[]).includes(x.event) &&
    isString(x.key) &&
    isString(x.detail)
  );
}

/* -------------------------------- routing -------------------------------- */

/**
 * Route parsing for the SPA: /r/:runId, anything else = latest.
 * (Dev server: Vite's SPA fallback serves index.html for /r/:runId — the
 * production server must do the same, see docs/design/GAPS.md.)
 */
export function parseRoute(pathname: string): { runId: string } {
  const match = pathname.match(/^\/r\/([^/]+)\/?$/);
  const runId = match ? decodeURIComponent(match[1]) : "";
  return { runId: runId.length > 0 ? runId : "latest" };
}

/** Reads ?mock=… so demos can pin a variant; null = follow the API. */
export function parseMockParam(search: string): MockName | null {
  const value = new URLSearchParams(search).get("mock");
  return value === "default" || value === "all-safe" || value === "bad-night"
    ? value
    : null;
}

/* -------------------------------- fetching ------------------------------- */

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function getJson(url: string, timeoutMs: number): Promise<unknown> {
  const response = await fetch(url, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (response.status === 404) throw new NotFoundError();
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  // Throws when the SPA fallback answers HTML instead of JSON.
  return await response.json();
}

class NotFoundError extends Error {}

/** Morning report for a run; `runId` defaults to "latest". */
export async function fetchReport(
  runId: string = "latest",
  options: FetchOptions = {},
): Promise<ReportResult> {
  const dev = options.dev ?? import.meta.env.DEV;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  if (options.mock) {
    return { status: "ok", report: MOCKS[options.mock], source: "mock" };
  }

  try {
    const data = await getJson(
      `${API_BASE}/api/reports/${encodeURIComponent(runId)}`,
      timeoutMs,
    );
    if (!isMorningReport(data)) {
      throw new Error("response failed the contract guard");
    }
    return { status: "ok", report: data, source: "api" };
  } catch (error) {
    if (error instanceof NotFoundError) return { status: "not-found" };
    const message = messageOf(error);
    console.warn(`[m0lt] report ${runId}: ${message}`);
    if (dev) {
      console.warn("[m0lt] dev mode: falling back to bundled mock data");
      return { status: "ok", report: mockReport as unknown as MorningReport, source: "mock" };
    }
    return { status: "error", message };
  }
}

/** Timeline log for card 6; `after` pages forward from a line id. */
export async function fetchRunLog(
  runId: string,
  options: FetchOptions & { after?: number } = {},
): Promise<LogResult> {
  const dev = options.dev ?? import.meta.env.DEV;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const forcedMock = options.mock !== undefined && options.mock !== null;

  if (forcedMock) {
    return {
      status: "ok",
      lines: (mockRunLog as { lines: RunLogLine[] }).lines,
      source: "mock",
    };
  }

  try {
    const query =
      options.after === undefined ? "" : `?after=${encodeURIComponent(options.after)}`;
    const data = await getJson(
      `${API_BASE}/api/runs/${encodeURIComponent(runId)}/log${query}`,
      timeoutMs,
    );
    const lines: unknown = Array.isArray(data)
      ? data
      : isRecord(data)
        ? data.lines
        : undefined;
    if (!Array.isArray(lines) || !lines.every(isRunLogLine)) {
      throw new Error("log response failed the contract guard");
    }
    return { status: "ok", lines, source: "api" };
  } catch (error) {
    if (error instanceof NotFoundError) return { status: "not-found" };
    const message = messageOf(error);
    console.warn(`[m0lt] run log ${runId}: ${message}`);
    if (dev) {
      console.warn("[m0lt] dev mode: falling back to bundled mock log");
      return {
        status: "ok",
        lines: (mockRunLog as { lines: RunLogLine[] }).lines,
        source: "mock",
      };
    }
    return { status: "error", message };
  }
}
