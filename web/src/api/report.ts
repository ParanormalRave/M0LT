/**
 * Fetch layer for the Morning Report.
 *
 * - GET ${VITE_API_BASE}/api/reports/latest      (spec §"Data mapping")
 * - GET ${VITE_API_BASE}/api/reports/:runId
 * - GET ${VITE_API_BASE}/api/runs/:runId/log?after=:id   (card 6 timeline)
 *
 * When the API is unreachable (or answers non-JSON) we fall back to the
 * bundled mocks, which are in the exact contract shape. `source` reports
 * which one you got so debug output can say "mock" honestly.
 */
import type { MorningReport, RunLogLine, RunLogResponse } from "../types/report";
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

const TIMEOUT_MS = 4000;

export interface ReportResult {
  report: MorningReport;
  source: "api" | "mock";
}

/**
 * Route parsing for the SPA: /r/:runId, anything else = latest.
 * (Dev server: Vite's SPA fallback serves index.html for /r/:runId — see
 * docs/design/GAPS.md for the production-server note for Rave.)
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

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  // Throws (caught by callers) when the SPA fallback answers HTML instead.
  return (await response.json()) as T;
}

function warnFallback(what: string, error: unknown): void {
  const reason = error instanceof Error ? error.message : String(error);
  console.warn(`[m0lt] ${what} unreachable (${reason}); using bundled mock data`);
}

/** Morning report for a run; `runId` defaults to "latest". */
export async function fetchReport(
  runId: string = "latest",
  options: { mock?: MockName | null } = {},
): Promise<ReportResult> {
  if (options.mock) return { report: MOCKS[options.mock], source: "mock" };
  try {
    const report = await getJson<MorningReport>(
      `${API_BASE}/api/reports/${encodeURIComponent(runId)}`,
    );
    return { report, source: "api" };
  } catch (error) {
    warnFallback(`report ${runId}`, error);
    return { report: mockReport as unknown as MorningReport, source: "mock" };
  }
}

/** Timeline log for card 6; `after` pages forward from a line id. */
export async function fetchRunLog(
  runId: string,
  after?: number,
): Promise<RunLogLine[]> {
  try {
    const query = after === undefined ? "" : `?after=${encodeURIComponent(after)}`;
    const data = await getJson<RunLogResponse>(
      `${API_BASE}/api/runs/${encodeURIComponent(runId)}/log${query}`,
    );
    const lines = Array.isArray(data) ? data : data.lines;
    if (!Array.isArray(lines)) throw new Error("log response has no lines array");
    return lines;
  } catch (error) {
    warnFallback(`run log ${runId}`, error);
    return (mockRunLog as { lines: RunLogLine[] }).lines;
  }
}
